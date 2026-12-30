import { $, $$, act, api, confirmBox, copy, errBox, fullDate, go, html, lateBy, localValue, num, onSubmit, page, plural, post, STATUS, tag, timeLeft, toast, tone } from './ui.js';

const progress = (a) => html`<div style="width:100%"><p><span class="big">${a.submitted} of ${a.students}</span> submitted</p><div class="meter"><i style="width:${a.students ? Math.min(100, 100 * a.submitted / a.students) : 0}%"></i></div></div>`;
const actions = (a) => (a.status === 'draft' ? html`<a class="btn push" href="/teacher/edit/${a.id}">Finish draft</a>` : html`<div class="row push"><a class="btn" href="/teacher/review/${a.id}">${a.toReview ? `Review ${a.toReview}` : 'Open'}</a><button class="btn line small" type="button" data-copy="${location.origin}/a/${a.linkCode}">Copy link</button></div>`);
const assignmentCard = (a) => html`<article class="card ${tone(a.section)}"><header><h3><a href="/teacher/section/${a.sectionId}">${a.section}</a></h3><p>${a.course}</p></header><div class="in"><div><strong style="font-size:19px">${a.title}</strong><p>${a.status === 'draft' ? 'Draft, not sent yet' : `Due ${fullDate(a.dueAt)}`}</p></div>${a.status === 'draft' ? '' : progress(a)}${actions(a)}</div></article>`;
const wireCopy = () => $$('[data-copy]').forEach((b) => { b.onclick = () => copy(b.dataset.copy); });

export async function home({ stale }) {
  const [{ sections, assignments, latest }, { courses }] = await Promise.all([api('/teacher/home'), api('/teacher/courses')]);
  if (stale()) return;
  const waiting = assignments.reduce((n, a) => n + a.toReview, 0);
  const now = new Date();
  const running = assignments.filter((a) => a.status === 'draft' || new Date(a.dueAt) > now || a.toReview).reverse();
  const next = assignments.filter((a) => a.status === 'published' && new Date(a.dueAt) > now).at(-1);
  const year = new Date().getFullYear();
  page({
    title: 'Your sections', sub: next ? `The next deadline is ${next.section}, ${fullDate(next.dueAt)}.` : '',
    action: sections.length ? html`<a class="btn" href="/teacher/new">New assignment</a>` : '',
    body: html`<div class="stats"><div class="${waiting ? 'hot' : ''}"><b>${waiting}</b>to review</div><div><b>${assignments.filter((a) => a.status === 'published' && new Date(a.dueAt) > now).length}</b>open assignments</div><div><b>${assignments.reduce((n, a) => n + a.marked, 0)}</b>marked</div><div><b>${sections.length}</b>${sections.length === 1 ? 'section' : 'sections'}</div></div>
${running.length ? html`<h2>Assignments now</h2><div class="cards">${running.map(assignmentCard)}</div>` : ''}
${latest.length ? html`<h2>Latest submissions</h2><table class="cardtable"><thead><tr><th scope="col">Student</th><th scope="col">Section</th><th scope="col">Assignment</th><th scope="col">Submitted</th><th scope="col">Status</th></tr></thead><tbody>${latest.map((s) => html`<tr><th scope="row"><a href="/teacher/review/${s.assignmentId}/${s.id}">${s.student}</a></th><td>${s.section}</td><td>${s.title}</td><td>${fullDate(s.submittedAt)}</td><td>${tag(s.status)}</td></tr>`)}</tbody></table>` : ''}
<h2>All sections</h2><div class="two"><div>${sections.length ? html`<div class="cards">${sections.map((s) => html`<article class="card ${tone(s.courseCode)}"><header><h3><a href="/teacher/section/${s.id}">${s.courseCode}-${s.name}</a></h3><p>${s.course}</p></header><div class="in"><p>${s.term}, ${plural(s.students, 'student')}</p><p>Join code<br><span class="code">${s.joinCode}</span></p><a class="btn push" href="/teacher/section/${s.id}">Open section</a></div></article>`)}</div>` : html`<p class="empty">Open your first section. You get a join code to give to your students.</p>`}</div>
<form class="panel"><h3>Open a section</h3>${courses.length ? html`<div class="f"><label for="courseId">Course</label><select id="courseId" name="courseId" required><option value="">Choose a course</option>${courses.map((c) => html`<option value="${c.id}">${c.code}, ${c.title}</option>`)}</select></div><div class="row"><div class="f" style="flex:1 1 90px"><label for="name">Section</label><input id="name" name="name" required maxlength="20" placeholder="A"></div><div class="f" style="flex:2 1 150px"><label for="term">Semester</label><input id="term" name="term" required maxlength="40" placeholder="Spring ${year}"></div></div>${errBox}<div><button class="btn">Open section</button></div>` : html`<p>The department has not added any courses yet. Ask the admin to add yours.</p>`}</form></div>`
  });
  wireCopy();
  if (courses.length) onSubmit($('main form'), async (f) => { const { id } = await post('/teacher/sections', Object.fromEntries(f)); go(`/teacher/section/${id}`); });
}

export async function assignments({ stale }) {
  const { assignments: list } = await api('/teacher/home');
  if (stale()) return;
  page({ title: 'Assignments', sub: plural(list.length, 'assignment'), action: html`<a class="btn" href="/teacher/new">New assignment</a>`, body: list.length ? html`<div class="cards">${list.map(assignmentCard)}</div>` : html`<p class="empty">No assignments yet.</p>` });
  wireCopy();
}

export async function section(id, { stale }) {
  const { section: s, students, assignments: list } = await api(`/teacher/sections/${id}`);
  if (stale()) return;
  page({
    title: s.name, sub: `${s.course}, ${s.term}`, at: '/teacher', action: html`<a class="btn" href="/teacher/new?section=${s.id}">New assignment</a>`,
    body: html`<div class="panel lilac row mid" style="justify-content:space-between"><div><p>Join code for your students</p><p class="code">${s.joinCode}</p></div><button class="btn" type="button" data-copy="${s.joinCode}">Copy code</button></div>
${list.length ? html`<h2>Assignments</h2><div class="cards">${list.map(assignmentCard)}</div>` : ''}
<h2>${plural(students.length, 'student')}</h2>${students.length ? html`<table class="cardtable"><thead><tr><th scope="col">Name</th><th scope="col">ID</th><th scope="col">Email</th><th scope="col">Action</th></tr></thead><tbody>${students.map((u) => html`<tr><th scope="row">${u.name}</th><td>${u.universityId}</td><td style="overflow-wrap:anywhere">${u.email}</td><td><button class="link" data-remove="${u.id}" data-name="${u.name}">Remove</button></td></tr>`)}</tbody></table>` : html`<p class="empty">Nobody has joined yet. Share the join code with your students.</p>`}`
  });
  wireCopy();
  for (const b of $$('[data-remove]')) b.onclick = () => act(b, async () => {
    if (!(await confirmBox(`Remove ${b.dataset.name} from ${s.name}?`, 'Remove'))) return;
    await api(`/teacher/sections/${id}/students/${b.dataset.remove}`, { method: 'DELETE' });
    toast('Removed.'); go(location.pathname, true);
  });
}

export async function edit(...args) {
  const { stale } = args.pop();
  const id = args[0];
  const [{ sections }, old] = await Promise.all([api('/teacher/home'), id ? api(`/teacher/assignments/${id}`) : null]);
  if (stale()) return;
  if (!sections.length) return page({ title: 'New assignment', body: html`<div class="empty stack"><p>Open a section first.</p><div><a class="btn" href="/teacher">Go to sections</a></div></div>` });
  const a = old?.assignment;
  const live = a?.status === 'published';
  const locked = old?.students.some((s) => s.status === 'marked');
  const chosen = a?.sectionId || Number(new URLSearchParams(location.search).get('section'));
  const due = a ? localValue(a.dueAt) : `${localValue(Date.now() + 7 * 864e5).slice(0, 10)}T23:59`;
  const crit = (c) => html`<div class="crit"><label class="f">Criterion<input class="cn" required maxlength="80" value="${c.name}" ${locked ? html`disabled` : ''}></label><label class="f">Marks<input class="cm" type="number" min="0.5" max="100" step="0.5" required value="${c.max_marks}" ${locked ? html`disabled` : ''}></label>${locked ? '' : html`<button class="btn line red small" type="button" data-drop aria-label="Remove this criterion">✕</button>`}</div>`;
  const first = old?.criteria || [{ name: 'Content', max_marks: 10 }, { name: 'Presentation', max_marks: 5 }, { name: 'References', max_marks: 5 }];
  page({
    title: a ? 'Edit assignment' : 'New assignment', sub: live ? 'If you move the deadline, the section gets an email.' : 'Publishing creates the link and emails everyone in the section.', at: a ? '/teacher/assignments' : '/teacher/new',
    body: html`<form class="two" style="flex-direction:row"><div class="stack" style="gap:18px"><div class="f"><label for="title">Title</label><input id="title" name="title" required maxlength="200" value="${a?.title}"></div><div class="f"><label for="instructions">Instructions</label><textarea id="instructions" name="instructions" required maxlength="10000" rows="8">${a?.instructions}</textarea></div>
<div class="row"><div class="f"><label for="sectionId">Section</label><select id="sectionId" name="sectionId" required ${a ? html`disabled` : ''}>${sections.map((s) => html`<option value="${s.id}" ${s.id === chosen ? html`selected` : ''}>${s.courseCode}-${s.name}, ${s.term} (${plural(s.students, 'student')})</option>`)}</select></div><div class="f"><label for="due">Deadline (Bangladesh time)</label><input id="due" name="due" type="datetime-local" required value="${due}"></div></div>
<label class="check"><input type="checkbox" name="allowLate" ${!a || a.allowLate ? html`checked` : ''}>Accept late work and label it as late</label></div>
<aside class="stack"><section class="panel stack"><h3>Marks: <span id="sum"></span> in total</h3><div id="crits" class="stack">${first.map(crit)}</div>${locked ? html`<p>Marking has started, so the criteria are fixed.</p>` : html`<div><button class="btn line small" type="button" id="more">Add a criterion</button></div>`}</section>${errBox}
${live ? html`<button class="btn" value="save">Save changes</button>` : html`<button class="btn" value="publish">Publish and send link</button><button class="btn line" value="save">Save as draft</button>`}${a && !live ? html`<button class="btn line red" type="button" id="del">Delete draft</button>` : ''}</aside></form>`
  });
  const box = $('#crits');
  const sum = () => { $('#sum').textContent = num($$('.cm').reduce((n, i) => n + (Number(i.value) || 0), 0)); };
  sum(); box.oninput = sum;
  box.onclick = (e) => { if (e.target.closest('[data-drop]') && $$('.crit').length > 1) { e.target.closest('.crit').remove(); sum(); } };
  if ($('#more')) $('#more').onclick = () => { if ($$('.crit').length < 10) { box.insertAdjacentHTML('beforeend', String(crit({ name: '', max_marks: 5 }))); sum(); $$('.cn').at(-1).focus(); } };
  if ($('#del')) $('#del').onclick = (e) => act(e.target, async () => { if (await confirmBox('Delete this draft?', 'Delete')) { await api(`/teacher/assignments/${id}`, { method: 'DELETE' }); go('/teacher'); } });
  onSubmit($('main form'), async (f, button) => {
    const body = { ...Object.fromEntries(f), allowLate: f.has('allowLate'), criteria: locked ? undefined : $$('.crit').map((c) => ({ name: $('.cn', c).value, max: $('.cm', c).value })) };
    const publish = button?.value === 'publish';
    if (a) {
      await api(`/teacher/assignments/${id}`, { method: 'PUT', body });
      if (publish) await post(`/teacher/assignments/${id}/publish`);
      toast(publish ? 'Published. The section has been emailed.' : 'Saved.');
      return go(publish || live ? `/teacher/review/${id}` : '/teacher');
    }
    const made = await post('/teacher/assignments', { ...body, publish: false });
    if (!publish) { toast('Draft saved.'); return go('/teacher'); }
    // Saved first, so a refused deadline never loses the text.
    try { await post(`/teacher/assignments/${made.id}/publish`); } catch (err) { toast(err.message); return go(`/teacher/edit/${made.id}`); }
    toast('Published. Share the link with your section.');
    go(`/teacher/review/${made.id}`);
  });
}

export async function review(...args) {
  const { stale } = args.pop();
  const [id, wanted] = args;
  const data = await api(`/teacher/assignments/${id}`);
  if (stale()) return;
  const { assignment: a, criteria, students, link } = data;
  if (a.status === 'draft') return go(`/teacher/edit/${id}`, true);
  const order = { submitted: 0, accepted: 1, marked: 2, returned: 3 };
  const came = students.filter((s) => s.id).sort((x, y) => order[x.status] - order[y.status] || new Date(x.submittedAt) - new Date(y.submittedAt));
  const current = came.find((s) => String(s.id) === wanted) || came[0];
  const s = current && (await api(`/teacher/submissions/${current.id}`)).submission;
  if (stale()) return;
  const waiting = came.filter((x) => ['submitted', 'accepted'].includes(x.status)).length;
  const got = Object.fromEntries((s?.marks || []).map((m) => [m.criterionId, m.marks]));
  const f = s?.files[0];
  const view = f && (f.mime === 'application/pdf' ? html`<iframe src="/files/${f.id}?view=1" title="${f.name}"></iframe>` : f.mime.startsWith('image/') ? html`<img src="/files/${f.id}?view=1" alt="Work submitted by ${s.student}">` : html`<p class="empty">Word files open on your computer. Download the file, read it, then mark it here.</p>`);
  const outOf = criteria.reduce((n, c) => n + c.max_marks, 0);
  const giveBack = html`<form id="back" class="stack"><div class="f"><label for="reason">Return it with a reason</label><textarea id="reason" name="reason" required maxlength="2000" rows="3"></textarea></div>${errBox}<button class="btn line red">Return to student</button></form>`;
  const side = s && html`<section class="stack"><div><h2>${s.student}</h2><p>${s.universityId}</p></div><div class="row mid" style="gap:8px">${tag(s.status)}${current.lateMinutes ? tag('late', lateBy(current.lateMinutes)) : ''}</div>
${f.note ? html`<p class="panel"><strong>Note from the student</strong><br>${f.note}</p>` : ''}
${s.status === 'submitted' ? html`<button class="btn" type="button" id="accept">Accept</button>${giveBack}` : ''}
${s.status === 'returned' ? html`<p class="panel rose pre"><strong>You returned this work</strong>\n${s.returnReason}</p>` : ''}
${['accepted', 'marked'].includes(s.status) ? html`<form id="mark">${criteria.map((c) => html`<div class="f"><label for="c${c.id}">${c.name}, out of ${num(c.max_marks)}</label><input id="c${c.id}" data-c="${c.id}" type="number" inputmode="decimal" min="0" max="${c.max_marks}" step="0.25" required value="${got[c.id]}"></div>`)}<div class="f"><label for="comment">Comment</label><textarea id="comment" name="comment" maxlength="5000" rows="4">${s.comment}</textarea></div><p class="sum">Total <strong><span id="sum"></span> / ${num(outOf)}</strong></p>${errBox}<button class="btn">${s.status === 'marked' ? 'Send changed marks' : 'Send marks'}</button></form>` : ''}${s.status === 'accepted' ? html`<details><summary style="min-height:44px;cursor:pointer">Return it instead</summary>${giveBack}</details>` : ''}</section>`;
  page({
    title: a.title, sub: `${a.section}, ${waiting ? `${plural(waiting, 'submission')} to review` : 'nothing waiting'}. ${timeLeft(a.dueAt)}.`, at: '/teacher/assignments',
    action: html`<div class="row"><a class="btn" href="/teacher/marks/${id}">Mark sheet</a><button class="btn line" type="button" data-copy="${link}">Copy link</button><a class="btn line" href="/teacher/edit/${id}">Edit</a></div>`,
    body: s ? html`<div class="review"><nav class="list" aria-label="Submissions">${came.map((x) => html`<a href="/teacher/review/${id}/${x.id}" ${x === current ? html`aria-current="page"` : ''}><strong>${x.name}</strong><br><span>${STATUS[x.status]}${x.lateMinutes ? ', late' : ''}</span></a>`)}</nav>
<section class="doc" aria-label="Submitted file"><div class="row mid" style="justify-content:space-between"><strong style="overflow-wrap:anywhere">${f.name}</strong><a class="btn small" href="/files/${f.id}" download>Download</a></div>${view}${s.files.length > 1 ? html`<p>Earlier files: ${s.files.slice(1).map((o, i) => html`${i ? ', ' : ''}<a href="/files/${o.id}" download>version ${o.version}</a>`)}</p>` : ''}</section>${side}</div>`
      : html`<div class="empty stack"><p>Nobody has submitted yet. Students open this link to submit:</p><p style="overflow-wrap:anywhere"><strong>${link}</strong></p><div><button class="btn" type="button" data-copy="${link}">Copy link</button></div></div>`
  });
  wireCopy();
  if (!s) return;
  const here = `/teacher/review/${id}/${s.id}`;
  const send = (what, body = {}) => post(`/teacher/submissions/${s.id}/${what}`, { version: s.version, ...body });
  const following = () => { const n = came.find((x) => x !== current && ['submitted', 'accepted'].includes(x.status)); return n ? `/teacher/review/${id}/${n.id}` : here; };
  if ($('#accept')) $('#accept').onclick = (e) => act(e.target, async () => { await send('accept'); toast('Accepted. The student has been told.'); go(here, true); });
  if ($('#back')) onSubmit($('#back'), async (d) => { await send('return', { reason: d.get('reason') }); toast('Returned to the student.'); go(following()); });
  if ($('#mark')) {
    const sum = () => { $('#sum').textContent = num($$('[data-c]').reduce((n, i) => n + (Number(i.value) || 0), 0)); };
    sum(); $('#mark').oninput = sum;
    onSubmit($('#mark'), async (d) => {
      await send('marks', { comment: d.get('comment'), marks: Object.fromEntries($$('[data-c]').map((i) => [i.dataset.c, i.value])) });
      toast(`Marks sent to ${s.student}.`); go(s.status === 'marked' ? here : following());
    });
  }
}

export async function marks(id, { stale }) {
  const { assignment: a, criteria, students } = await api(`/teacher/assignments/${id}`);
  if (stale()) return;
  const done = students.filter((s) => s.total != null);
  const mean = (get) => (done.length ? (done.reduce((n, s) => n + get(s), 0) / done.length).toFixed(1) : '');
  const outOf = criteria.reduce((n, c) => n + c.max_marks, 0);
  page({
    title: `Mark sheet: ${a.section}`, sub: `${a.title}, ${done.length} of ${students.length} marked`, at: '/teacher/assignments', action: html`<div class="row"><a class="btn" href="/api/teacher/assignments/${id}/marks.xlsx" download>Download Excel</a><a class="btn line" href="/teacher/review/${id}">Review</a></div>`,
    body: students.length ? html`<div class="scroll"><table style="min-width:${560 + criteria.length * 110}px"><thead><tr><th scope="col">Student</th><th scope="col">ID</th>${criteria.map((c) => html`<th scope="col" class="n">${c.name} (${num(c.max_marks)})</th>`)}<th scope="col" class="n">Total (${num(outOf)})</th><th scope="col">Status</th></tr></thead><tbody>${students.map((s) => html`<tr><th scope="row">${s.id ? html`<a href="/teacher/review/${id}/${s.id}">${s.name}</a>` : s.name}</th><td>${s.universityId}</td>${criteria.map((c) => html`<td class="n">${s.marks[c.id] == null ? '' : num(s.marks[c.id])}</td>`)}<td class="n"><strong>${s.total == null ? '' : num(s.total)}</strong></td><td>${tag(s.status)} ${s.lateMinutes ? tag('late', 'Late') : ''}</td></tr>`)}</tbody>${done.length ? html`<tfoot><tr><td>Average</td><td></td>${criteria.map((c) => html`<td class="n">${mean((s) => s.marks[c.id])}</td>`)}<td class="n">${mean((s) => s.total)}</td><td></td></tr></tfoot>` : ''}</table></div>` : html`<p class="empty">Nobody has joined this section yet.</p>`
  });
}
