const http = require('node:http');
const { readFile, mkdir } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 4173);
const DEMO_MODE = process.env.DEMO_MODE === 'true';

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Never expose the unauthenticated personal tracker in production.
if (IS_PRODUCTION && !DEMO_MODE) {
  throw new Error(
    'Production deployments must run with DEMO_MODE=true.'
  );
}

const TRUSTED_ORIGINS = new Set(
  IS_PRODUCTION
    ? []
    : [
        `http://localhost:${PORT}`,
        `http://127.0.0.1:${PORT}`
      ]
);

const configuredOrigin =
  process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL;

if (configuredOrigin) {
  const parsedOrigin = new URL(configuredOrigin);

  if (!['http:', 'https:'].includes(parsedOrigin.protocol)) {
    throw new Error('Invalid public origin protocol.');
  }

  if (IS_PRODUCTION && parsedOrigin.protocol !== 'https:') {
    throw new Error('Production public origin must use HTTPS.');
  }

  TRUSTED_ORIGINS.add(parsedOrigin.origin);
}

if (IS_PRODUCTION && TRUSTED_ORIGINS.size === 0) {
  throw new Error('Production public origin is not configured.');
}

const MUTATING_METHODS = new Set([
  'POST',
  'PUT',
  'PATCH',
  'DELETE'
]);

const DEMO_SESSION_TTL = 30 * 60 * 1000;
const MAX_DEMO_SESSIONS = 100;
const MAX_DEMO_APPLICATIONS = 100;

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'applications.json');
const DATABASE_FILE = path.join(DATA_DIR, 'jobwise.sqlite');
const STATUSES = ['Applied', 'Under Review', 'Shortlisted', 'Interview', 'Offer', 'Rejected', 'Withdrawn'];
const PORTALS = ['LinkedIn', 'Naukri', 'Indeed', 'Glassdoor', 'Company Website', 'Referral', 'Other'];
const ACTIVE_STATUSES = new Set(['Applied', 'Under Review', 'Shortlisted', 'Interview']);
let database;
const demoSessions = new Map();

function dateOnly(date) {
  return date.toISOString().slice(0, 10);
}

function shiftDate(days) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return dateOnly(date);
}

function seedApplications() {
  const now = new Date().toISOString();
  return [
    ['Northstar Labs', 'QA Automation Engineer', 'QA-1024', 'Bangalore', 'Applied', 'LinkedIn', -2, 4],
    ['Orbit Systems', 'QA Analyst', 'ORB-QA-77', 'Remote', 'Under Review', 'Naukri', -5, 2],
    ['Vantage Cloud', 'Software Tester', 'VC-185', 'Kochi', 'Interview', 'Company Website', -9, 1],
    ['Meridian Health', 'Automation Tester', 'MH-421', 'Hyderabad', 'Shortlisted', 'Indeed', -12, 6],
    ['Cobalt Works', 'QA Engineer', 'CW-661', 'Bangalore', 'Rejected', 'LinkedIn', -18, -1],
    ['Sage Finance', 'QA Analyst', 'SF-294', 'Remote', 'Offer', 'Referral', -22, 3],
    ['Maple Digital', 'Software Tester', 'MD-38', 'Chennai', 'Withdrawn', 'Glassdoor', -27, 0]
  ].map(([company_name, job_role, job_id, location, status, portal_applied, appliedOffset, reminderOffset]) => ({
    id: randomUUID(),
    company_name,
    job_role,
    job_id,
    location,
    status,
    portal_applied,
    portal_custom: '',
    date_applied: shiftDate(appliedOffset),
    reminder_date: shiftDate(reminderOffset),
    created_at: now,
    updated_at: now
  }));
}


function initializeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS job_applications (
      id TEXT PRIMARY KEY,
      date_applied TEXT NOT NULL,
      company_name TEXT NOT NULL,
      job_id TEXT NOT NULL DEFAULT '',
      job_role TEXT NOT NULL,
      location TEXT NOT NULL,
      status TEXT NOT NULL,
      portal_applied TEXT NOT NULL,
      portal_custom TEXT NOT NULL DEFAULT '',
      reminder_date TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_job_applications_date_applied
      ON job_applications(date_applied);

    CREATE INDEX IF NOT EXISTS idx_job_applications_reminder_date
      ON job_applications(reminder_date);
  `);
}

function insertApplicationRows(db, rows) {
  const insert = db.prepare(`
    INSERT INTO job_applications (
      id, date_applied, company_name, job_id,
      job_role, location, status, portal_applied,
      portal_custom, reminder_date, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  rows.forEach((item) => {
    insert.run(
      item.id || randomUUID(),
      item.date_applied,
      item.company_name,
      item.job_id || '',
      item.job_role,
      item.location,
      item.status,
      item.portal_applied,
      item.portal_custom || '',
      item.reminder_date || '',
      item.created_at || new Date().toISOString(),
      item.updated_at || new Date().toISOString()
    );
  });
}

function insertApplications(db, rows) {
  db.exec('BEGIN');

  try {
    insertApplicationRows(db, rows);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

async function ensureDatabase() {
  if (database) return database;

  await mkdir(DATA_DIR, { recursive: true });

  if (database) return database;

  const db = new DatabaseSync(DATABASE_FILE);

  try {
    initializeSchema(db);

    const { count } = db.prepare(
      'SELECT COUNT(*) AS count FROM job_applications'
    ).get();

    if (count === 0) {
      let initial = [];

      try {
        const legacy = JSON.parse(
          await readFile(DATA_FILE, 'utf8')
        );

        if (Array.isArray(legacy)) initial = legacy;
      } catch {
        // A fresh install has no legacy data file.
      }

      const rows = initial.length
        ? initial
        : seedApplications();

      insertApplications(db, rows);
    }

    database = db;
    return database;
  } catch (error) {
    db.close();
    throw error;
  }
}


function createDemoDatabase() {
  const db = new DatabaseSync(':memory:');

  try {
    initializeSchema(db);
    insertApplications(db, seedApplications());
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function cleanupDemoSessions() {
  const now = Date.now();

  for (const [sessionId, session] of demoSessions) {
    if (now - session.lastAccess >= DEMO_SESSION_TTL
        && session.activeRequests === 0) {
      session.db.close();
      demoSessions.delete(sessionId);
    }
  }
}

function getDemoSessionId(req) {
  const cookies = req.headers.cookie || '';

  const match = cookies.match(
    /(?:^|;\s*)jobwise_demo_session=([a-f0-9-]{36})(?:;|$)/
  );

  return match ? match[1] : null;
}

function getDemoSession(req, res) {
  cleanupDemoSessions();

  const existingId = getDemoSessionId(req);

  if (existingId && demoSessions.has(existingId)) {
    const session = demoSessions.get(existingId);
    session.lastAccess = Date.now();
    return session;
  }

  if (demoSessions.size >= MAX_DEMO_SESSIONS) {
    return null;
  }

  const sessionId = randomUUID();

  const session = {
    db: createDemoDatabase(),
    lastAccess: Date.now(),
    activeRequests: 0
  };

  demoSessions.set(sessionId, session);

  const secure = process.env.NODE_ENV === 'production'
    ? '; Secure'
    : '';

  res.setHeader(
    'Set-Cookie',
    `jobwise_demo_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax${secure}`
  );

  return session;
}




function readApplications(db) {
  return db.prepare(
    'SELECT * FROM job_applications'
  ).all();
}

function findApplication(db, id) {
  return db.prepare(
    'SELECT * FROM job_applications WHERE id = ?'
  ).get(id);
}


function applySecurityHeaders(res) {
  const contentSecurityPolicy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "manifest-src 'self'",
    "worker-src 'self'"
  ].join('; ');

  res.setHeader(
    'Content-Security-Policy',
    contentSecurityPolicy
  );

  res.setHeader(
    'X-Content-Type-Options',
    'nosniff'
  );

  res.setHeader(
    'X-Frame-Options',
    'DENY'
  );

  res.setHeader(
    'Referrer-Policy',
    'no-referrer'
  );

  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=()'
  );

  res.setHeader(
    'Cross-Origin-Resource-Policy',
    'same-origin'
  );

  if (IS_PRODUCTION) {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000'
    );
  }
}


function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function text(res, status, data, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(data);
}

function mimeType(filePath) {
  const extension = path.extname(filePath);
  return ({ '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' })[extension] || 'application/octet-stream';
}


const MAX_REQUEST_BODY_BYTES = 16 * 1024;

async function body(req) {
  const contentType = String(
    req.headers['content-type'] || ''
  ).split(';')[0].trim().toLowerCase();

  if (contentType !== 'application/json') {
    const error = new Error(
      'Content-Type must be application/json.'
    );
    error.statusCode = 415;
    throw error;
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req.iterator({
    destroyOnReturn: false
  })) {
    const buffer = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk);

    totalBytes += buffer.length;

    if (totalBytes > MAX_REQUEST_BODY_BYTES) {
      req.resume();

      const error = new Error('Request body is too large.');
      error.statusCode = 413;
      throw error;
    }

    chunks.push(buffer);
  }

  const raw = Buffer.concat(chunks).toString('utf8');

  let payload;

  try {
    payload = JSON.parse(raw);
  } catch {
    const error = new Error('Invalid JSON request body.');
    error.statusCode = 400;
    throw error;
  }

  if (
    payload === null ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    const error = new Error(
      'Request body must be a JSON object.'
    );
    error.statusCode = 400;
    throw error;
  }

  return payload;
}



function isValidDate(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(parsed.getTime())) {
    return false;
  }

  return parsed.toISOString().slice(0, 10) === value;
}



const APPLICATION_FIELD_LIMITS = Object.freeze({
  date_applied: 10,
  company_name: 120,
  job_id: 80,
  job_role: 120,
  location: 120,
  status: 40,
  portal_applied: 40,
  portal_custom: 100,
  reminder_date: 10
});


function validateApplication(payload) {

  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    return {
      value: {},
      errors: {
        body: 'Request body must be a JSON object.'
      }
    };
  }

  const typeErrors = {};

  for (const field of Object.keys(APPLICATION_FIELD_LIMITS)) {
    if (
      Object.hasOwn(payload, field) &&
      typeof payload[field] !== 'string'
    ) {
      typeErrors[field] = 'Must be a string.';
    }
  }

  if (Object.keys(typeErrors).length) {
    return {
      value: {},
      errors: typeErrors
    };
  }


  const value = {
    date_applied: String(payload.date_applied || '').trim(),
    company_name: String(payload.company_name || '').trim(),
    job_id: String(payload.job_id || '').trim(),
    job_role: String(payload.job_role || '').trim(),
    location: String(payload.location || '').trim(),
    status: String(payload.status || '').trim(),
    portal_applied: String(payload.portal_applied || '').trim(),
    portal_custom: String(payload.portal_custom || '').trim(),
    reminder_date: String(payload.reminder_date || '').trim()
  };
  const errors = {};

  for (const [field, maxLength] of Object.entries(
    APPLICATION_FIELD_LIMITS
  )) {
    if (value[field].length > maxLength) {
      errors[field] =
        `Must not exceed ${maxLength} characters.`;
    }
  }

  ['date_applied', 'company_name', 'job_role', 'location', 'status', 'portal_applied'].forEach((field) => {
    if (!value[field]) errors[field] = 'This field is required.';
  });
  if (value.date_applied && !isValidDate(value.date_applied)) errors.date_applied = 'Enter a valid applied date.';
  if (value.date_applied && value.date_applied > dateOnly(new Date())) errors.date_applied = 'Date applied cannot be in the future.';
  if (value.reminder_date && !isValidDate(value.reminder_date)) errors.reminder_date = 'Enter a valid reminder date.';
  if (value.reminder_date && value.date_applied && value.reminder_date < value.date_applied) errors.reminder_date = 'Reminder must be on or after the applied date.';
  if (value.status && !STATUSES.includes(value.status)) errors.status = 'Choose a valid application status.';
  if (value.portal_applied && !PORTALS.includes(value.portal_applied)) errors.portal_applied = 'Choose a valid portal.';
  if (value.portal_applied === 'Other' && !value.portal_custom) errors.portal_custom = 'Enter the portal name.';
  return { value, errors };
}

function decorate(application) {
  return { ...application, portal_label: application.portal_applied === 'Other' ? application.portal_custom : application.portal_applied };
}

function sortApplications(items, field = 'date_applied', direction = 'desc') {
  const safeField = ['date_applied', 'company_name', 'job_role', 'reminder_date', 'status'].includes(field) ? field : 'date_applied';
  const order = direction === 'asc' ? 1 : -1;
  return items.sort((a, b) => String(a[safeField] || '').localeCompare(String(b[safeField] || ''), undefined, { numeric: true }) * order);
}

function queryApplications(applications, searchParams) {
  const lower = (value) => String(value || '').toLowerCase();
  const query = lower(searchParams.get('q'));
  const filters = ['status', 'location', 'job_role', 'portal_applied'];
  let results = applications.filter((application) => {
    const searchable = [application.company_name, application.job_role, application.job_id].some((value) => lower(value).includes(query));
    const matchingFilters = filters.every((field) => !searchParams.get(field) || application[field] === searchParams.get(field));
    const matchingDateStart = !searchParams.get('date_from') || application.date_applied >= searchParams.get('date_from');
    const matchingDateEnd = !searchParams.get('date_to') || application.date_applied <= searchParams.get('date_to');
    return searchable && matchingFilters && matchingDateStart && matchingDateEnd;
  });
  return sortApplications(results, searchParams.get('sort'), searchParams.get('order'));
}

function overview(items, field) {
  const map = new Map();
  items.forEach((item) => {
    const key = field === 'portal_applied' && item.portal_applied === 'Other' ? item.portal_custom : item[field];
    if (key) map.set(key, (map.get(key) || 0) + 1);
  });
  return [...map.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

function dashboard(applications) {
  const today = dateOnly(new Date());
  const now = new Date();
  const weekStart = new Date(now); weekStart.setDate(now.getDate() - 6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const statusCounts = STATUSES.map((status) => ({ status, value: applications.filter((item) => item.status === status).length }));
  const upcoming = applications.filter((item) => item.reminder_date && item.reminder_date >= today && !['Rejected', 'Withdrawn'].includes(item.status)).sort((a, b) => a.reminder_date.localeCompare(b.reminder_date));
  return {
    totals: {
      total: applications.length,
      week: applications.filter((item) => item.date_applied >= dateOnly(weekStart)).length,
      month: applications.filter((item) => item.date_applied >= dateOnly(monthStart)).length,
      active: applications.filter((item) => ACTIVE_STATUSES.has(item.status)).length,
      interviews: applications.filter((item) => item.status === 'Interview').length,
      offers: applications.filter((item) => item.status === 'Offer').length,
      rejected: applications.filter((item) => item.status === 'Rejected').length
    },
    statusCounts,
    roles: overview(applications, 'job_role'),
    locations: overview(applications, 'location'),
    portals: overview(applications, 'portal_applied'),
    recent: sortApplications([...applications], 'date_applied', 'desc').slice(0, 6).map(decorate),
    upcoming: upcoming.slice(0, 6).map(decorate)
  };
}

async function serveStatic(req, res, pathname) {
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const target = path.resolve(PUBLIC, relative);
  if (!target.startsWith(`${PUBLIC}${path.sep}`) && target !== path.join(PUBLIC, 'index.html')) return text(res, 403, 'Forbidden');
  try {
    const file = await readFile(target);
    text(res, 200, file, mimeType(target));
  } catch {
    text(res, 404, 'Not found');
  }
}


function isTrustedRequest(req) {
  if (!MUTATING_METHODS.has(req.method)) {
    return true;
  }

  const fetchSite = req.headers['sec-fetch-site'];

  if (fetchSite === 'cross-site') {
    return false;
  }

  const origin = req.headers.origin;

  if (origin !== undefined) {
    return TRUSTED_ORIGINS.has(origin);
  }

  const referer = req.headers.referer;

  if (referer !== undefined) {
    try {
      return TRUSTED_ORIGINS.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  if (fetchSite !== undefined) {
    return fetchSite === 'same-origin';
  }

  // Allow terminal-based and other non-browser API clients.
  return true;
}


const server = http.createServer(async (req, res) => {
  applySecurityHeaders(res);

  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  let session = null;
  let db = null;

  try {
    if (
      pathname.startsWith('/api/') &&
      !isTrustedRequest(req)
    ) {
      return json(res, 403, {
        message: 'Request origin is not allowed.'
      });
    }
    if (
      pathname.startsWith('/api/') &&
      pathname !== '/api/health' &&
      pathname !== '/api/options'
    ) {
      if (DEMO_MODE) {
        session = getDemoSession(req, res);

        if (!session) {
          return json(res, 503, {
            message: 'Demo capacity reached. Please try again later.'
          });
        }

        session.activeRequests += 1;
        db = session.db;
      } else {
        db = await ensureDatabase();
      }
    }
    if (pathname === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true });

    if (pathname === '/api/session' && req.method === 'GET') {
      return json(res, 200, {
        demoMode: DEMO_MODE,
        sessionTimeoutMinutes: DEMO_MODE
          ? DEMO_SESSION_TTL / 60000
          : null,
        maxApplications: DEMO_MODE
          ? MAX_DEMO_APPLICATIONS
          : null
      });
    }


    if (pathname === '/api/demo/reset' && req.method === 'POST') {
      if (!DEMO_MODE) {
        return json(res, 403, {
          message: 'Reset is only available in demo mode.'
        });
      }

      if (session.activeRequests > 1) {
        return json(res, 409, {
          message: 'Please wait for pending requests to finish.'
        });
      }

      db.exec('BEGIN');

      try {
        db.exec('DELETE FROM job_applications');

        insertApplicationRows(db, seedApplications());

        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }

      return json(res, 200, {
        message: 'Demo workspace has been reset successfully.'
      });
    }


    if (pathname === '/api/options' && req.method === 'GET') return json(res, 200, { statuses: STATUSES, portals: PORTALS });
    if (pathname === '/api/dashboard' && req.method === 'GET') return json(res, 200, dashboard(readApplications(db)));
    if (pathname === '/api/reminders/upcoming' && req.method === 'GET') {
      return json(res, 200, dashboard(readApplications(db)).upcoming);
    }
    if (pathname === '/api/reminders/due' && req.method === 'GET') {
      const today = dateOnly(new Date());
      const due = (readApplications(db)).filter((item) => item.reminder_date === today && !['Rejected', 'Withdrawn'].includes(item.status)).map(decorate);
      return json(res, 200, due);
    }
    if (pathname === '/api/applications' && req.method === 'GET') {
      const items = queryApplications(readApplications(db), url.searchParams).map(decorate);
      return json(res, 200, { items, total: items.length });
    }

    if (pathname === '/api/applications' && req.method === 'POST') {
      const { value, errors } = validateApplication(await body(req));

      if (Object.keys(errors).length) {
        return json(res, 422, {
          message: 'Please correct the highlighted fields.',
          errors
        });
      }

      // Enforce the demo limit before inserting a record.
      if (DEMO_MODE) {
        const { count } = db.prepare(
          'SELECT COUNT(*) AS count FROM job_applications'
        ).get();

        if (count >= MAX_DEMO_APPLICATIONS) {
          return json(res, 409, {
            message: `Demo mode allows a maximum of ${MAX_DEMO_APPLICATIONS} applications. Delete an existing application or reset your demo workspace.`
          });
        }
      }

      const now = new Date().toISOString();

      const application = {
        id: randomUUID(),
        ...value,
        created_at: now,
        updated_at: now
      };

      db.prepare(`
        INSERT INTO job_applications (
          id, date_applied, company_name, job_id,
          job_role, location, status, portal_applied,
          portal_custom, reminder_date, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        application.id,
        application.date_applied,
        application.company_name,
        application.job_id,
        application.job_role,
        application.location,
        application.status,
        application.portal_applied,
        application.portal_custom,
        application.reminder_date,
        application.created_at,
        application.updated_at
      );

      return json(res, 201, decorate(application));
    }

    const match = pathname.match(/^\/api\/applications\/([^/]+)(?:\/(status))?$/);
    if (match) {
      const [, id, action] = match;
      const application = findApplication(db, id);
      if (!application) return json(res, 404, { message: 'Application not found.' });
      if (req.method === 'GET' && !action) return json(res, 200, decorate(application));
      if (req.method === 'DELETE' && !action) {
        db.prepare('DELETE FROM job_applications WHERE id = ?').run(id);
        return json(res, 200, { message: 'Application deleted.' });
      }
      if (req.method === 'PATCH' && action === 'status') {
        const { status } = await body(req);
        if (!STATUSES.includes(status)) return json(res, 422, { message: 'Choose a valid application status.', errors: { status: 'Choose a valid application status.' } });
        const updated_at = new Date().toISOString();
        db.prepare('UPDATE job_applications SET status = ?, updated_at = ? WHERE id = ?').run(status, updated_at, id);
        return json(res, 200, decorate({ ...application, status, updated_at }));
      }
      if (req.method === 'PUT' && !action) {
        const { value, errors } = validateApplication(await body(req));
        if (Object.keys(errors).length) return json(res, 422, { message: 'Please correct the highlighted fields.', errors });
        const updated_at = new Date().toISOString();
        db.prepare(`UPDATE job_applications SET
          date_applied = ?, company_name = ?, job_id = ?, job_role = ?, location = ?, status = ?, portal_applied = ?, portal_custom = ?, reminder_date = ?, updated_at = ?
          WHERE id = ?`).run(value.date_applied, value.company_name, value.job_id, value.job_role, value.location, value.status, value.portal_applied, value.portal_custom, value.reminder_date, updated_at, id);
        return json(res, 200, decorate({ ...application, ...value, updated_at }));
      }
    }
    if (pathname.startsWith('/api/')) return json(res, 404, { message: 'Endpoint not found.' });
    return serveStatic(req, res, pathname);

  } catch (error) {
    const allowedErrorCodes = [400, 413, 415];

    const statusCode = allowedErrorCodes.includes(error.statusCode)
      ? error.statusCode
      : 500;

    if (statusCode === 500) {
      console.error(error);
    }

    if (res.destroyed || res.writableEnded) {
      return;
    }

    return json(res, statusCode, {
      message: statusCode === 500
        ? 'The request could not be completed.'
        : error.message
    });
  } finally {
    if (session) {
      session.activeRequests -= 1;
      session.lastAccess = Date.now();
    }
  }
});



async function startServer() {
  if (!DEMO_MODE) {
    await ensureDatabase();
  } else {
    setInterval(cleanupDemoSessions, 60 * 1000).unref();
  }

  server.listen(PORT, () => {
    console.log(`JobWise is running at http://localhost:${PORT}`);
    console.log(`Mode: ${DEMO_MODE ? 'DEMO' : 'PERSONAL'}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start JobWise:', error);
  process.exit(1);
});
