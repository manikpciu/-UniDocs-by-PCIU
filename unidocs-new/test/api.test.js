// Runs the whole flow against a real MySQL or MariaDB. Settings come from .env, and the data goes
// to its own database, unidocs_test, which is emptied at the start.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

config.db.database = 'unidocs_test';
config.jwtSecret = 'only-for-tests-only-for-tests-only-for-tests';
config.studentDomain = '';
config.maxFileMb = 1;
config.uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'unidocs-'));
config.appUrl = 'http://test.local'; config.secure = false;
const { closeDb, initDb, one, q } = await import('../src/db.js');
const { hash } = await import('../src/auth.js');
const { createApp } = await import('../src/app.js');
const { sendQueued, setTransport } = await import('../src/mail.js');
const { sendReminders } = await import('../src/reminders.js');

let server, base;
class Client {
  cookie = '';
  async call(method, url, body, headers = { 'X-UniDocs': '1' }) {
    const form = body instanceof FormData;
    const res = await fetch(base + url, { method, redirect: 'manual', headers: { ...headers, cookie: this.cookie, ...(body && !form ? { 'content-type': 'application/json' } : {}) }, body: form ? body : body && JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) this.cookie = set.split(';')[0];
    const buf = Buffer.from(await res.arrayBuffer());
    let data; try { data = JSON.parse(buf); } catch { data = buf; }
    return { status: res.status, data, headers: res.headers };
  }
  get(u) { return this.call('GET', u); }
  post(u, b = {}) { return this.call('POST', u, b); }
  submit(code, name = 'work.pdf', bytes = '%PDF-1.4 hello', note = '') {
    const f = new FormData(); f.append('note', note); f.append('file', new Blob([bytes]), name);
    return this.call('POST', `/api/student/assignments/${code}/submit`, f);
  }
}
const local = (ms) => new Date(Date.now() + ms + 6 * 36e5).toISOString().slice(0, 16);
const DAY = 864e5;
const admin = new Client(), teacher = new Client(), other = new Client(), s1 = new Client(), s2 = new Client(), guest = new Client();
const mails = () => q('SELECT to_email, subject, html FROM emails ORDER BY id');
let section, joinCode, assignment, link, criteria, submission;

before(async () => {
  const c = await mysql.createConnection({ ...config.db, database: undefined });
  await c.query('DROP DATABASE IF EXISTS unidocs_test'); await c.end();
  await initDb();
  await initDb();
  const p = await hash('password1');
  for (const [n, e, r] of [['Admin', 'admin@a.test', 'admin'], ['Other', 'other@a.test', 'teacher']]) await q('INSERT INTO users (name,email,role,password_hash,created_at) VALUES (?,?,?,?,?)', [n, e, r, p, new Date()]);
  await new Promise((ok) => { server = createApp().listen(0, '127.0.0.1', ok); });
  base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await admin.post('/api/login', { email: 'admin@a.test', password: 'password1' })).status, 200);
  assert.equal((await other.post('/api/login', { email: 'other@a.test', password: 'password1' })).status, 200);
});
after(async () => { server.closeAllConnections(); server.close(); await closeDb(); await fs.rm(config.uploadDir, { recursive: true }); });

test('admin adds a teacher, who sets a password with a link that works once', async () => {
  assert.equal((await admin.post('/api/admin/courses', { code: 'cse 201', title: 'Data Structures' })).status, 201);
  assert.equal((await admin.post('/api/admin/courses', { code: 'CSE 201', title: 'Again' })).status, 409);
  const { status, data } = await admin.post('/api/admin/teachers', { name: 'Teacher', email: 'Teacher@a.test' });
  assert.equal(status, 201);
  const token = data.link.split('#')[1];
  assert.equal((await teacher.post('/api/password', { token, password: 'short' })).status, 400);
  assert.equal((await teacher.post('/api/password', { token, password: 'password1' })).data.user.role, 'teacher');
  assert.equal((await guest.post('/api/password', { token, password: 'password2' })).status, 400);
  const people = (await admin.get('/api/admin/people?q=teach&role=teacher')).data;
  assert.equal(people.count, 1); assert.equal(people.people[0].invited, false);
});

test('registering always makes a student', async () => {
  const [course] = (await teacher.get('/api/teacher/courses')).data.courses;
  section = (await teacher.post('/api/teacher/sections', { courseId: course.id, name: 'a', term: 'Fall 2026' })).data.id;
  assert.equal((await teacher.post('/api/teacher/sections', { courseId: course.id, name: 'A', term: 'Fall 2026' })).status, 409);
  joinCode = (await teacher.get(`/api/teacher/sections/${section}`)).data.section.joinCode;
  const reg = (c, n, code = joinCode) => c.post('/api/register', { name: `Student ${n}`, universityId: `CSE-${n}`, email: `s${n}@a.test`, password: 'password1', joinCode: code, role: 'admin' });
  assert.equal((await reg(s1, 1, 'WRONG')).status, 400);
  const made = await reg(s1, 1, joinCode.toLowerCase());
  assert.equal(made.status, 201); assert.equal(made.data.user.role, 'student');
  assert.equal((await reg(guest, 1)).status, 409);
  assert.equal((await reg(s2, 2)).status, 201);
});

test('roles are kept apart', async () => {
  for (const [c, url, want] of [[s1, '/api/admin/people', 403], [teacher, '/api/admin/people', 403], [s1, '/api/teacher/home', 403], [teacher, '/api/student/home', 403], [new Client(), '/api/student/home', 401], [admin, '/api/nothing', 404]]) assert.equal((await c.get(url)).status, want, url);
  assert.equal((await s1.call('POST', '/api/logout', {}, {})).status, 403, 'a request from another site is refused');
});

test('draft, publish and section email', async () => {
  const body = { sectionId: section, title: 'Linked <b>list</b>', instructions: 'Do it', due: local(5 * DAY), allowLate: false, criteria: [{ name: 'Content', max: 10 }, { name: 'References', max: '2.5' }] };
  assert.equal((await other.post('/api/teacher/assignments', body)).status, 404);
  assert.equal((await teacher.post('/api/teacher/assignments', { ...body, criteria: [] })).status, 400);
  assignment = (await teacher.post('/api/teacher/assignments', { ...body, publish: false })).data.id;
  const got = (await teacher.get(`/api/teacher/assignments/${assignment}`)).data;
  link = got.assignment.linkCode; criteria = got.criteria;
  assert.equal((await s1.get(`/api/student/assignments/${link}`)).status, 404, 'a draft is hidden');
  assert.equal((await teacher.post(`/api/teacher/assignments/${assignment}/publish`)).status, 200);
  const m = (await mails()).filter((x) => /^s\d@/.test(x.to_email));
  assert.equal(m.length, 2); assert.ok(m[0].html.includes(`http://test.local/a/${link}`)); assert.ok(!m[0].html.includes('<b>list'));
  const past = (await teacher.post('/api/teacher/assignments', { ...body, due: local(-DAY), publish: false })).data.id;
  assert.equal((await teacher.post(`/api/teacher/assignments/${past}/publish`)).status, 400);
  assert.equal((await teacher.call('DELETE', `/api/teacher/assignments/${past}`)).status, 200);
});

test('only real files of the right kind and size are taken', async () => {
  assert.equal((await s1.submit(link, 'x.exe', 'MZ')).status, 400);
  assert.equal((await s1.submit(link, 'x.pdf', '<script>')).status, 400);
  const big = await s1.submit(link, 'x.pdf', '%PDF' + 'a'.repeat(1100000)); assert.equal(big.status, 400); assert.match(big.data.error, /1 MB/);
  assert.equal((await teacher.submit(link)).status, 403);
  assert.deepEqual(await fs.readdir(config.uploadDir), [], 'refused files are deleted');
});

test('submit, return, submit again, accept, mark', async () => {
  assert.equal((await s1.submit(link, 'অ্যাসাইনমেন্ট.pdf', '%PDF-1', 'Hello')).status, 201);
  let home = (await teacher.get('/api/teacher/home')).data;
  assert.equal(home.assignments[0].toReview, 1); submission = home.latest[0].id;
  const url = `/api/teacher/submissions/${submission}`;
  let s = (await teacher.get(url)).data.submission;
  assert.equal(s.files[0].name, 'অ্যাসাইনমেন্ট.pdf'); assert.equal(s.files[0].note, 'Hello');
  const file = await teacher.get(`/files/${s.files[0].id}?view=1`);
  assert.equal(file.status, 200); assert.equal(file.data.toString(), '%PDF-1'); assert.match(file.headers.get('content-disposition'), /^inline/);
  assert.equal((await s1.get(`/files/${s.files[0].id}`)).status, 200);
  for (const [c, want] of [[s2, 404], [other, 404], [admin, 403], [new Client(), 401]]) assert.equal((await c.get(`/files/${s.files[0].id}`)).status, want);
  assert.equal((await other.get(url)).status, 404);
  assert.equal((await teacher.post(`${url}/return`, { version: 1, reason: '' })).status, 400);
  assert.equal((await teacher.post(`${url}/marks`, { version: 1, marks: {} })).status, 409, 'not accepted yet');
  assert.equal((await teacher.post(`${url}/return`, { version: 1, reason: 'Page 2 is missing' })).status, 200);
  assert.equal((await s1.get(`/api/student/assignments/${link}`)).data.submission.returnReason, 'Page 2 is missing');
  assert.equal((await s1.submit(link, 'v2.pdf')).status, 201);
  assert.equal((await teacher.post(`${url}/accept`, { version: 1 })).status, 409, 'the teacher was looking at the old file');
  assert.equal((await other.post(`${url}/accept`, { version: 2 })).status, 404);
  assert.equal((await teacher.post(`${url}/accept`, { version: 2 })).status, 200);
  assert.equal((await s1.submit(link)).status, 409, 'accepted work is closed');
  const marks = (a, b) => ({ version: 2, comment: 'Good', marks: { [criteria[0].id]: a, [criteria[1].id]: b } });
  for (const [a, b] of [[11, 1], [-1, 1], ['', 1], ['x', 1], [null, 1]]) assert.equal((await teacher.post(`${url}/marks`, marks(a, b))).status, 400, `${a}`);
  assert.equal((await teacher.post(`${url}/marks`, marks('8.5', 2.25))).status, 200);
  const seen = (await s1.get(`/api/student/assignments/${link}`)).data.submission;
  assert.equal(seen.total, 10.75); assert.equal(seen.comment, 'Good');
  const subjects = (await mails()).filter((m) => m.to_email === 's1@a.test').map((m) => m.subject);
  assert.equal(subjects.length, 6, subjects.join(' | ')); // published, received, returned, received, accepted, marked
  assert.equal((await mails()).filter((m) => m.to_email === 'teacher@a.test' && /list/.test(m.subject)).length, 2);
});

test('two uploads at the same moment keep both versions', async () => {
  const all = await Promise.all([s2.submit(link, 'a.pdf'), s2.submit(link, 'b.pdf')]);
  assert.deepEqual(all.map((r) => r.status), [201, 201]);
  const { id } = await one("SELECT x.id FROM submissions x JOIN users u ON u.id = x.student_id WHERE u.email = 's2@a.test'");
  assert.equal((await one('SELECT COUNT(*) AS n FROM submission_files WHERE submission_id = ?', [id])).n, 2);
});

test('a mark sheet opens in Excel', async () => {
  const x = await teacher.get(`/api/teacher/assignments/${assignment}/marks.xlsx`);
  assert.equal(x.status, 200); assert.equal(x.data.subarray(0, 2).toString(), 'PK');
  assert.equal((await other.get(`/api/teacher/assignments/${assignment}/marks.xlsx`)).status, 404);
  await fs.writeFile(path.join(os.tmpdir(), 'unidocs-marks.xlsx'), x.data);
});

test('late work: refused, or labelled', async () => {
  const make = async (allowLate) => {
    const id = (await teacher.post('/api/teacher/assignments', { sectionId: section, title: `Late ${allowLate}`, instructions: 'x', due: local(2 * DAY), allowLate, criteria: [{ name: 'All', max: 10 }], publish: true })).data.id;
    await sendReminders();
    await q('UPDATE assignments SET due_at = ? WHERE id = ?', [new Date(Date.now() + DAY / 2), id]);
    await sendReminders(); await sendReminders();
    await q('UPDATE assignments SET due_at = ? WHERE id = ?', [new Date(Date.now() - 2 * 36e5), id]);
    return { id, code: (await teacher.get(`/api/teacher/assignments/${id}`)).data.assignment.linkCode };
  };
  const no = await make(false); const yes = await make(true);
  assert.equal((await s1.submit(no.code)).status, 409);
  assert.equal((await s1.submit(yes.code)).status, 201);
  const row = (await teacher.get(`/api/teacher/assignments/${yes.id}`)).data.students.find((s) => s.universityId === 'CSE-1');
  assert.ok(row.lateMinutes >= 119 && row.lateMinutes <= 121);
  assert.equal((await mails()).filter((m) => m.subject.startsWith('Due soon')).length, 4, 'one reminder each');
});

test('emails are sent, and tried again after a failure', async () => {
  const sent = []; let down = true;
  setTransport({ sendMail: async (m) => { if (down) throw new Error('down'); sent.push(m); } });
  await sendQueued();
  assert.ok((await one('SELECT COUNT(*) AS n FROM emails WHERE attempts = 1')).n > 0);
  down = false;
  await q('UPDATE emails SET next_try_at = ?', [new Date(Date.now() - 1000)]);
  await sendQueued(); await sendQueued(); await sendQueued();
  assert.equal((await one("SELECT COUNT(*) AS n FROM emails WHERE status = 'queued'")).n, 0);
  assert.equal(new Set(sent.map((m) => m.to + m.subject + m.html)).size > 5, true);
  assert.equal((await one("SELECT COUNT(*) AS n FROM emails WHERE status = 'sent'")).n, sent.length);
});

test('blocking and password change end other logins', async () => {
  const again = new Client();
  assert.equal((await again.post('/api/login', { email: 's2@a.test', password: 'password1' })).status, 200);
  assert.equal((await again.post('/api/change-password', { current: 'nope', password: 'password2' })).status, 400);
  assert.equal((await again.post('/api/change-password', { current: 'password1', password: 'password2' })).status, 200);
  assert.equal((await s2.get('/api/student/home')).status, 401);
  assert.equal((await again.get('/api/student/home')).status, 200);
  const { people } = (await admin.get('/api/admin/people?q=s2@a.test')).data;
  await admin.post(`/api/admin/people/${people[0].id}/active`, { active: false });
  assert.equal((await again.get('/api/student/home')).status, 401);
  assert.equal((await again.post('/api/login', { email: 's2@a.test', password: 'password2' })).status, 400);
});

test('pages, headers and login limit', async () => {
  const p = await guest.get('/a/whatever'); assert.equal(p.status, 200); assert.match(p.data.toString(), /<div id="app">/);
  assert.equal((await guest.get('/.env')).status, 404); assert.equal((await guest.get('/package.json')).status, 404);
  assert.match(p.headers.get('content-security-policy'), /script-src 'self'/);
  let last; for (let i = 0; i < 11; i++) last = await guest.post('/api/login', { email: 'x@a.test', password: 'wrong-one' });
  assert.equal(last.status, 429);
});
