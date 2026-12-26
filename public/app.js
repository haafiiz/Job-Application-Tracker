
const state = {
  session: {
    demoMode: false,
    sessionTimeoutMinutes: null,
    maxApplications: null
  },
  options: { statuses: [], portals: [] },
  dashboard: null,
  applications: [],
  selected: null,
  insight: 'roles',
  filters: {},
  deleteId: null,
  dueIds: new Set()
};


const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const API = '/api';


async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const contentType = response.headers.get('content-type') || '';

  const data = contentType.includes('application/json')
    ? await response.json()
    : {};

  if (!response.ok) {
    const error = new Error(
      data.message || 'Something went wrong. Please try again.'
    );

    error.data = data;
    error.status = response.status;

    throw error;
  }

  return data;
}


function formatDate(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return '—';
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-IN', options).format(date);
}

function formatToday() {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());
}

function toISODate(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function relativeReminder(value) {
  if (!value) return '';
  const today = new Date(`${toISODate()}T12:00:00`);
  const target = new Date(`${value}T12:00:00`);
  const days = Math.round((target - today) / 86_400_000);
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

function statusClass(status) {
  return `status-${status.toLowerCase().replaceAll(' ', '-')}`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
}

function statusBadge(status) {
  return `<span class="status-badge ${statusClass(status)}">${escapeHtml(status)}</span>`;
}

function showToast(message, type = '') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  $('#toastRegion').append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function setPageTitle(view, application = null) {
  const topbar = {
    dashboard: [
      'YOUR JOB SEARCH, ORGANIZED',
      'Good morning.'
    ],
    applications: [
      'YOUR PIPELINE',
      'Job applications'
    ],
    add: [
      application ? 'UPDATE OPPORTUNITY' : 'NEW OPPORTUNITY',
      application ? 'Edit application' : 'Add application'
    ],
    details: [
      'APPLICATION DETAILS',
      'Opportunity overview'
    ],
    reminders: [
      'FOLLOW-UP QUEUE',
      'Upcoming reminders'
    ],
    settings: [
      'PREFERENCES',
      'Settings'
    ]
  }[view];

  if (!topbar) return;

  $('#topbarEyebrow').textContent = topbar[0];
  $('#pageTitle').textContent = topbar[1];
}

function setActiveNav(view) {
  $$('.nav-link, .mobile-nav-link').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
}

async function showView(view, { application = null } = {}) {
  if (view === 'add') prepareForm(application);
  if (view === 'details' && application) state.selected = application;
  $$('.view').forEach((section) => section.classList.toggle('active', section.id === `view-${view}`));
  setActiveNav(view);
  setPageTitle(view, application);
  history.replaceState(null, '', `#${view}`);
  if (view === 'dashboard') await refreshDashboard();
  if (view === 'applications') await loadApplications();
  if (view === 'reminders') await loadRemindersPage();
  if (view === 'settings') updateNotificationStatus();
  if (view === 'details') await renderDetails();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderSummary(totals) {
  const cards = [
    ['Total applications', totals.total, '#6d5ce8'],
    ['Applied this week', totals.week, '#377ad3'],
    ['Applied this month', totals.month, '#78879b'],
    ['Active applications', totals.active, '#4ba889'],
    ['Interviews', totals.interviews, '#d88e2e'],
    ['Offers', totals.offers, '#2eae7c'],
    ['Rejected', totals.rejected, '#cd5c72']
  ];
  $('#summaryGrid').innerHTML = cards.map(([label, value, accent]) => `<article class="summary-card" style="--accent:${accent}"><div class="summary-value">${value}</div><div class="summary-label">${label}</div></article>`).join('');
}

const STATUS_COLORS = { Applied: '#5f81c6', 'Under Review': '#e5b158', Shortlisted: '#9b7bd7', Interview: '#51af91', Offer: '#2fac7a', Rejected: '#d67489', Withdrawn: '#aab2c0' };

function renderStatusOverview(statusCounts, total) {
  const nonzero = statusCounts.filter((item) => item.value);
  const slices = total ? nonzero.reduce((acc, item, index) => {
    const start = acc.end;
    const end = start + (item.value / total) * 100;
    acc.end = end;
    acc.values.push(`${STATUS_COLORS[item.status]} ${start}% ${end}%`);
    return acc;
  }, { end: 0, values: [] }).values.join(', ') : '#e8ecf3 0 100%';
  $('#statusOverview').innerHTML = `<div class="status-donut" style="background:conic-gradient(${slices})"><div class="donut-center"><strong>${total}</strong><span>Total</span></div></div><div class="status-legend">${statusCounts.map((item) => `<div class="legend-item"><i class="legend-dot" style="background:${STATUS_COLORS[item.status]}"></i><span>${escapeHtml(item.status)}</span><strong>${item.value}</strong></div>`).join('')}</div>`;
}

function reminderMarkup(item, wide = false) {
  const day = item.reminder_date ? new Date(`${item.reminder_date}T12:00:00`).getDate() : '–';
  return `<article class="${wide ? 'reminder-wide' : 'reminder-item'}" data-open-id="${item.id}"><div class="reminder-date">${day}</div><div>${wide ? `<h2>${escapeHtml(item.company_name)} <span class="status-badge ${statusClass(item.status)}">${escapeHtml(item.status)}</span></h2><p>${escapeHtml(item.job_role)} · ${escapeHtml(item.location)} · ${formatDate(item.reminder_date)}</p>` : `<div class="reminder-title">Follow up with ${escapeHtml(item.company_name)}</div><div class="reminder-subtitle">${escapeHtml(item.job_role)}</div>`}</div>${wide ? `<div class="reminder-relative">${relativeReminder(item.reminder_date)}</div>` : `<div class="reminder-relative">${relativeReminder(item.reminder_date)}</div>`}</article>`;
}

function renderDashboardReminders(items) {
  $('#dashboardReminders').innerHTML = items.length ? `<div class="reminder-list">${items.slice(0, 4).map((item) => reminderMarkup(item)).join('')}</div>` : '<p class="empty-mini">No upcoming reminders. You’re all caught up.</p>';
}

function renderRecent(items) {
  $('#recentApplications').innerHTML = items.length ? items.map((item) => `<tr data-open-id="${item.id}"><td class="company-cell">${escapeHtml(item.company_name)}</td><td>${escapeHtml(item.job_role)}</td><td>${formatDate(item.date_applied, { day: 'numeric', month: 'short' })}</td><td>${statusBadge(item.status)}</td><td class="row-arrow">→</td></tr>`).join('') : '<tr><td colspan="5" class="empty-mini">Your recent applications will appear here.</td></tr>';
}

function renderInsights() {
  const items = state.dashboard?.[state.insight] || [];
  const total = state.dashboard?.totals.total || 0;
  $('#insightsList').innerHTML = items.length ? `<div class="insight-list">${items.slice(0, 5).map((item) => { const percent = total ? Math.round((item.value / total) * 100) : 0; return `<div class="insight-row"><div><div class="insight-label-row"><span class="insight-label">${escapeHtml(item.label)}</span><span class="insight-number">${item.value}</span></div><div class="insight-bar"><span style="width:${percent}%"></span></div></div><span class="insight-percentage">${percent}%</span></div>`; }).join('')}</div>` : '<p class="empty-mini">Application insights will emerge here.</p>';
  $$('.insight-tab').forEach((button) => button.classList.toggle('active', button.dataset.insight === state.insight));
}

async function refreshDashboard() {
  try {
    state.dashboard = await api('/dashboard');
    $('#todayLabel').textContent = formatToday();
    renderSummary(state.dashboard.totals);
    renderStatusOverview(state.dashboard.statusCounts, state.dashboard.totals.total);
    renderDashboardReminders(state.dashboard.upcoming);
    renderRecent(state.dashboard.recent);
    renderInsights();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function currentQuery() {
  const [sort, order] = $('#sortSelect').value.split(':');
  const values = {
    q: $('#searchInput').value.trim(),
    status: $('#filterStatus').value,
    location: $('#filterLocation').value,
    job_role: $('#filterRole').value,
    portal_applied: $('#filterPortal').value,
    date_from: $('#filterFrom').value,
    date_to: $('#filterTo').value,
    sort,
    order
  };
  return new URLSearchParams(Object.entries(values).filter(([, value]) => value)).toString();
}

function renderApplicationTable(items) {
  if (!items.length) {
    $('#applicationsList').innerHTML = `<div class="empty-state"><div class="empty-illustration">＋</div><h2>No job applications yet.</h2><p>Start tracking your job search by adding your first application.</p><button class="primary-button" data-view="add">Add application</button></div>`;
    return;
  }
  const rows = items.map((item) => `<tr data-open-id="${item.id}"><td>${formatDate(item.date_applied)}</td><td><div class="company-name">${escapeHtml(item.company_name)}</div><div class="sub-value">${escapeHtml(item.job_id || 'No job ID')}</div></td><td>${escapeHtml(item.job_role)}</td><td>${escapeHtml(item.location)}</td><td>${statusBadge(item.status)}</td><td>${escapeHtml(item.portal_label)}</td><td>${item.reminder_date ? `<div>${formatDate(item.reminder_date)}</div><div class="sub-value">${relativeReminder(item.reminder_date)}</div>` : '—'}</td><td><div class="table-actions"><button class="table-action" data-action="view" data-id="${item.id}" title="View application" aria-label="View ${escapeHtml(item.company_name)}">⌕</button><button class="table-action" data-action="edit" data-id="${item.id}" title="Edit application" aria-label="Edit ${escapeHtml(item.company_name)}">✎</button><button class="table-action delete" data-action="delete" data-id="${item.id}" title="Delete application" aria-label="Delete ${escapeHtml(item.company_name)}">×</button></div></td></tr>`).join('');
  const cards = items.map((item) => `<article class="application-card" data-open-id="${item.id}"><div class="application-card-top"><div><h3>${escapeHtml(item.company_name)}</h3><p class="role">${escapeHtml(item.job_role)}</p></div>${statusBadge(item.status)}</div><div class="application-card-facts"><div class="card-fact"><b>Location</b>${escapeHtml(item.location)}</div><div class="card-fact"><b>Applied</b>${formatDate(item.date_applied)}</div><div class="card-fact"><b>Portal</b>${escapeHtml(item.portal_label)}</div><div class="card-fact"><b>Reminder</b>${item.reminder_date ? relativeReminder(item.reminder_date) : 'Not set'}</div></div><div class="application-card-actions"><button class="table-action" data-action="view" data-id="${item.id}">View</button><button class="table-action" data-action="edit" data-id="${item.id}">Edit</button></div></article>`).join('');
  $('#applicationsList').innerHTML = `<table class="applications-table"><thead><tr><th>Date applied</th><th>Company</th><th>Job role</th><th>Location</th><th>Status</th><th>Portal</th><th>Reminder</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table><div class="application-cards">${cards}</div>`;
}

function setSelectOptions(id, values, firstLabel) {
  const previous = $(id).value;
  $(id).innerHTML = `<option value="">${firstLabel}</option>${values.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('')}`;
  if (values.includes(previous)) $(id).value = previous;
}

async function populateFilters() {
  const all = await api('/applications?sort=company_name&order=asc');
  const unique = (field) => [...new Set(all.items.map((item) => item[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  setSelectOptions('#filterStatus', state.options.statuses, 'All statuses');
  setSelectOptions('#filterLocation', unique('location'), 'All locations');
  setSelectOptions('#filterRole', unique('job_role'), 'All roles');
  setSelectOptions('#filterPortal', [...new Set(all.items.map((item) => item.portal_applied).filter(Boolean))].sort(), 'All portals');
}

async function loadApplications() {
  try {
    const result = await api(`/applications?${currentQuery()}`);
    state.applications = result.items;
    renderApplicationTable(result.items);
    $('#applicationCount').textContent = `${result.total} application${result.total === 1 ? '' : 's'}`;
    const activeFilters = ['#filterStatus', '#filterLocation', '#filterRole', '#filterPortal', '#filterFrom', '#filterTo'].filter((selector) => $(selector).value).length;
    $('#filterCount').textContent = activeFilters || '';
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function prepareForm(application = null) {
  state.selected = application;
  const form = $('#applicationForm');
  form.reset();
  clearFormErrors();
  $('#applicationId').value = application?.id || '';
  $('#formEyebrow').textContent = application
    ? 'UPDATE OPPORTUNITY'
    : 'NEW OPPORTUNITY';

  $('#formHeading').textContent = application
    ? 'Edit an application'
    : 'Add an application';

  $('#formDescription').textContent = application
    ? 'Update your application details and keep your job search on track.'
    : 'Save the essentials now. You can always add more context as the conversation unfolds.';
  $('#formTitle').textContent = application ? 'Edit application' : 'Application details';
  $('#formSubtitle').textContent = application ? 'Keep this opportunity accurate and up to date.' : 'Fields marked * are required.';
  $('#saveApplication').textContent = application ? 'Save changes' : 'Save application';
  $('#dateApplied').value = application?.date_applied || toISODate();
  $('#companyName').value = application?.company_name || '';
  $('#jobId').value = application?.job_id || '';
  $('#jobRole').value = application?.job_role || '';
  $('#location').value = application?.location || '';
  $('#status').value = application?.status || 'Applied';
  $('#portal').value = application?.portal_applied || 'LinkedIn';
  $('#portalCustom').value = application?.portal_custom || '';
  $('#reminderDate').value = application?.reminder_date || '';
  toggleOtherPortal();
}

function clearFormErrors() {
  $('#formError').hidden = true;
  $$('.form-field').forEach((field) => { field.classList.remove('invalid'); $('.field-error', field).textContent = ''; });
}

function displayFormErrors(error) {
  clearFormErrors();
  $('#formError').textContent = error.message;
  $('#formError').hidden = false;
  Object.entries(error.data?.errors || {}).forEach(([fieldName, message]) => {
    const field = $(`[name="${fieldName}"]`);
    if (field) {
      const wrapper = field.closest('.form-field');
      wrapper.classList.add('invalid');
      $('.field-error', wrapper).textContent = message;
    }
  });
}

function toggleOtherPortal() {
  const other = $('#portal').value === 'Other';
  $('#otherPortalField').hidden = !other;
  $('#portalCustom').required = other;
}

function formPayload() {
  return {
    date_applied: $('#dateApplied').value,
    company_name: $('#companyName').value,
    job_id: $('#jobId').value,
    job_role: $('#jobRole').value,
    location: $('#location').value,
    status: $('#status').value,
    portal_applied: $('#portal').value,
    portal_custom: $('#portalCustom').value,
    reminder_date: $('#reminderDate').value
  };
}

async function saveApplication(event) {
  event.preventDefault();
  const id = $('#applicationId').value;
  const submit = $('#saveApplication');
  submit.disabled = true;
  submit.textContent = id ? 'Saving…' : 'Saving…';
  try {
    const application = await api(id ? `/applications/${id}` : '/applications', { method: id ? 'PUT' : 'POST', body: JSON.stringify(formPayload()) });
    showToast(`${application.company_name} has been ${id ? 'updated' : 'added'} to your tracker.`, 'success');
    await populateFilters();
    await showView('applications');
    await refreshDashboard();
  } catch (error) {
    if (error.status === 422) displayFormErrors(error); else { $('#formError').textContent = error.message; $('#formError').hidden = false; }
  } finally {
    submit.disabled = false;
    submit.textContent = id ? 'Save changes' : 'Save application';
  }
}

async function renderDetails() {
  if (!state.selected?.id) return showView('applications');
  try {
    const item = await api(`/applications/${state.selected.id}`);
    state.selected = item;
    const statusOptions = state.options.statuses.map((status) => `<option value="${escapeHtml(status)}" ${status === item.status ? 'selected' : ''}>${escapeHtml(status)}</option>`).join('');
    $('#detailsContent').innerHTML = `<div class="details-layout"><section class="details-hero"><p class="eyebrow">${escapeHtml(item.location)} · ${formatDate(item.date_applied)}</p><h1>${escapeHtml(item.company_name)}</h1><p class="hero-role">${escapeHtml(item.job_role)}${item.job_id ? ` · ${escapeHtml(item.job_id)}` : ''}</p><div class="hero-actions"><button class="secondary-button" data-action="edit" data-id="${item.id}">✎ Edit application</button><button class="secondary-button" data-action="delete" data-id="${item.id}">× Delete</button></div></section><div class="details-grid"><section class="detail-panel"><h2>Application information</h2><dl class="details-list"><div class="detail-row"><dt>Company</dt><dd>${escapeHtml(item.company_name)}</dd></div><div class="detail-row"><dt>Job role</dt><dd>${escapeHtml(item.job_role)}</dd></div><div class="detail-row"><dt>Job ID</dt><dd>${escapeHtml(item.job_id || 'Not provided')}</dd></div><div class="detail-row"><dt>Location</dt><dd>${escapeHtml(item.location)}</dd></div><div class="detail-row"><dt>Date applied</dt><dd>${formatDate(item.date_applied)}</dd></div><div class="detail-row"><dt>Portal</dt><dd>${escapeHtml(item.portal_label)}</dd></div></dl></section><aside><section class="detail-panel"><h2>Progress</h2><div class="status-callout"><p>CURRENT STATUS</p>${statusBadge(item.status)}<div class="status-picker"><select id="detailStatus">${statusOptions}</select><button class="primary-button" id="updateStatus" data-id="${item.id}">Update</button></div></div><div class="reminder-callout">${item.reminder_date ? `<strong>${relativeReminder(item.reminder_date)}</strong><p>Follow up on <b>${formatDate(item.reminder_date)}</b>. Keep the conversation moving with a timely check-in.</p>` : '<strong>No reminder set</strong><p>Add a reminder so this opportunity stays visible at the right moment.</p>'}</div></section></aside></div></div>`;
  } catch (error) {
    showToast(error.message, 'error');
    await showView('applications');
  }
}

async function updateStatus(id) {
  const status = $('#detailStatus').value;
  try {
    const item = await api(`/applications/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    state.selected = item;
    showToast(`Status updated to ${status}.`, 'success');
    await renderDetails();
    await refreshDashboard();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function loadRemindersPage() {
  try {
    const items = await api('/reminders/upcoming');
    $('#remindersList').innerHTML = items.length ? items.map((item) => reminderMarkup(item, true)).join('') : `<div class="empty-state"><div class="empty-illustration">◷</div><h2>No upcoming reminders.</h2><p>You’re up to date. Add a reminder when you save an application to plan your next follow-up.</p><button class="primary-button" data-view="add">Add application</button></div>`;
  } catch (error) {
    showToast(error.message, 'error');
  }
}


function askForNotifications() {
  if (state.session.demoMode) {
    showToast('Browser notifications are disabled in demo mode.');
    return;
  }

  if (!('Notification' in window)) {
    showToast('Browser notifications are not available here.', 'error');
    return;
  }

  Notification.requestPermission().then((permission) => {
    updateNotificationStatus();

    if (permission === 'granted') {
      showToast('Web reminder alerts are enabled.', 'success');
    } else {
      showToast(
        'Notifications are off. You can change this in browser settings.',
        'error'
      );
    }
  }).catch(() => {
    showToast('Could not update notification permission.', 'error');
  });
}



function updateNotificationStatus() {
  if (state.session.demoMode) {
    $('#notificationStatus').textContent =
      'Browser notifications are disabled in demo mode. ' +
      'You can still explore reminders within the application.';

    $('#settingsNotifications').textContent =
      'Unavailable in demo mode';

    $('#settingsNotifications').disabled = true;

    return;
  }

  const available = 'Notification' in window;
  const permission = available
    ? Notification.permission
    : 'unsupported';

  const message = permission === 'granted'
    ? 'Web alerts are enabled.'
    : permission === 'denied'
      ? 'Web alerts are blocked by your browser.'
      : 'Web alerts are not enabled yet.';

  $('#notificationStatus').textContent = message;

  $('#settingsNotifications').textContent =
    permission === 'granted'
      ? 'Notifications enabled'
      : 'Enable notifications';

  $('#settingsNotifications').disabled =
    permission === 'granted' || !available;
}


async function checkDueReminders({ announce = false } = {}) {
  try {
    const items = await api('/reminders/due');

    $('#notification-dot').hidden = !items.length;

    for (const item of items) {
      const message =
        `Reminder: Follow up on your ${item.job_role} ` +
        `application at ${item.company_name}.`;

      if (state.session.demoMode) {
        if (announce) showToast(message);
        continue;
      }

      if (!state.dueIds.has(item.id)) {
        state.dueIds.add(item.id);

        if (announce) showToast(message);

        if (
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification('Jobwise reminder', {
            body: message
          });
        }
      }
    }

    if (state.session.demoMode && announce && !items.length) {
      showToast('No reminders are due. You’re all caught up.');
    }
  } catch (error) {
    if (announce) showToast(error.message, 'error');
  }
}



function confirmDelete(id) {
  state.deleteId = id;
  $('#confirmModal').hidden = false;
}

async function deleteApplication() {
  if (!state.deleteId) return;
  const id = state.deleteId;
  $('#confirmDelete').disabled = true;
  try {
    await api(`/applications/${id}`, { method: 'DELETE' });
    $('#confirmModal').hidden = true;
    state.deleteId = null;
    showToast('Application deleted.', 'success');
    await populateFilters();
    await showView('applications');
    await refreshDashboard();
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    $('#confirmDelete').disabled = false;
  }
}

function debounce(callback, delay = 240) {
  let timeout;
  return (...args) => { clearTimeout(timeout); timeout = setTimeout(() => callback(...args), delay); };
}

function bindEvents() {
  document.addEventListener('click', async (event) => {
    const nav = event.target.closest('[data-view]');
    if (nav) { event.preventDefault(); await showView(nav.dataset.view); return; }
    const open = event.target.closest('[data-open-id]');
    if (open && !event.target.closest('button')) { await showView('details', { application: { id: open.dataset.openId } }); return; }
    const action = event.target.closest('[data-action]');
    if (action) {
      event.stopPropagation();
      if (action.dataset.action === 'view') await showView('details', { application: { id: action.dataset.id } });
      if (action.dataset.action === 'edit') {
        const current = action.dataset.id === state.selected?.id ? state.selected : await api(`/applications/${action.dataset.id}`);
        await showView('add', { application: current });
      }
      if (action.dataset.action === 'delete') confirmDelete(action.dataset.id);
      return;
    }
    if (event.target.id === 'updateStatus') await updateStatus(event.target.dataset.id);
  });
  $('#resetDemoWorkspace').addEventListener(
    'click',
    resetDemoWorkspace
  );
  $('#applicationForm').addEventListener('submit', saveApplication);
  $('#portal').addEventListener('change', toggleOtherPortal);
  $('#searchInput').addEventListener('input', debounce(loadApplications));
  ['#filterStatus', '#filterLocation', '#filterRole', '#filterPortal', '#filterFrom', '#filterTo', '#sortSelect'].forEach((selector) => $(selector).addEventListener('change', loadApplications));
  $('#filtersButton').addEventListener('click', () => { const drawer = $('#filterDrawer'); drawer.hidden = !drawer.hidden; $('#filtersButton').setAttribute('aria-expanded', String(!drawer.hidden)); });
  $('#resetFilters').addEventListener('click', () => { ['#filterStatus', '#filterLocation', '#filterRole', '#filterPortal', '#filterFrom', '#filterTo'].forEach((selector) => { $(selector).value = ''; }); loadApplications(); });
  $$('.insight-tab').forEach((button) => button.addEventListener('click', () => { state.insight = button.dataset.insight; renderInsights(); }));
  $('#requestNotifications').addEventListener('click', askForNotifications);
  $('#settingsNotifications').addEventListener('click', askForNotifications);
  $('.notification-toggle').addEventListener('click', () => checkDueReminders({ announce: true }));
  $('#cancelDelete').addEventListener('click', () => { $('#confirmModal').hidden = true; state.deleteId = null; });
  $('#confirmDelete').addEventListener('click', deleteApplication);
  $('#confirmModal').addEventListener('click', (event) => { if (event.target.id === 'confirmModal') { $('#confirmModal').hidden = true; state.deleteId = null; } });
}


function configureDemoMode() {
  const banner = $('#demoBanner');

  banner.hidden = !state.session.demoMode;

  if (!state.session.demoMode) return;

  const { sessionTimeoutMinutes, maxApplications } = state.session;

  $('#demoLimits').textContent =
    `${sessionTimeoutMinutes}-minute inactivity timeout · ` +
    `Maximum ${maxApplications} applications`;

  $('#dataStorageDescription').textContent =
    'Your demo workspace is stored temporarily in memory. ' +
    `It expires after ${sessionTimeoutMinutes} minutes of inactivity ` +
    'and may be cleared when the server restarts. ' +
    'You can restore the original sample data using Reset workspace.';

  $('#requestNotifications').disabled = true;

  $('#requestNotifications').textContent =
    'Alerts disabled in demo';

  updateNotificationStatus();
}



async function resetDemoWorkspace() {
  if (!state.session.demoMode) return;

  const confirmed = window.confirm(
    'Reset your demo workspace?\n\n' +
    'All your changes will be removed and the original ' +
    'sample applications will be restored.'
  );

  if (!confirmed) return;

  const button = $('#resetDemoWorkspace');
  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = 'Resetting...';

  try {
    await api('/demo/reset', {
      method: 'POST'
    });
  } catch (error) {
    showToast(error.message, 'error');

    button.disabled = false;
    button.textContent = originalText;

    return;
  }

  // Reload the workspace and clear stale frontend state.
  window.location.hash = '#dashboard';
  window.location.reload();
}


async function initialize() {
  try {
    // Establish the visitor session before loading application data.
    state.session = await api('/session');

    configureDemoMode();

    state.options = await api('/options');
    $('#status').innerHTML = state.options.statuses.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join('');
    $('#portal').innerHTML = state.options.portals.map((portal) => `<option value="${escapeHtml(portal)}">${escapeHtml(portal)}</option>`).join('');
    await populateFilters();
    bindEvents();
    await refreshDashboard();
    await checkDueReminders();
    const initial = location.hash.replace('#', '');
    if (['applications', 'add', 'reminders', 'settings'].includes(initial)) await showView(initial);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (!state.session.demoMode) {
      window.setInterval(
        () => checkDueReminders(),
        60 * 60 * 1000
      );
    }
  } catch (error) {
    showToast(`Could not connect to your tracker: ${error.message}`, 'error');
  }
}





initialize();
