import { $, $$, act, api, confirmBox, copy, errBox, html, onSubmit, page, plural, post, state, tag, toast, tone } from './ui.js';

function linkBox(where, title, { link, emailReady }) {
  where.innerHTML = String(html`<div class="panel ice stack"><h3>${title}</h3><p>${emailReady ? 'An email with this link is on its way. You can also send the link yourself.' : 'Email is not set up yet, so send this link yourself.'} It works for 3 days.</p><p style="overflow-wrap:anywhere">${link}</p><div><button class="btn small" type="button">Copy link</button></div></div>`);
  $('button', where).onclick = () => copy(link);
  where.scrollIntoView({ block: 'nearest' });
}
export async function people({ stale }) {
  page({ title: 'People', sub: 'Only the department can add a teacher.', body: html`<div class="two"><section class="stack"><form id="find" class="row" style="flex-direction:row" role="search"><div class="f"><label for="q">Search by name, email or ID</label><input id="q" name="q" type="search"></div><div class="f" style="flex:0 1 180px"><label for="role">Role</label><select id="role" name="role"><option value="">Everyone</option><option value="teacher">Teachers</option><option value="student">Students</option><option value="admin">Admins</option></select></div></form><div id="link"></div><div id="rows"></div></section>
<form id="add" class="panel"><h3>Add a teacher</h3><div class="f"><label for="name">Full name</label><input id="name" name="name" required maxlength="120"></div><div class="f"><label for="email">Email</label><input id="email" name="email" type="email" required></div>${errBox}<div><button class="btn">Add teacher</button></div></form></div>` });
  let turn = 0;
  async function load() {
    const mine = ++turn;
    const f = new FormData($('#find'));
    const { people: list, count } = await api(`/admin/people?${new URLSearchParams(f)}`);
    if (stale() || mine !== turn) return;
    $('#rows').innerHTML = String(list.length ? html`<table class="cardtable"><thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Sections</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>${list.map((p) => html`<tr><th scope="row">${p.name}<br><span class="soft" style="font-weight:400">${[p.email, p.universityId].filter(Boolean).join(', ')}</span></th><td>${{ admin: 'Admin', teacher: 'Teacher', student: 'Student' }[p.role]}</td><td>${p.sections}</td><td>${p.active ? (p.invited ? tag('invited', 'Invited') : tag('active', 'Active')) : tag('blocked', 'Blocked')}</td><td>${p.active ? html`<button class="link" data-link="${p.id}" data-name="${p.name}">Password link</button><br>` : ''}${p.id !== state.user.id ? html`<button class="link" data-active="${p.active ? 0 : 1}" data-id="${p.id}" data-name="${p.name}">${p.active ? 'Block' : 'Unblock'}</button>` : ''}</td></tr>`)}</tbody></table>${count > list.length ? html`<p class="soft">Showing ${list.length} of ${count}. Search to narrow the list.</p>` : ''}` : html`<p class="empty">Nobody matches this search.</p>`);
    for (const b of $$('[data-link]')) b.onclick = () => act(b, async () => linkBox($('#link'), `Password link for ${b.dataset.name}`, await post(`/admin/people/${b.dataset.link}/link`)));
    for (const b of $$('[data-active]')) b.onclick = () => act(b, async () => {
      const on = b.dataset.active === '1';
      if (!on && !(await confirmBox(`Block ${b.dataset.name}? They will be logged out and cannot log in.`, 'Block'))) return;
      await post(`/admin/people/${b.dataset.id}/active`, { active: on });
      toast(on ? 'Unblocked.' : 'Blocked.'); await load();
    });
  }
  let wait;
  const refresh = () => load().catch((e) => toast(e.message));
  $('#q').oninput = () => { clearTimeout(wait); wait = setTimeout(refresh, 250); };
  $('#role').onchange = refresh;
  $('#find').onsubmit = (e) => { e.preventDefault(); refresh(); };
  onSubmit($('#add'), async (f) => { linkBox($('#link'), `${f.get('name')} is added`, await post('/admin/teachers', Object.fromEntries(f))); $('#add').reset(); await load(); });
  await load();
}
export async function courses({ stale }) {
  const { courses: list } = await api('/admin/courses');
  if (stale()) return;
  page({ title: 'Courses', sub: list.length ? plural(list.length, 'course') : 'Teachers choose from this list when they open a section.', body: html`<div class="two"><div>${list.length ? html`<div class="cards">${list.map((c) => html`<article class="card ${tone(c.code)}"><header><h3>${c.code}</h3><p>${c.title}</p></header></article>`)}</div>` : html`<p class="empty">No courses yet. Add the first one.</p>`}</div>
<form class="panel"><h3>Add a course</h3><div class="f"><label for="code">Course code</label><input id="code" name="code" required maxlength="20" placeholder="CSE 201"></div><div class="f"><label for="title">Title</label><input id="title" name="title" required maxlength="160"></div>${errBox}<div><button class="btn">Add course</button></div></form></div>` });
  onSubmit($('main form'), async (f) => { await post('/admin/courses', Object.fromEntries(f)); toast('Course added.'); await courses({ stale }); });
}
