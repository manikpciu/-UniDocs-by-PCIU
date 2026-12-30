import { $, api, html, page, post, show, state, brand, go, toast } from './ui.js';
import * as open from './open.js';
import { home } from './home.js';
import * as teacher from './teacher.js';
import * as student from './student.js';
import * as admin from './admin.js';

const HOME = { teacher: '/teacher', student: '/student', admin: '/admin' };
const routes = [
  [/^\/$/, null, home],
  [/^\/login$/, null, open.login], [/^\/join$/, null, open.register], [/^\/forgot$/, null, open.forgot], [/^\/password$/, null, open.password],
  [/^\/account$/, 'any', open.account],
  [/^\/a\/(\w+)$/, 'any', student.assignment],
  [/^\/student$/, 'student', student.home], [/^\/student\/results$/, 'student', student.results],
  [/^\/teacher$/, 'teacher', teacher.home], [/^\/teacher\/new$/, 'teacher', teacher.edit], [/^\/teacher\/edit\/(\d+)$/, 'teacher', teacher.edit],
  [/^\/teacher\/section\/(\d+)$/, 'teacher', teacher.section], [/^\/teacher\/assignments$/, 'teacher', teacher.assignments],
  [/^\/teacher\/review\/(\d+)(?:\/(\d+))?$/, 'teacher', teacher.review], [/^\/teacher\/marks\/(\d+)$/, 'teacher', teacher.marks],
  [/^\/admin$/, 'admin', admin.people], [/^\/admin\/courses$/, 'admin', admin.courses]
];

let visit = 0;
async function route() {
  const mine = ++visit;
  const path = location.pathname.replace(/(.)\/$/, '$1');
  const found = routes.map(([re, role, view]) => ({ m: path.match(re), role, view })).find((r) => r.m);
  try {
    if (!found) return problem('This page does not exist.');
    if (found.role && !state.user) return go(`/login?next=${encodeURIComponent(path)}`, true);
    if (found.role && found.role !== 'any' && found.role !== state.user.role) return go(HOME[state.user.role], true);
    if (path === '/login' && state.user) return go(HOME[state.user.role], true);
    // A view fetches first and draws at the end; stale() tells it that the person has moved on.
    await found.view(...found.m.slice(1), { stale: () => mine !== visit });
    if (mine === visit) window.scrollTo(0, 0);
  } catch (err) {
    if (mine !== visit) return;
    if (err.status === 401) { state.user = null; return go(`/login?next=${encodeURIComponent(path)}`, true); }
    if (!err.status && err.status !== 0) console.error(err);
    problem(err.status == null ? 'Something went wrong on this page. Reload it.' : err.message);
  }
}
function problem(message) {
  const body = html`<div class="empty stack"><p>${message}</p><div><a class="btn" href="${state.user ? HOME[state.user.role] : '/'}">Go to your start page</a></div></div>`;
  if (state.user) page({ title: 'We could not open this', body });
  else show(html`<header class="bar">${brand}</header><main>${body}</main>`, 'Problem');
}

document.addEventListener('click', async (e) => {
  if (e.target.closest('#logout')) {
    try { await post('/logout'); } catch (err) { return toast(err.message); }
    state.user = null;
    return go('/');
  }
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.target || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey || a.pathname.startsWith('/files') || a.pathname.startsWith('/api') || a.hash) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
window.addEventListener('popstate', route);
window.addEventListener('route', route);
try { Object.assign(state, await api('/me')); route(); } catch (err) { problem(err.message); }
