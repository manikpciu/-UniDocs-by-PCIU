import { config } from './config.js';
import { q } from './db.js';
import { queueEmail } from './mail.js';
import { when } from './util.js';

/** One email, in the last 24 hours, to students who have nothing with the teacher yet. */
export async function sendReminders(now = new Date()) {
  const due = await q(`SELECT a.id, a.title, a.due_at, a.link_code, a.section_id FROM assignments a
    WHERE a.status = 'published' AND a.reminded_at IS NULL AND a.due_at > ? AND a.due_at <= ?`, [now, new Date(+now + 864e5)]);
  for (const a of due) {
    const claimed = await q('UPDATE assignments SET reminded_at = ? WHERE id = ? AND reminded_at IS NULL', [now, a.id]);
    if (!claimed.affectedRows) continue;
    const students = await q(`SELECT u.name, u.email FROM enrollments e JOIN users u ON u.id = e.student_id AND u.active = 1
      LEFT JOIN submissions s ON s.assignment_id = ? AND s.student_id = u.id
      WHERE e.section_id = ? AND (s.id IS NULL OR s.status = 'returned')`, [a.id, a.section_id]);
    for (const s of students) {
      await queueEmail(s.email, `Due soon: ${a.title}`, {
        heading: 'Your assignment is due soon', lines: [`Dear ${s.name},`, `${a.title} closes on ${when(a.due_at)}. We have not received your work yet.`],
        link: `${config.appUrl}/a/${a.link_code}`, linkText: 'Submit now'
      });
    }
  }
}
