// Shapes and rules that teacher, student and file routes share.
import { one, q } from './db.js';
import { fail, idOf } from './util.js';

export const total = (rows, key) => Math.round(rows.reduce((n, r) => n + Number(r[key]), 0) * 100) / 100;

export const criteriaOf = (assignmentId) =>
  q('SELECT id, name, max_marks FROM criteria WHERE assignment_id = ? ORDER BY position', [assignmentId]);

const SELECT_ASSIGNMENT = `SELECT a.*, s.name AS section_name, s.term, s.teacher_id, c.code AS course_code, c.title AS course_title, t.name AS teacher_name, t.email AS teacher_email
  FROM assignments a JOIN sections s ON s.id = a.section_id JOIN courses c ON c.id = s.course_id JOIN users t ON t.id = s.teacher_id`;

export const describe = (a) => ({
  id: a.id, title: a.title, instructions: a.instructions, dueAt: a.due_at, allowLate: Boolean(a.allow_late),
  status: a.status, linkCode: a.link_code, sectionId: a.section_id, section: `${a.course_code}-${a.section_name}`,
  course: a.course_title, term: a.term, teacher: a.teacher_name
});

export async function teacherAssignment(user, id) {
  const a = await one(`${SELECT_ASSIGNMENT} WHERE a.id = ? AND s.teacher_id = ?`, [idOf(id), user.id]);
  return a || fail(404, 'This assignment was not found in your sections.');
}
export async function teacherSection(user, id) {
  const s = await one(`SELECT s.*, c.code AS course_code, c.title AS course_title FROM sections s JOIN courses c ON c.id = s.course_id
    WHERE s.id = ? AND s.teacher_id = ?`, [idOf(id), user.id]);
  return s || fail(404, 'This section was not found.');
}
export async function studentAssignment(user, linkCode) {
  const a = await one(`${SELECT_ASSIGNMENT} WHERE a.link_code = ? AND a.status = 'published'`, [String(linkCode)]);
  if (!a) fail(404, 'This link does not lead to an open assignment. Ask your teacher for the link.');
  const member = await one('SELECT 1 AS yes FROM enrollments WHERE section_id = ? AND student_id = ?', [a.section_id, user.id]);
  if (!member) fail(403, `This assignment is for ${a.course_code}-${a.section_name}. Join that section first with the code from your teacher.`);
  return a;
}
export async function submissionDetail(s) {
  const files = await q('SELECT id, version, original_name AS name, mime, size, note, uploaded_at AS uploadedAt FROM submission_files WHERE submission_id = ? ORDER BY version DESC', [s.id]);
  const marks = await q('SELECT criterion_id AS criterionId, marks FROM marks WHERE submission_id = ?', [s.id]);
  return {
    id: s.id, status: s.status, version: s.version, firstSubmittedAt: s.first_submitted_at, submittedAt: s.submitted_at,
    returnedAt: s.returned_at, acceptedAt: s.accepted_at, markedAt: s.marked_at, returnReason: s.return_reason,
    comment: s.comment, files, marks, total: s.status === 'marked' ? total(marks, 'marks') : null
  };
}
