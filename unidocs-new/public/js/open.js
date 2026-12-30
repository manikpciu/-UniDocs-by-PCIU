import { $, brand, errBox, go, html, onSubmit, page, post, sheet, show, state, toast } from './ui.js';

const HOME = { teacher: '/teacher', student: '/student', admin: '/admin' };
const gate = (title, heading, body) => show(html`<div class="gate"><aside>${brand}<h1>${heading}</h1>${sheet}</aside><main><div><h2>${title}</h2>${body}</div></main></div>`, title);
const field = (id, label, type, auto, extra = '') => html`<div class="f"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" autocomplete="${auto}" required ${extra}></div>`;
function next() {
  const to = new URLSearchParams(location.search).get('next') || '';
  return /^\/(a|teacher|student|admin|account)(\/|$)/.test(to) ? to : HOME[state.user.role];
}
const query = () => location.search;

export function login() {
  gate('Log in', 'Welcome back to your classroom', html`<form>${field('email', 'Email', 'email', 'username')}${field('password', 'Password', 'password', 'current-password')}${errBox}<button class="btn">Log in</button><a href="/forgot">Forgot your password?</a></form>
<div class="panel stack"><h3>New student?</h3><p>Create an account with the join code from your teacher.</p><div><a class="btn line" href="/join${query()}">Create account</a></div></div>`);
  onSubmit($('form'), async (f) => { state.user = (await post('/login', Object.fromEntries(f))).user; go(next(), true); });
}
export function register() {
  if (state.user) return go(HOME[state.user.role], true);
  gate('Create a student account', 'Join your section', html`<form>${field('joinCode', 'Join code from your teacher', 'text', 'off', html`maxlength="12" style="text-transform:uppercase"`)}${field('name', 'Full name', 'text', 'name', html`maxlength="120"`)}${field('universityId', 'Student ID', 'text', 'off', html`maxlength="50"`)}${field('email', state.studentDomain ? `University email (@${state.studentDomain})` : 'University email', 'email', 'username')}${field('password', 'Password, at least 8 characters', 'password', 'new-password', html`minlength="8"`)}${errBox}<button class="btn">Create account</button><a href="/login${query()}">I already have an account</a></form>`);
  onSubmit($('form'), async (f) => { state.user = (await post('/register', Object.fromEntries(f))).user; go(next(), true); });
}
export function forgot() {
  gate('Forgot your password?', 'We will help you back in', html`<form>${field('email', 'Email', 'email', 'username')}${errBox}<button class="btn">Send me a link</button><a href="/login">Back to log in</a></form>`);
  onSubmit($('form'), async (f) => {
    await post('/forgot', Object.fromEntries(f));
    $('form').outerHTML = String(html`<p class="panel ice">If there is an account for ${f.get('email')}, a link is on its way. It works for 2 hours.</p><a href="/login">Back to log in</a>`);
  });
}
export function password() {
  const token = location.hash.slice(1);
  gate('Set your password', 'Almost there', html`<form>${field('password', 'New password, at least 8 characters', 'password', 'new-password', html`minlength="8"`)}${errBox}<button class="btn">Save and log in</button></form>`);
  onSubmit($('form'), async (f) => { state.user = (await post('/password', { token, password: f.get('password') })).user; go(HOME[state.user.role], true); });
}
export function account() {
  const u = state.user;
  page({ title: 'Your account', sub: [u.email, u.universityId].filter(Boolean).join(', '), body: html`<form style="max-width:460px"><h2>Change password</h2>${field('current', 'Current password', 'password', 'current-password')}${field('password', 'New password, at least 8 characters', 'password', 'new-password', html`minlength="8"`)}${errBox}<div><button class="btn">Save new password</button></div></form>` });
  onSubmit($('main form'), async (f) => { await post('/change-password', Object.fromEntries(f)); $('main form').reset(); toast('Password changed.'); });
}
