import { Router } from 'express';
import path from 'node:path';
import { config } from '../config.js';
import { one } from '../db.js';
import { allow } from '../auth.js';
import { fail, idOf } from '../util.js';

const r = Router();
/** Only the student who uploaded the file and the teacher of that section can open it. */
r.get('/:id', allow('student', 'teacher'), async (req, res) => {
  const f = await one(`SELECT f.original_name, f.stored_name, f.mime FROM submission_files f JOIN submissions x ON x.id = f.submission_id
    JOIN assignments a ON a.id = x.assignment_id JOIN sections s ON s.id = a.section_id
    WHERE f.id = ? AND ((? = 'student' AND x.student_id = ?) OR (? = 'teacher' AND s.teacher_id = ?))`,
  [idOf(req.params.id), req.user.role, req.user.id, req.user.role, req.user.id]);
  if (!f) fail(404, 'This file was not found.');
  const inline = req.query.view === '1' && /^(application\/pdf|image\/(png|jpeg))$/.test(f.mime);
  res.attachment(f.original_name);
  if (inline) res.set('Content-Disposition', res.get('Content-Disposition').replace(/^attachment/, 'inline'));
  res.type(f.mime);
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  await new Promise((resolve, reject) => res.sendFile(path.join(config.uploadDir, f.stored_name), { dotfiles: 'allow', cacheControl: false }, (e) => (e && !res.headersSent ? reject(e) : resolve())));
});
export default r;
