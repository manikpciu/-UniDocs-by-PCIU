import { $, $$, book, brand, html, icon, sheet, show, state } from './ui.js';

const HOME = { teacher: '/teacher', student: '/student', admin: '/admin' };
const STEPS = [['Teacher shares a link', 'The whole section gets it by email.'], ['Student uploads the work', 'PDF, Word file or photo, from any phone.'], ['Teacher accepts it', 'The student gets a receipt at once.'], ['Marks arrive', 'With comments, on the same page.']];
const tile = (i, c, h, t) => html`<article class="tile rise" style="--c:${c}"><span>${icon(i)}</span><h3>${h}</h3><p>${t}</p></article>`;
const bar = (name, n) => html`<div><span>${name}</span><i style="--w:${n * 5}%"></i><b>${n}</b></div>`;

export function home() {
  const buttons = state.user ? html`<a class="btn amber big-btn" href="${HOME[state.user.role]}">Go to my work</a>`
    : html`<a class="btn amber big-btn" href="/join">Create student account</a><a class="btn ghost big-btn" href="/login">Log in</a>`;
  show(html`<div class="land"><header class="bar">${brand}<nav aria-label="Main"><a href="#how">How it works</a><a href="#people">Teachers and students</a><a href="#features">Features</a>${state.user ? '' : html`<a class="btn small" href="/login">Log in</a>`}</nav></header>
<section class="top-pic"><img class="photo" src="/img/pciu-campus.jpg" alt="PCIU campus building"><div class="wrap"><div class="say"><h1><span>Submit it once.</span> <span>Know it arrived.</span> <span class="gold">See your marks.</span></h1><p>UniDocs is the assignment desk for every section at Port City International University.</p><div class="row">${buttons}</div></div>
<div class="scene" data-step="1" aria-hidden="true"><div class="job"><small>CSE 201-A</small><strong>Linked list implementation</strong><span>Due Thursday, 11:59 pm</span><em>${icon('tick')}Link sent to the section</em></div>${sheet}<div class="load"><span>linked-list.pdf</span><i></i></div><div class="stamp">Accepted</div></div></div>
<svg class="lines" viewBox="0 0 1440 260" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60C340 40 600 90 720 190 840 90 1100 40 1440 60"/><path d="M0 95C340 75 600 125 720 225 840 125 1100 75 1440 95"/></svg></section>
<section class="track" id="how" aria-label="How it works"><ol>${STEPS.map(([h, t], i) => html`<li><button type="button" data-go="${i + 1}"><b>${i + 1}</b><span><strong>${h}</strong>${t}</span><i></i></button></li>`)}</ol><button class="link" id="hold" type="button">Pause animation</button></section>
<section class="wrap duo" id="people"><h2 class="rise">Made for both sides of the desk</h2>
<article class="t rise"><div><h3>Teachers mark on the page they read</h3><p>The file is on the left, the marks are on the right. UniDocs adds the total, emails the student and fills the mark sheet.</p></div><div class="mini" aria-hidden="true"><strong>Mark sheet, CSE 201-A</strong>${bar('Rafi', 18)}${bar('Sumaiya', 16)}${bar('Tanvir', 13)}${bar('Tasnim', 19)}</div></article>
<article class="s rise"><div><h3>Students always know where they stand</h3><p>What is due, what was returned and why, and every mark so far. A reminder comes the day before a deadline.</p></div><ul class="trail" aria-hidden="true"><li>Submitted</li><li>Accepted</li><li>Marked</li></ul></article></section>
<section class="tint" id="features"><div class="wrap"><h2 class="rise">Less chasing, fewer lost papers</h2><div class="tiles">${tile('bell', '#b26a00', 'Deadline reminders', 'Only students who have not submitted get an email the day before.')}${tile('again', '#0a6fa3', 'Submit again', 'If work is returned, upload a new version. The old one stays on record.')}${tile('sum', '#c81e26', 'Marks by criteria', 'Content, presentation and references are added up for you.')}${tile('sheet', '#1c6e4c', 'Mark sheet in Excel', 'Download the marks of a whole section in one click.')}${tile('clock', '#27348b', 'Late work is labelled', 'Teachers see how late each submission was.')}${tile('lock', '#5b3a8c', 'Private files', 'Only the student and their section teacher can open the work.')}</div></div></section>
${state.user ? '' : html`<section class="last"><div class="wrap rise"><h2>Got a join code from your teacher?</h2><p>Your account takes a minute, and your section is ready when you log in.</p><a class="btn amber big-btn" href="/join">Join my section</a></div></section>`}
<div class="flip">${book}</div>
<footer class="end"><div class="wrap">${brand}<nav aria-label="Footer"><a href="/login">Log in</a><a href="/join">Create account</a><a href="https://www.portcity.edu.bd" target="_blank" rel="noopener">PCIU website</a></nav><p>© ${new Date().getFullYear()} UniDocs, Port City International University</p><p class="by">Designed and developed by <strong>Manik Mia</strong></p></div></footer></div>`);

  const photo = $('.photo'); const gone = () => photo.remove(); // the page also works without the campus photo
  if (photo.complete && !photo.naturalWidth) gone(); else photo.onerror = gone;
  const scene = $('.scene'); const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let step = still ? 4 : 1; let paused = still;
  const draw = () => { scene.dataset.step = step; $$('[data-go]').forEach((b, i) => b.setAttribute('aria-pressed', i + 1 === step)); };
  const hold = $('#hold');
  const timer = setInterval(() => {
    if (!scene.isConnected) return clearInterval(timer);
    if (!paused && !document.hidden) { step = step % 4 + 1; draw(); }
  }, 3200);
  const pause = (on) => { paused = on; $('.land').classList.toggle('paused', on); hold.textContent = on ? 'Play animation' : 'Pause animation'; };
  $$('[data-go]').forEach((b) => { b.onclick = () => { step = Number(b.dataset.go); pause(true); draw(); }; });
  hold.onclick = () => pause(!paused);
  pause(paused); draw();
  const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: 0.15 });
  $$('.rise').forEach((el) => seen.observe(el));
}
