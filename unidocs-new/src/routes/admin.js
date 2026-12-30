import { Router } from 'express';
import { one, q } from '../db.js';
import { allow, passwordLink } from '../auth.js';
import { emailReady, queueEmail } from '../mail.js';
import { emailOf, fail, idOf, isDuplicate, text } from '../util.js';

const r = Router();
r.use(allow('admin'));

r.get('/people', async (req, res) => {
  const find = `%${text(req.query.q, 'Search', { max: 100, required: false }).replace(/[\\%_]/g, '\\$&')}%`;
  const role = ['student', 'teacher', 'admin'].includes(req.query.role) ? req.query.role : null;
  const where = 'WHERE (u.name LIKE ? OR u.email LIKE ? OR u.university_id LIKE ?)' + (role ? ' AND u.role = ?' : '');
  const params = role ? [find, find, find, role] : [find, find, find];
  const people = await q(`SELECT u.id, u.name, u.email, u.university_id AS universityId, u.role, u.active, u.password_hash IS NULL AS invited,
      CASE WHEN u.role = 'teacher'
        THEN (SELECT GROUP_CONCAT(CONCAT(c.code,'-',s.name) ORDER BY c.code SEPARATOR ', ') FROM sections s JOIN courses c ON c.id = s.course_id WHERE s.teacher_id = u.id)
        ELSE (SELECT GROUP_CONCAT(CONCAT(c.code,'-',s.name) ORDER BY c.code SEPARATOR ', ') FROM enrollments e JOIN sections s ON s.id = e.section_id JOIN courses c ON c.id = s.course_id WHERE e.student_id = u.id)
      END AS sections
    FROM users u ${where} ORDER BY FIELD(u.role,'admin','teacher','student'), u.name LIMIT 200`, params);
  const { n } = await one(`SELECT COUNT(*) AS n FROM users u ${where}`, params);
  res.json({ people: people.map((p) => ({ ...p, active: Boolean(p.active), invited: Boolean(p.invited) })), count: n });
});

async function invite(user) {
  const link = await passwordLink(user.id, 72);
  await queueEmail(user.email, 'Your UniDocs account', {
    heading: 'Set your UniDocs password', lines: [`Dear ${user.name},`, 'The department has prepared your UniDocs account. This link works for 3 days.'],
    link, linkText: 'Set password'
  });
  return { link, emailReady: emailReady() };
}

r.post('/teachers', async (req, res) => {
  const name = text(req.body.name, 'Name', { max: 120 });
  const email = emailOf(req.body.email);
  try {
    const made = await q("INSERT INTO users (name, email, role, created_at) VALUES (?,?,'teacher',?)", [name, email, new Date()]);
    res.status(201).json(await invite({ id: made.insertId, name, email }));
  } catch (err) {
    if (isDuplicate(err)) fail(409, 'An account with this email already exists.');
    throw err;
  }
});

r.post('/people/:id/link', async (req, res) => {
  const user = await one('SELECT id, name, email FROM users WHERE id = ? AND active = 1', [idOf(req.params.id)]);
  if (!user) fail(404, 'This account was not found or is blocked.');
  res.json(await invite(user));
});

r.post('/people/:id/active', async (req, res) => {
  const id = idOf(req.params.id);
  if (id === req.user.id) fail(400, 'You cannot block your own account.');
  const done = await q('UPDATE users SET active = ?, token_version = token_version + 1 WHERE id = ?', [req.body.active ? 1 : 0, id]);
  if (!done.affectedRows) fail(404, 'This account was not found.');
  res.json({ ok: true });
});

r.get('/courses', async (_req, res) => res.json({ courses: await q('SELECT id, code, title FROM courses ORDER BY code') }));
r.post('/courses', async (req, res) => {
  const courseCode = text(req.body.code, 'Course code', { max: 20 }).toUpperCase().replace(/\s+/g, ' ');
  const title = text(req.body.title, 'Course title', { max: 160 });
  try {
    await q('INSERT INTO courses (code, title) VALUES (?,?)', [courseCode, title]);
  } catch (err) {
    if (isDuplicate(err)) fail(409, 'This course is already in the list.');
    throw err;
  }
  res.status(201).json({ ok: true });
});
export default r;
