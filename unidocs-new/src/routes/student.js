import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { one, q, tx } from '../db.js';
import { allow } from '../auth.js';
import { queueEmail } from '../mail.js';
import { criteriaOf, describe, studentAssignment, submissionDetail, total } from '../work.js';
import { fail, text, when } from '../util.js';

const r = Router();
r.use(allow('student'));

r.get('/home', async (req, res) => {
  const sections = await q(`SELECT s.id, CONCAT(c.code,'-',s.name) AS name, c.title AS course, s.term, t.name AS teacher FROM enrollments e
    JOIN sections s ON s.id = e.section_id JOIN courses c ON c.id = s.course_id JOIN users t ON t.id = s.teacher_id WHERE e.student_id = ? ORDER BY e.joined_at`, [req.user.id]);
  const rows = await q(`SELECT a.*, s.name AS section_name, s.term, c.code AS course_code, c.title AS course_title, t.name AS teacher_name,
      x.id AS sid, x.status AS sstatus, x.submitted_at,
      (SELECT SUM(m.marks) FROM marks m WHERE m.submission_id = x.id) AS got,
      (SELECT SUM(k.max_marks) FROM criteria k WHERE k.assignment_id = a.id) AS outOf
    FROM enrollments e JOIN sections s ON s.id = e.section_id JOIN courses c ON c.id = s.course_id JOIN users t ON t.id = s.teacher_id
    JOIN assignments a ON a.section_id = s.id AND a.status = 'published' LEFT JOIN submissions x ON x.assignment_id = a.id AND x.student_id = e.student_id
    WHERE e.student_id = ? ORDER BY a.due_at`, [req.user.id]);
  res.json({ sections, assignments: rows.map((a) => ({ ...describe(a), submission: a.sid ? { status: a.sstatus, submittedAt: a.submitted_at } : null,
    total: a.sstatus === 'marked' ? Number(a.got) : null, outOf: Number(a.outOf) })) });
});

r.post('/join', async (req, res) => {
  const s = await one('SELECT s.id, CONCAT(c.code,\'-\',s.name) AS name FROM sections s JOIN courses c ON c.id = s.course_id WHERE s.join_code = ?',
    [text(req.body.joinCode, 'Join code', { max: 12 }).toUpperCase()]);
  if (!s) fail(400, 'This join code is not right. Check it with your teacher.');
  await q('INSERT IGNORE INTO enrollments (section_id, student_id, joined_at) VALUES (?,?,?)', [s.id, req.user.id, new Date()]);
  res.json({ section: s.name });
});

r.get('/assignments/:code', async (req, res) => {
  const a = await studentAssignment(req.user, req.params.code);
  const criteria = await criteriaOf(a.id);
  const s = await one('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?', [a.id, req.user.id]);
  res.json({ assignment: describe(a), criteria, outOf: total(criteria, 'max_marks'), submission: s ? await submissionDetail(s) : null, blocked: blockedReason(a, s) });
});

/** Why the student cannot upload now, or null. Work that was returned may always come back. */
function blockedReason(a, s) {
  if (s?.status === 'accepted') return 'Your teacher has accepted this work, so the file can no longer change.';
  if (s?.status === 'marked') return 'This work is already marked.';
  if (s?.status !== 'returned' && !a.allow_late && a.due_at < new Date()) return 'The deadline has passed and late work is not accepted.';
  return null;
}

const TYPES = {
  '.pdf': { mime: 'application/pdf', magic: ['25504446'] },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: ['504b0304'] },
  '.doc': { mime: 'application/msword', magic: ['d0cf11e0a1b11ae1'] },
  '.jpg': { mime: 'image/jpeg', magic: ['ffd8ff'] },
  '.jpeg': { mime: 'image/jpeg', magic: ['ffd8ff'] },
  '.png': { mime: 'image/png', magic: ['89504e470d0a1a0a'] }
};
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, done) => done(null, config.uploadDir),
    filename: (_req, _file, done) => done(null, `${crypto.randomUUID()}.upload`)
  }),
  limits: { fileSize: config.maxFileMb * 1024 * 1024, files: 1, fields: 5, fieldSize: 10000 }
}).single('file');

async function checkFile(file) {
  if (!file) fail(400, 'Choose a file first.');
  // Browsers send the name as UTF-8, and multer reads it as latin1. This keeps Bangla names right.
  const name = path.basename(Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\u0000-\u001f\\/]/g, '_')).slice(-200);
  const type = TYPES[path.extname(name).toLowerCase()];
  const handle = await fs.open(file.path);
  const { buffer } = await handle.read(Buffer.alloc(8), 0, 8, 0);
  await handle.close();
  if (!type || !type.magic.some((m) => buffer.toString('hex').startsWith(m))) fail(400, 'Only PDF, Word, JPG and PNG files are accepted. Check that the file opens on your device.');
  return { name, mime: type.mime };
}

r.post('/assignments/:code/submit', async (req, res, next) => {
  await studentAssignment(req.user, req.params.code); // before any byte is stored
  next();
}, upload, async (req, res) => {
  try {
    const a = await studentAssignment(req.user, req.params.code);
    const { name, mime } = await checkFile(req.file);
    const note = text(req.body.note, 'Note', { max: 500, required: false });
    await tx(async (db) => {
      const now = new Date();
      // Locking the enrolment row makes two uploads at the same moment wait for each other.
      await db.one('SELECT student_id FROM enrollments WHERE section_id = ? AND student_id = ? FOR UPDATE', [a.section_id, req.user.id]);
      const s = await db.one('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ? FOR UPDATE', [a.id, req.user.id]);
      const why = blockedReason(a, s);
      if (why) fail(409, why);
      let id = s?.id;
      const version = (s?.version || 0) + 1;
      if (s) await db.q("UPDATE submissions SET status = 'submitted', version = ?, submitted_at = ?, return_reason = NULL WHERE id = ?", [version, now, id]);
      else {
        id = (await db.q("INSERT INTO submissions (assignment_id, student_id, status, first_submitted_at, submitted_at) VALUES (?,?,'submitted',?,?)", [a.id, req.user.id, now, now])).insertId;
      }
      await db.q('INSERT INTO submission_files (submission_id, version, original_name, stored_name, mime, size, note, uploaded_at) VALUES (?,?,?,?,?,?,?,?)',
        [id, version, name, req.file.filename, mime, req.file.size, note, now]);
      const link = `${config.appUrl}/a/${a.link_code}`;
      await queueEmail(req.user.email, `Received: ${a.title}`, {
        heading: 'We have your assignment', lines: [`Dear ${req.user.name},`, `File: ${name}`, `Received: ${when(now)}${!s && now > a.due_at ? ' (late)' : ''}`, 'Keep this email as your receipt.'], link, linkText: 'See your submission'
      }, db);
      await queueEmail(a.teacher_email, `${version > 1 ? 'New version' : 'Submitted'}: ${a.title}, ${req.user.name}`, {
        heading: `${req.user.name} has submitted work`, lines: [`${a.title}, ${a.course_code}-${a.section_name}`, `Student ID: ${req.user.university_id || ''}`, ...(note ? [`Note: ${note}`] : [])],
        link: `${config.appUrl}/teacher/review/${a.id}/${id}`, linkText: 'Open and review'
      }, db);
    });
  } catch (err) {
    if (req.file) await fs.rm(req.file.path, { force: true });
    throw err;
  }
  res.status(201).json({ ok: true });
});
export default r;
