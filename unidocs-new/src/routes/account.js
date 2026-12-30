import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { config } from '../config.js';
import { one, q, tx } from '../db.js';
import { allow, endSession, hash, passwordLink, passwordMatches, startSession } from '../auth.js';
import { queueEmail } from '../mail.js';
import { emailOf, fail, isDuplicate, passwordOf, sha256, text } from '../util.js';

const r = Router();
// Counts per address and email, because a whole campus can share one address.
const limit = (max) => rateLimit({
  windowMs: 15 * 60e3, limit: max, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true,
  keyGenerator: (req) => sha256(`${ipKeyGenerator(req.ip)}|${String(req.body?.email || '').toLowerCase()}`),
  message: { error: 'Too many tries. Wait 15 minutes and try again.' }
});
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, universityId: u.university_id, role: u.role });

r.get('/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null, studentDomain: config.studentDomain, maxFileMb: config.maxFileMb }));

r.post('/login', limit(10), async (req, res) => {
  const user = await one('SELECT * FROM users WHERE email = ?', [emailOf(req.body.email)]);
  const good = await passwordMatches(req.body.password, user?.password_hash);
  if (!user || !good || !user.active) fail(400, 'The email or password is not right.');
  startSession(res, user);
  res.json({ user: publicUser(user) });
});

r.post('/logout', (_req, res) => { endSession(res); res.json({ ok: true }); });

/** Creates student accounts only. The role never comes from the request. */
r.post('/register', limit(20), async (req, res) => {
  const name = text(req.body.name, 'Full name', { max: 120 });
  const universityId = text(req.body.universityId, 'Student ID', { max: 50 }).toUpperCase();
  const email = emailOf(req.body.email);
  if (config.studentDomain && !email.endsWith(`@${config.studentDomain}`)) fail(400, `Use your university email, ending in @${config.studentDomain}.`);
  const password = passwordOf(req.body.password);
  const section = await one('SELECT id FROM sections WHERE join_code = ?', [text(req.body.joinCode, 'Join code', { max: 12 }).toUpperCase()]);
  if (!section) fail(400, 'This join code is not right. Check it with your teacher.');
  const passwordHash = await hash(password);
  let id;
  try {
    id = await tx(async (db) => {
      const made = await db.q("INSERT INTO users (name, email, university_id, password_hash, role, created_at) VALUES (?,?,?,?,'student',?)",
        [name, email, universityId, passwordHash, new Date()]);
      await db.q('INSERT INTO enrollments (section_id, student_id, joined_at) VALUES (?,?,?)', [section.id, made.insertId, new Date()]);
      return made.insertId;
    });
  } catch (err) {
    if (isDuplicate(err)) fail(409, 'An account with this email or student ID already exists. Log in, or reset your password.');
    throw err;
  }
  const user = await one('SELECT * FROM users WHERE id = ?', [id]);
  startSession(res, user);
  res.status(201).json({ user: publicUser(user) });
});

r.post('/forgot', rateLimit({ windowMs: 15 * 60e3, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Wait 15 minutes and try again.' } }), async (req, res) => {
  const user = await one('SELECT id, name, email FROM users WHERE email = ? AND active = 1', [emailOf(req.body.email)]);
  if (user) {
    const recent = await one('SELECT COUNT(*) AS n FROM user_tokens WHERE user_id = ? AND expires_at > ?', [user.id, new Date()]);
    if (recent.n < 5) {
      await queueEmail(user.email, 'Set a new UniDocs password', {
        heading: 'Set a new password', lines: [`Dear ${user.name},`, 'Use this link within 2 hours. If you did not ask for it, ignore this email.'],
        link: await passwordLink(user.id, 2), linkText: 'Set password'
      });
    }
  }
  res.json({ ok: true }); // the same answer either way, so it does not show who has an account
});

r.post('/password', limit(20), async (req, res) => {
  const passwordHash = await hash(passwordOf(req.body.password));
  const user = await tx(async (db) => {
    const t = await db.one(`SELECT t.id, t.user_id FROM user_tokens t JOIN users u ON u.id = t.user_id AND u.active = 1
      WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ? FOR UPDATE`, [sha256(String(req.body.token || '')), new Date()]);
    if (!t) fail(400, 'This link has expired or was already used. Ask for a new one.');
    await db.q('UPDATE user_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL', [new Date(), t.user_id]);
    await db.q('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [passwordHash, t.user_id]);
    return db.one('SELECT * FROM users WHERE id = ?', [t.user_id]);
  });
  startSession(res, user);
  res.json({ user: publicUser(user) });
});

r.post('/change-password', allow(), limit(10), async (req, res) => {
  const row = await one('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!(await passwordMatches(req.body.current, row.password_hash))) fail(400, 'Your current password is not right.');
  await q('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [await hash(passwordOf(req.body.password)), row.id]);
  startSession(res, { ...row, token_version: row.token_version + 1 });
  res.json({ ok: true });
});
export default r;
