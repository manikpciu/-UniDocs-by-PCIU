import { $, api, errBox, fullDate, go, html, num, onSubmit, page, pen, plural, post, shortDate, state, tag, timeLeft, toast, tone } from './ui.js';

const open = (a) => !a.submission || a.submission.status === 'returned';
const possible = (a) => a.submission?.status === 'returned' || a.allowLate || new Date(a.dueAt) > new Date();
const card = (a) => html`<article class="card ${tone(a.section)}"><div class="in"><span class="tag course">${a.section}</span><h3>${a.title}</h3><p>Due ${fullDate(a.dueAt)}</p>${a.submission ? html`<p class="left">Returned by your teacher</p>` : html`<p class="left">${timeLeft(a.dueAt)}</p>`}<a class="btn push" href="/a/${a.linkCode}">${a.submission ? 'Submit again' : possible(a) ? 'Submit' : 'Open'}</a></div></article>`;

export async function home({ stale }) {
  const { sections, assignments } = await api('/student/home');
  if (stale()) return;
  const todo = assignments.filter((a) => open(a) && possible(a));
  const missed = assignments.filter((a) => open(a) && !possible(a));
  const done = assignments.filter((a) => !open(a)).reverse();
  const next = todo.find((a) => new Date(a.dueAt) > new Date());
  page({
    title: todo.length ? `${plural(todo.length, 'assignment')} to submit` : 'Nothing to submit now',
    sub: next ? `The next deadline is ${fullDate(next.dueAt)}.` : sections.length ? 'New assignments will appear here.' : 'Join a section to see its assignments.',
    body: html`${todo.length ? html`<h2>To submit</h2><div class="cards">${todo.map(card)}</div>` : ''}
${done.length ? html`<h2>Already submitted</h2><table class="cardtable"><thead><tr><th scope="col">Assignment</th><th scope="col">Section</th><th scope="col">Submitted</th><th scope="col">Status</th><th scope="col" class="n">Marks</th></tr></thead><tbody>${done.map((a) => html`<tr><th scope="row"><a href="/a/${a.linkCode}">${a.title}</a></th><td>${a.section}</td><td data-l="Submitted">${shortDate(a.submission.submittedAt)}</td><td>${tag(a.submission.status)}</td><td class="n">${a.total != null ? html`<strong>${num(a.total)} / ${num(a.outOf)}</strong>` : ''}</td></tr>`)}</tbody></table>` : ''}
${missed.length ? html`<h2>Missed</h2><div class="cards">${missed.map(card)}</div>` : ''}
<h2>Your sections</h2><div class="two"><div>${sections.length ? html`<div class="cards">${sections.map((s) => html`<article class="card ${tone(s.name)}"><header><h3>${s.name}</h3><p>${s.course}</p></header><div class="in"><p>${s.teacher}<br>${s.term}</p></div></article>`)}</div>` : html`<p class="empty">You are not in a section yet. Enter the code from your teacher.</p>`}</div>
<form class="panel"><h3>Join another section</h3><div class="f"><label for="joinCode">Join code from your teacher</label><input id="joinCode" name="joinCode" required maxlength="12" autocomplete="off" style="text-transform:uppercase"></div>${errBox}<div><button class="btn">Join</button></div></form></div>`
  });
  onSubmit($('main form'), async (f) => { const { section } = await post('/student/join', Object.fromEntries(f)); toast(`You are now in ${section}.`); go('/student', true); });
}

export async function results({ stale }) {
  const { assignments } = await api('/student/home');
  if (stale()) return;
  const marked = assignments.filter((a) => a.total != null).reverse();
  page({ title: 'Results', sub: marked.length ? `${plural(marked.length, 'assignment')} marked` : 'Your marks will appear here.', body: marked.length ? html`<div class="cards">${marked.map((a) => html`<article class="card ${tone(a.section)}"><div class="in"><span class="tag course">${a.section}</span><h3>${a.title}</h3><p class="big" style="font-size:34px">${num(a.total)} / ${num(a.outOf)}</p><a class="btn push" href="/a/${a.linkCode}">See details</a></div></article>`)}</div>` : html`<p class="empty">Nothing is marked yet.</p>` });
}

const fileLink = (f) => html`<a href="/files/${f.id}${/pdf|image/.test(f.mime) ? '?view=1' : ''}" target="_blank" rel="noopener">${f.name}</a>`;

export async function assignment(code, { stale }) {
  if (state.user.role !== 'student') return page({ title: 'This link is for students', body: html`<p class="empty">Students open this link to submit their work. You are logged in as ${state.user.role === 'admin' ? 'an admin' : 'a teacher'}.</p>` });
  const { assignment: a, criteria, outOf, submission: s, blocked } = await api(`/student/assignments/${code}`);
  if (stale()) return;
  const accept = '.pdf,.doc,.docx,.jpg,.jpeg,.png';
  const upload = blocked ? (s ? '' : html`<p class="panel rose">${blocked}</p>`) : html`<form><div class="drop"><svg width="48" height="48" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 44V12M20 24l12-12 12 12M10 42v12h44V42" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg><h2 id="picked">${s ? 'Add the new file here' : 'Drop your file here'}</h2><p>PDF, Word, JPG or PNG, up to ${state.maxFileMb} MB</p><span class="btn line fake">Choose a file</span><input type="file" name="file" accept="${accept}" aria-label="Choose your file" required></div>
<div class="f"><label for="note">Note to your teacher (optional)</label><input id="note" name="note" maxlength="500"></div>${errBox}<div><button class="btn">${s?.status === 'submitted' ? 'Replace my file' : s ? 'Submit again' : 'Submit assignment'}</button></div></form>`;
  const steps = s && html`<div><h2>What happened to your work</h2><div class="steps"><div><strong>Submitted</strong>${fullDate(s.submittedAt)}</div>${s.status === 'returned' ? html`<div class="back"><strong>Returned</strong>${fullDate(s.returnedAt)}</div>` : ''}${s.acceptedAt ? html`<div><strong>Accepted</strong>${fullDate(s.acceptedAt)}</div>` : ''}${s.markedAt && s.status === 'marked' ? html`<div><strong>Marked</strong>${fullDate(s.markedAt)}</div>` : ''}</div></div>`;
  const got = Object.fromEntries((s?.marks || []).map((m) => [m.criterionId, m.marks]));
  const result = s?.status === 'marked' && html`<div class="two"><div class="score" style="flex:1 1 280px"><strong>Your marks</strong>${pen(num(s.total), num(outOf))}</div><div class="stack" style="flex:2 1 400px">${criteria.map((c) => html`<div><div class="row mid" style="justify-content:space-between"><strong>${c.name}</strong><span>${num(got[c.id])} of ${num(c.max_marks)}</span></div><div class="meter"><i style="width:${100 * got[c.id] / c.max_marks}%"></i></div></div>`)}${s.comment ? html`<div class="panel"><strong>Comment from your teacher</strong><p class="pre" style="font-size:20px">${s.comment}</p></div>` : ''}</div></div>`;
  const status = s && s.status !== 'marked' && html`<div class="panel ${s.status === 'returned' ? 'rose' : 'ice'}"><h2>${{ submitted: 'We have your work', returned: 'Your teacher returned this work', accepted: 'Your work is accepted' }[s.status]}</h2><p class="pre">${{ submitted: 'It is waiting for your teacher. Until it is accepted, you can still replace the file.', returned: s.returnReason, accepted: 'You will get an email when it is marked.' }[s.status]}</p></div>`;
  page({
    title: a.title, sub: `${a.section}, ${a.teacher}`, at: s?.status === 'marked' ? '/student/results' : '/student',
    body: html`<div class="stack" style="gap:32px">${result || ''}<div class="two"><div class="stack" style="gap:24px">${status || ''}${upload}${steps || ''}
${s ? html`<div><h2>Your files</h2><ul>${s.files.map((f) => html`<li>${fileLink(f)}, version ${f.version}, ${fullDate(f.uploadedAt)}</li>`)}</ul></div>` : ''}</div>
<aside class="stack" style="gap:22px"><div class="panel amberbg"><p>Due ${fullDate(a.dueAt)}</p>${['accepted', 'marked'].includes(s?.status) ? '' : html`<p class="big" style="font-size:36px;line-height:1.1">${timeLeft(a.dueAt)}</p>`}${!s && a.allowLate ? html`<p>Late work is accepted and labelled as late.</p>` : ''}</div><div><h3>What to do</h3><p class="pre">${a.instructions}</p></div><div><h3>How it is marked</h3><p>${criteria.map((c) => `${c.name} ${num(c.max_marks)}`).join(', ')}. Total ${num(outOf)}.</p></div></aside></div></div>`
  });
  const form = $('main form');
  if (!form) return;
  const input = form.elements.file; const drop = $('.drop');
  input.addEventListener('change', () => { if (input.files[0]) $('#picked').textContent = input.files[0].name; });
  for (const [type, on] of [['dragenter', 1], ['dragover', 1], ['dragleave', 0], ['drop', 0]]) input.addEventListener(type, () => drop.classList.toggle('over', Boolean(on)));
  onSubmit(form, async (f) => {
    if (f.get('file').size > state.maxFileMb * 1048576) throw new Error(`The file is larger than ${state.maxFileMb} MB.`);
    await api(`/student/assignments/${code}/submit`, { method: 'POST', form: f });
    toast('Your work is submitted.');
    go(`/a/${code}`, true);
  });
}
