'use strict';

const el = id => document.getElementById(id);
const states = { open: 'Open', in_review: 'In review', resolved: 'Resolved', dismissed: 'Dismissed' };
const text = (tag, value) => Object.assign(document.createElement(tag), { textContent: value });
const date = value => new Date(value).toLocaleString();
const message = value => { el('message').textContent = value; };
let config, token, selected, cursor, expires;
let listVersion = 0, detailVersion = 0;

function options(select, except) {
  select.replaceChildren(...Object.entries(states).filter(([value]) => value !== except)
    .map(([value, label]) => new Option(label, value)));
}
options(el('filter'));

function clearDetail() {
  detailVersion++;
  selected = null;
  el('detail').hidden = true;
  el('empty').hidden = false;
  for (const id of ['facts','details','history','title']) el(id).replaceChildren();
  el('note').value = '';
}

function clearSession() {
  token = null;
  listVersion++;
  clearTimeout(expires);
  clearDetail();
  cursor = null;
  el('rows').replaceChildren();
  el('password').value = '';
  el('workspace').hidden = el('logout').hidden = true;
  el('login').hidden = false;
}

async function rpc(name, body) {
  const active = token;
  const res = await fetch(config.url + '/rest/v1/rpc/' + name, {
    method: 'POST', cache: 'no-store', credentials: 'omit',
    headers: { apikey: config.key, Authorization: 'Bearer ' + active, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!active || active !== token) throw new Error('Session ended.');
  if (res.status === 401 || res.status === 403) {
    clearSession();
    throw new Error('A current staff session is required.');
  }
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(error.message || 'Request failed. Try again.');
  }
  const raw = await res.text();
  return raw ? JSON.parse(raw) : null;
}

async function showDetail(id) {
  clearDetail();
  const version = detailVersion;
  const report = await rpc('ops_detail_v1', { p_id: id });
  if (version !== detailVersion) return;
  if (!report) throw new Error('Report unavailable.');
  selected = report;
  el('title').textContent = 'Report #' + id;
  for (const [key, value] of [
    ['Status', states[report.state]], ['Category', report.category], ['Received', date(report.created_at)],
    ['Reporter', [report.reporter_name, report.reporter].filter(Boolean).join(' · ') || 'Deleted account'],
    ['Target', [report.kind, report.target_label, report.target].filter(Boolean).join(' · ')],
  ]) el('facts').append(text('dt', key), text('dd', value));
  el('details').textContent = report.details || 'No additional details.';
  el('history').replaceChildren(...report.history.map(item => text('li',
    [states[item.state], date(item.created_at), item.actor || 'Deleted account', item.note].join(' · '))));
  if (!report.history.length) el('history').append(text('li', 'No decisions yet.'));
  options(el('state'), report.state);
  el('empty').hidden = true;
  el('detail').hidden = false;
  for (const row of el('rows').children) row.setAttribute('aria-current', String(row.dataset.id === String(id)));
}

async function loadQueue(append = false) {
  const version = ++listVersion;
  const before = append ? cursor : null;
  if (!append) {
    clearDetail();
    cursor = null;
    el('rows').replaceChildren();
  }
  el('more').hidden = true;
  const rows = await rpc('ops_queue_v1', { p_state: el('filter').value, p_before: before });
  if (version !== listVersion) return;
  for (const item of rows) {
    const row = text('button', item.category);
    row.dataset.id = item.id;
    row.className = 'ticket';
    row.append(text('span', '#' + item.id + ' · ' + item.kind + ' · ' + date(item.created_at)));
    row.onclick = () => run(() => showDetail(item.id));
    el('rows').append(row);
  }
  if (!append && !rows.length) el('rows').append(text('p', 'No reports with this status.'));
  if (rows.length) cursor = rows[rows.length - 1].id;
  el('more').hidden = rows.length < 30;
}

async function run(action) {
  message('');
  try { await action(); } catch (error) { message(error.message || 'Could not connect. Try again.'); }
}

el('login').onsubmit = event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  run(async () => {
    const configResponse = await fetch('/api/ops-config', { cache: 'no-store' });
    if (!configResponse.ok) throw new Error('Staff access is not configured.');
    config = await configResponse.json();
    const res = await fetch(config.url + '/auth/v1/token?grant_type=password', {
      method: 'POST', credentials: 'omit', cache: 'no-store',
      headers: { apikey: config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: el('email').value.trim(), password: el('password').value }),
    });
    el('password').value = '';
    if (!res.ok) throw new Error('Could not sign in. Check your credentials.');
    const session = await res.json();
    token = session.access_token;
    expires = setTimeout(() => { clearSession(); message('Session expired. Sign in again.'); }, session.expires_in * 1000);
    try { await loadQueue(); } catch (error) { clearSession(); throw error; }
    el('login').hidden = true;
    el('logout').hidden = el('workspace').hidden = false;
  }).finally(() => { button.disabled = false; });
};
el('filter').onchange = el('refresh').onclick = () => run(() => loadQueue());
el('more').onclick = () => run(() => loadQueue(true));
el('logout').onclick = () => {
  const active = token;
  clearSession();
  message('');
  fetch(config.url + '/auth/v1/logout?scope=local', {
    method: 'POST', credentials: 'omit', headers: { apikey: config.key, Authorization: 'Bearer ' + active },
  }).catch(() => {});
};
el('decision').onsubmit = event => {
  event.preventDefault();
  if (!selected || !el('note').value.trim()) return;
  const report = selected;
  const button = event.currentTarget.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  run(async () => {
    await rpc('ops_decide_v1', { p_id: report.id, p_revision: report.revision, p_state: el('state').value, p_note: el('note').value.trim() });
    if (selected !== report) return;
    await loadQueue();
    message('Decision saved for report #' + report.id + '.');
  }).finally(() => { button.disabled = false; });
};

