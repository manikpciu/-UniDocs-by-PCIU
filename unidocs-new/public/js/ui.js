// Small helpers. html`` escapes every value unless it is itself html`` output.
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (v) => (v == null || v === false || v === true ? '' : Array.isArray(v) ? v.map(put).join('') : v instanceof Safe ? v.s : escape(v));
export const html = (parts, ...values) => new Safe(parts.reduce((out, p, i) => out + put(values[i - 1]) + p));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const state = { user: null, studentDomain: '', maxFileMb: 20 };

export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
export async function api(path, { method = 'GET', body, form } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers: { 'X-UniDocs': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: form || (body && JSON.stringify(body)) });
  } catch { throw new ApiError(0, 'No connection to UniDocs. Check your internet and try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || 'Something went wrong. Try again.');
  return data;
}
export const post = (path, body = {}) => api(path, { method: 'POST', body });

let timer;
export function toast(message) {
  const t = $('#toast');
  t.textContent = message; t.className = 'on';
  clearTimeout(timer); timer = setTimeout(() => { t.className = ''; }, 5000);
}
export async function copy(value) {
  try { await navigator.clipboard.writeText(value); toast('Copied.'); } catch { window.prompt('Copy this:', value); }
}

const zone = { timeZone: 'Asia/Dhaka' };
export const fullDate = (d) => new Intl.DateTimeFormat('en-GB', { ...zone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(d));
export const shortDate = (d) => new Intl.DateTimeFormat('en-GB', { ...zone, day: 'numeric', month: 'long' }).format(new Date(d));
const day = (d) => Math.floor((+new Date(d) + 6 * 36e5) / 864e5);
export function timeLeft(due) {
  const ms = new Date(due) - Date.now();
  if (ms <= 0) return 'Deadline passed';
  const days = day(due) - day(Date.now());
  if (days > 1) return `${days} days left`;
  if (days === 1) return 'Due tomorrow';
  const h = Math.floor(ms / 36e5);
  return h > 0 ? `${h} ${h === 1 ? 'hour' : 'hours'} left` : `${Math.max(1, Math.floor(ms / 6e4))} minutes left`;
}
export const lateBy = (min) => (min >= 1440 ? plural(Math.floor(min / 1440), 'day') : min >= 60 ? plural(Math.floor(min / 60), 'hour') : plural(Math.max(1, min), 'minute')) + ' late';
/** A date as a datetime-local value in Bangladesh time. */
export const localValue = (d) => new Date(+new Date(d) + 6 * 36e5).toISOString().slice(0, 16);
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const num = (n) => String(Math.round(Number(n) * 100) / 100);
export const STATUS = { missing: 'Not submitted', submitted: 'Submitted', accepted: 'Accepted', returned: 'Returned', marked: 'Marked' };
export const tag = (status, label) => html`<span class="tag ${status}">${label || STATUS[status]}</span>`;
/** The same course always gets the same colour. */
export const tone = (name) => `k${[...String(name).split('-')[0]].reduce((n, c) => n + c.charCodeAt(0), 0) % 4}`;

export const brand = html`<a class="brand" href="/"><span><img src="/img/logo.png" alt=""></span><span><strong>UniDocs</strong>Port City International University</span></a>`;
export const book = html`<svg class="book" viewBox="0 0 1280 72" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H1280V10C980 10 740 16 640 44C540 16 300 10 0 10Z" fill="#1b2566"/><path d="M0 14C300 14 540 20 640 48C740 20 980 14 1280 14" fill="none" stroke="#c98b5a" stroke-width="8"/><path d="M0 28C300 28 540 34 640 62C740 34 980 28 1280 28" fill="none" stroke="#c81e26" stroke-width="8"/></svg>`;

const ICONS = {
  sections: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z', add: 'M6 3h9l4 4v14H6zM12.5 10v7M9 13.5h7', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  work: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14', star: 'M5 4h14v11l-4 5H5zM9 10l2 2 4-4', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 2.500-6 6-6s6 2 6 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3 2.700 3 5.500',
  tick: 'M4 12.500l5 5L20 6.500', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.500 2h-15zM10 21.500h4', again: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5', sum: 'M5 4h14M5 9h9M5 14h14M5 19h9', sheet: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2', lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3'
};
export const icon = (name) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
/** Marks circled in red, the way a teacher writes them on paper. */
export const pen = (got, outOf) => html`<span class="pen"><svg viewBox="0 0 230 150" preserveAspectRatio="none" aria-hidden="true"><path d="M150 16C92 4 22 26 13 72c-9 44 48 68 108 66 58-2 102-30 98-70C215 28 150 8 84 20"/></svg><span>${got}<small>/${outOf}</small></span></span>`;
export const sheet = html`<div class="sheet" aria-hidden="true"><div class="paper"><h2>Linked list</h2><p>CSE 201-A</p><p>1. A node keeps a value and</p><p>a pointer to the next node.</p><p>2. Insert at the head: O(1)</p><p>3. Search from the head: O(n)</p><p>4. Delete: find, then relink</p>${pen(18, 20)}</div><div class="slip"><div>${icon('tick')}Submitted</div><div>${icon('tick')}Accepted by teacher</div><div>${icon('tick')}Marks sent by email</div></div></div>`;

const MENU = {
  teacher: [['/teacher', 'Sections', 'sections'], ['/teacher/new', 'New assignment', 'add'], ['/teacher/assignments', 'Assignments', 'list']],
  student: [['/student', 'My work', 'work'], ['/student/results', 'Results', 'star']],
  admin: [['/admin', 'People', 'people'], ['/admin/courses', 'Courses', 'work']]
};
export function show(content, title) {
  document.title = title ? `${title} | UniDocs` : 'UniDocs';
  $('#app').innerHTML = put(content);
}
export function page({ title, sub, action, body, at }) {
  const u = state.user;
  const initials = u.name.split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();
  show(html`<div class="shell"><header class="side">${brand}
    <nav class="menu" aria-label="Main">${MENU[u.role].map(([href, label, i]) => html`<a href="${href}" ${href === (at || location.pathname) ? html`aria-current="page"` : ''}>${icon(i)}${label}</a>`)}</nav>
    <div class="who"><a href="/account" aria-label="Your account">${initials}</a><div><strong>${u.name}</strong><br><button class="link" id="logout" type="button">Log out</button></div></div></header>
    <div><div class="title"><div><h1>${title}</h1>${sub ? html`<p>${sub}</p>` : ''}</div>${action || ''}</div><main>${body}</main></div></div>`, title);
}
/** Runs fn at submit, shows its error inside the form, and stops a second click. */
export function onSubmit(form, fn) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const box = $('.err', form);
    const buttons = $$('button', form);
    box.textContent = '';
    buttons.forEach((b) => { b.disabled = true; });
    try { await fn(new FormData(form), e.submitter); } catch (err) { box.textContent = err.message; box.scrollIntoView({ block: 'nearest' }); }
    buttons.forEach((b) => { b.disabled = false; });
  });
}
export const errBox = html`<p class="err" role="alert"></p>`;
export async function act(button, fn) {
  button.disabled = true;
  try { await fn(); } catch (err) { toast(err.message); }
  button.disabled = false;
}
export function confirmBox(question, yes) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.innerHTML = put(html`<form method="dialog"><h2>${question}</h2><div class="row"><button class="btn red" value="yes">${yes}</button><button class="btn line" value="no" autofocus>Cancel</button></div></form>`);
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes'); d.remove(); });
    document.body.append(d); d.showModal();
  });
}
export const go = (path, replace) => { history[replace ? 'replaceState' : 'pushState']({}, '', path); return window.dispatchEvent(new Event('route')); };
