const http = require('node:http');
const { readFile, mkdir } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 4173);
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'applications.json');
const DATABASE_FILE = path.join(DATA_DIR, 'jobwise.sqlite');
const STATUSES = ['Applied', 'Under Review', 'Shortlisted', 'Interview', 'Offer', 'Rejected', 'Withdrawn'];
const PORTALS = ['LinkedIn', 'Naukri', 'Indeed', 'Glassdoor', 'Company Website', 'Referral', 'Other'];
const ACTIVE_STATUSES = new Set(['Applied', 'Under Review', 'Shortlisted', 'Interview']);
let database;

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

async function ensureDatabase() {
  await mkdir(DATA_DIR, { recursive: true });
  if (database) return;
  database = new DatabaseSync(DATABASE_FILE);
  database.exec(`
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
    CREATE INDEX IF NOT EXISTS idx_job_applications_date_applied ON job_applications(date_applied);
    CREATE INDEX IF NOT EXISTS idx_job_applications_reminder_date ON job_applications(reminder_date);
  `);
  const { count } = database.prepare('SELECT COUNT(*) AS count FROM job_applications').get();
  if (count === 0) {
    let initial = [];
    try {
      const legacy = JSON.parse(await readFile(DATA_FILE, 'utf8'));
      if (Array.isArray(legacy)) initial = legacy;
    } catch { /* A fresh install has no legacy data file. */ }
    const rows = initial.length ? initial : seedApplications();
    const insert = database.prepare(`INSERT INTO job_applications
      (id, date_applied, company_name, job_id, job_role, location, status, portal_applied, portal_custom, reminder_date, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    database.exec('BEGIN');
    try {
      rows.forEach((item) => insert.run(item.id || randomUUID(), item.date_applied, item.company_name, item.job_id || '', item.job_role, item.location, item.status, item.portal_applied, item.portal_custom || '', item.reminder_date || '', item.created_at || new Date().toISOString(), item.updated_at || new Date().toISOString()));
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }
}

async function readApplications() {
  await ensureDatabase();
  return database.prepare('SELECT * FROM job_applications').all();
}

async function findApplication(id) {
  await ensureDatabase();
  return database.prepare('SELECT * FROM job_applications WHERE id = ?').get(id);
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

async function body(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error('Request body is too large.');
  }
  try { return JSON.parse(raw || '{}'); } catch { throw new Error('Invalid JSON request body.'); }
}

function isValidDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
}

function validateApplication(payload) {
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  try {
    if (pathname === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true });
    if (pathname === '/api/options' && req.method === 'GET') return json(res, 200, { statuses: STATUSES, portals: PORTALS });
    if (pathname === '/api/dashboard' && req.method === 'GET') return json(res, 200, dashboard(await readApplications()));
    if (pathname === '/api/reminders/upcoming' && req.method === 'GET') {
      return json(res, 200, dashboard(await readApplications()).upcoming);
    }
    if (pathname === '/api/reminders/due' && req.method === 'GET') {
      const today = dateOnly(new Date());
      const due = (await readApplications()).filter((item) => item.reminder_date === today && !['Rejected', 'Withdrawn'].includes(item.status)).map(decorate);
      return json(res, 200, due);
    }
    if (pathname === '/api/applications' && req.method === 'GET') {
      const items = queryApplications(await readApplications(), url.searchParams).map(decorate);
      return json(res, 200, { items, total: items.length });
    }
    if (pathname === '/api/applications' && req.method === 'POST') {
      const { value, errors } = validateApplication(await body(req));
      if (Object.keys(errors).length) return json(res, 422, { message: 'Please correct the highlighted fields.', errors });
      const now = new Date().toISOString();
      const application = { id: randomUUID(), ...value, created_at: now, updated_at: now };
      await ensureDatabase();
      database.prepare(`INSERT INTO job_applications
        (id, date_applied, company_name, job_id, job_role, location, status, portal_applied, portal_custom, reminder_date, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(application.id, application.date_applied, application.company_name, application.job_id, application.job_role, application.location, application.status, application.portal_applied, application.portal_custom, application.reminder_date, application.created_at, application.updated_at);
      return json(res, 201, decorate(application));
    }
    const match = pathname.match(/^\/api\/applications\/([^/]+)(?:\/(status))?$/);
    if (match) {
      const [, id, action] = match;
      const application = await findApplication(id);
      if (!application) return json(res, 404, { message: 'Application not found.' });
      if (req.method === 'GET' && !action) return json(res, 200, decorate(application));
      if (req.method === 'DELETE' && !action) {
        database.prepare('DELETE FROM job_applications WHERE id = ?').run(id);
        return json(res, 200, { message: 'Application deleted.' });
      }
      if (req.method === 'PATCH' && action === 'status') {
        const { status } = await body(req);
        if (!STATUSES.includes(status)) return json(res, 422, { message: 'Choose a valid application status.', errors: { status: 'Choose a valid application status.' } });
        const updated_at = new Date().toISOString();
        database.prepare('UPDATE job_applications SET status = ?, updated_at = ? WHERE id = ?').run(status, updated_at, id);
        return json(res, 200, decorate({ ...application, status, updated_at }));
      }
      if (req.method === 'PUT' && !action) {
        const { value, errors } = validateApplication(await body(req));
        if (Object.keys(errors).length) return json(res, 422, { message: 'Please correct the highlighted fields.', errors });
        const updated_at = new Date().toISOString();
        database.prepare(`UPDATE job_applications SET
          date_applied = ?, company_name = ?, job_id = ?, job_role = ?, location = ?, status = ?, portal_applied = ?, portal_custom = ?, reminder_date = ?, updated_at = ?
          WHERE id = ?`).run(value.date_applied, value.company_name, value.job_id, value.job_role, value.location, value.status, value.portal_applied, value.portal_custom, value.reminder_date, updated_at, id);
        return json(res, 200, decorate({ ...application, ...value, updated_at }));
      }
    }
    if (pathname.startsWith('/api/')) return json(res, 404, { message: 'Endpoint not found.' });
    return serveStatic(req, res, pathname);
  } catch (error) {
    console.error(error);
    return json(res, error.message === 'Invalid JSON request body.' || error.message === 'Request body is too large.' ? 400 : 500, { message: error.message || 'The request could not be completed.' });
  }
});

ensureDatabase().then(() => server.listen(PORT, () => console.log(`Job Application Tracker is running at http://localhost:${PORT}`)));
