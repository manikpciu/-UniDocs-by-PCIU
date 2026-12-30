import { Router } from 'express';
import writeXlsxFile from 'write-excel-file/node';
import { config } from '../config.js';
import { one, q, tx } from '../db.js';
import { allow } from '../auth.js';
import { queueEmail } from '../mail.js';
import { criteriaOf, describe, submissionDetail, teacherAssignment, teacherSection, total } from '../work.js';
import { code, dhakaToDate, fail, idOf, isDuplicate, text, when } from '../util.js';

const r = Router();
r.use(allow('teacher'));

const COUNTS = `(SELECT COUNT(*) FROM enrollments e WHERE e.section_id = a.section_id) AS students,
  (SELECT COUNT(*) FROM submissions x WHERE x.assignment_id = a.id AND x.status <> 'returned') AS submitted,
  (SELECT COUNT(*) FROM submissions x WHERE x.assignment_id = a.id AND x.status IN ('submitted','accepted')) AS toReview,
  (SELECT COUNT(*) FROM submissions x WHERE x.assignment_id = a.id AND x.status = 'marked') AS marked`;
const listAssignments = async (where, params) =>
  (await q(`SELECT a.*, s.name AS section_name, s.term, c.code AS course_code, c.title AS course_title, ${COUNTS}
    FROM assignments a JOIN sections s ON s.id = a.section_id JOIN courses c ON c.id = s.course_id WHERE ${where} ORDER BY a.due_at DESC`, params))
    .map((a) => ({ ...describe(a), students: a.students, submitted: a.submitted, toReview: a.toReview, marked: a.marked }));

r.get('/home', async (req, res) => {
  const sections = await q(`SELECT s.id, s.name, s.term, s.join_code AS joinCode, c.code AS courseCode, c.title AS course,
      (SELECT COUNT(*) FROM enrollments e WHERE e.section_id = s.id) AS students
    FROM sections s JOIN courses c ON c.id = s.course_id WHERE s.teacher_id = ? ORDER BY s.created_at DESC, s.id DESC`, [req.user.id]);
  const latest = await q(`SELECT x.id, u.name AS student, a.id AS assignmentId, a.title, CONCAT(c.code,'-',s.name) AS section, x.submitted_at AS submittedAt, x.status
    FROM submissions x JOIN assignments a ON a.id = x.assignment_id JOIN sections s ON s.id = a.section_id JOIN courses c ON c.id = s.course_id JOIN users u ON u.id = x.student_id
    WHERE s.teacher_id = ? AND x.status IN ('submitted','accepted') ORDER BY x.submitted_at DESC LIMIT 8`, [req.user.id]);
  res.json({ sections, assignments: await listAssignments('s.teacher_id = ?', [req.user.id]), latest });
});
r.get('/courses', async (_req, res) => res.json({ courses: await q('SELECT id, code, title FROM courses ORDER BY code') }));

r.post('/sections', async (req, res) => {
  const name = text(req.body.name, 'Section', { max: 20 }).toUpperCase();
  const term = text(req.body.term, 'Semester', { max: 40 });
  const course = await one('SELECT id, code FROM courses WHERE id = ?', [Number(req.body.courseId) || 0]);
  if (!course) fail(400, 'Choose a course.');
  if (await one('SELECT id FROM sections WHERE course_id = ? AND name = ? AND term = ?', [course.id, name, term])) fail(409, 'This section already exists for that semester.');
  for (let i = 0; ; i++) {
    try {
      const made = await q('INSERT INTO sections (course_id, teacher_id, name, term, join_code, created_at) VALUES (?,?,?,?,?,?)',
        [course.id, req.user.id, name, term, code(7), new Date()]);
      return res.status(201).json({ id: made.insertId });
    } catch (err) {
      if (!isDuplicate(err) || i === 4) throw err;
    }
  }
});

r.get('/sections/:id', async (req, res) => {
  const s = await teacherSection(req.user, req.params.id);
  const students = await q(`SELECT u.id, u.name, u.email, u.university_id AS universityId, e.joined_at AS joinedAt
    FROM enrollments e JOIN users u ON u.id = e.student_id WHERE e.section_id = ? ORDER BY u.university_id`, [s.id]);
  res.json({ section: { id: s.id, name: `${s.course_code}-${s.name}`, course: s.course_title, term: s.term, joinCode: s.join_code }, students,
    assignments: await listAssignments('a.section_id = ?', [s.id]) });
});

r.delete('/sections/:id/students/:student', async (req, res) => {
  const s = await teacherSection(req.user, req.params.id);
  const student = idOf(req.params.student);
  const has = await one('SELECT x.id FROM submissions x JOIN assignments a ON a.id = x.assignment_id WHERE a.section_id = ? AND x.student_id = ? LIMIT 1', [s.id, student]);
  if (has) fail(409, 'This student has already submitted work here, so they stay in the section.');
  await q('DELETE FROM enrollments WHERE section_id = ? AND student_id = ?', [s.id, student]);
  res.json({ ok: true });
});

function readAssignment(body) {
  return { title: text(body.title, 'Title'), instructions: text(body.instructions, 'Instructions', { max: 10000 }), dueAt: dhakaToDate(body.due), allowLate: body.allowLate ? 1 : 0 };
}
function readCriteria(list) {
  if (!Array.isArray(list) || !list.length || list.length > 10) fail(400, 'Add between 1 and 10 marking criteria.');
  return list.map((c) => {
    const max = Number(c?.max);
    if (!(max > 0 && max <= 100)) fail(400, 'Marks for each criterion must be between 1 and 100.');
    return { name: text(c.name, 'Criterion', { max: 80 }), max: Math.round(max * 100) / 100 };
  });
}
async function insertCriteria(db, id, criteria) {
  for (const [i, c] of criteria.entries()) await db.q('INSERT INTO criteria (assignment_id, name, max_marks, position) VALUES (?,?,?,?)', [id, c.name, c.max, i]);
}
const activeStudents = (sectionId) => q('SELECT u.name, u.email FROM enrollments e JOIN users u ON u.id = e.student_id WHERE e.section_id = ? AND u.active = 1', [sectionId]);
const linkOf = (a) => `${config.appUrl}/a/${a.link_code}`;

r.post('/assignments', async (req, res) => {
  const section = await teacherSection(req.user, Number(req.body.sectionId) || 0);
  const a = readAssignment(req.body);
  const criteria = readCriteria(req.body.criteria);
  const id = await tx(async (db) => {
    const made = await db.q('INSERT INTO assignments (section_id, title, instructions, due_at, allow_late, link_code, created_at) VALUES (?,?,?,?,?,?,?)',
      [section.id, a.title, a.instructions, a.dueAt, a.allowLate, code(10), new Date()]);
    await insertCriteria(db, made.insertId, criteria);
    return made.insertId;
  });
  if (req.body.publish) await publish(await teacherAssignment(req.user, id));
  res.status(201).json({ id });
});

async function publish(a) {
  if (a.due_at <= new Date()) fail(400, 'The deadline has passed. Choose a later one, then publish.');
  const now = new Date();
  // When less than a day is left, the publishing email is reminder enough.
  const done = await q("UPDATE assignments SET status = 'published', published_at = ?, reminded_at = ? WHERE id = ? AND status = 'draft'",
    [now, a.due_at - now < 864e5 ? now : null, a.id]);
  if (!done.affectedRows) return;
  for (const s of await activeStudents(a.section_id)) {
    await queueEmail(s.email, `New assignment: ${a.title}`, {
      heading: a.title, lines: [`Dear ${s.name},`, `${a.teacher_name} has given a new assignment to ${a.course_code}-${a.section_name}.`, `Deadline: ${when(a.due_at)}`],
      link: linkOf(a), linkText: 'Open and submit'
    });
  }
}
r.post('/assignments/:id/publish', async (req, res) => {
  await publish(await teacherAssignment(req.user, req.params.id));
  res.json({ ok: true });
});

r.put('/assignments/:id', async (req, res) => {
  const old = await teacherAssignment(req.user, req.params.id);
  const a = readAssignment(req.body);
  const criteria = req.body.criteria ? readCriteria(req.body.criteria) : null;
  const moved = +a.dueAt !== +old.due_at;
  if (old.status === 'published' && moved && a.dueAt <= new Date()) fail(400, 'Choose a deadline in the future.');
  await tx(async (db) => {
    await db.one('SELECT id FROM assignments WHERE id = ? FOR UPDATE', [old.id]);
    await db.q('UPDATE assignments SET title = ?, instructions = ?, due_at = ?, allow_late = ?, reminded_at = ? WHERE id = ?',
      [a.title, a.instructions, a.dueAt, a.allowLate, moved ? null : old.reminded_at, old.id]);
    if (criteria) {
      const was = await db.q('SELECT name, max_marks AS max FROM criteria WHERE assignment_id = ? ORDER BY position', [old.id]);
      if (JSON.stringify(was.map((c) => [c.name, c.max])) !== JSON.stringify(criteria.map((c) => [c.name, c.max]))) {
        const marked = await db.one('SELECT m.submission_id FROM marks m JOIN criteria c ON c.id = m.criterion_id WHERE c.assignment_id = ? LIMIT 1', [old.id]);
        if (marked) fail(409, 'Marking has started, so the criteria can no longer change.');
        await db.q('DELETE FROM criteria WHERE assignment_id = ?', [old.id]);
        await insertCriteria(db, old.id, criteria);
      }
    }
  });
  if (old.status === 'published' && moved) {
    for (const s of await activeStudents(old.section_id)) {
      await queueEmail(s.email, `New deadline: ${a.title}`, {
        heading: 'The deadline has changed', lines: [`Dear ${s.name},`, `${a.title} now closes on ${when(a.dueAt)}.`], link: linkOf(old), linkText: 'Open assignment'
      });
    }
  }
  res.json({ ok: true });
});

r.delete('/assignments/:id', async (req, res) => {
  const a = await teacherAssignment(req.user, req.params.id);
  if (a.status !== 'draft') fail(409, 'Only a draft can be deleted.');
  await q("DELETE FROM assignments WHERE id = ? AND status = 'draft'", [a.id]);
  res.json({ ok: true });
});

async function roster(a) {
  const rows = await q(`SELECT u.id AS studentId, u.name, u.university_id AS universityId, x.id, x.status, x.version, x.first_submitted_at AS firstSubmittedAt, x.submitted_at AS submittedAt, x.comment
    FROM enrollments e JOIN users u ON u.id = e.student_id LEFT JOIN submissions x ON x.assignment_id = ? AND x.student_id = u.id
    WHERE e.section_id = ? ORDER BY u.university_id`, [a.id, a.section_id]);
  const marks = await q('SELECT m.* FROM marks m JOIN submissions x ON x.id = m.submission_id WHERE x.assignment_id = ?', [a.id]);
  return rows.map((s) => {
    const own = s.status === 'marked' ? marks.filter((m) => m.submission_id === s.id) : [];
    return { ...s, status: s.status || 'missing', lateMinutes: s.firstSubmittedAt ? Math.max(0, Math.floor((s.firstSubmittedAt - a.due_at) / 60e3)) : 0,
      marks: Object.fromEntries(own.map((m) => [m.criterion_id, m.marks])), total: s.status === 'marked' ? total(own, 'marks') : null };
  });
}
r.get('/assignments/:id', async (req, res) => {
  const a = await teacherAssignment(req.user, req.params.id);
  res.json({ assignment: describe(a), link: linkOf(a), criteria: await criteriaOf(a.id), students: await roster(a) });
});

r.get('/assignments/:id/marks.xlsx', async (req, res) => {
  const a = await teacherAssignment(req.user, req.params.id);
  const criteria = await criteriaOf(a.id);
  const label = { missing: 'Not submitted', submitted: 'To review', accepted: 'To mark', returned: 'Returned', marked: 'Marked' };
  const head = (value) => ({ value, fontWeight: 'bold', backgroundColor: '#DFE2F5' });
  const str = (value) => ({ value: value || '', type: String });
  const num = (value) => (value == null ? null : { value: Number(value), type: Number });
  const data = [
    [{ value: a.title, fontWeight: 'bold', fontSize: 14 }],
    [str(`${a.course_code}-${a.section_name}, ${a.course_title}, ${a.term}`)],
    [],
    ['ID', 'Name', ...criteria.map((c) => `${c.name} (${c.max_marks})`), `Total (${total(criteria, 'max_marks')})`, 'Status', 'Late', 'Comment'].map(head),
    ...(await roster(a)).map((s) => [str(s.universityId), str(s.name), ...criteria.map((c) => num(s.marks[c.id])), num(s.total), str(label[s.status]), str(s.lateMinutes ? 'Late' : ''), str(s.comment)])
  ];
  const buffer = await writeXlsxFile(data, { columns: [{ width: 18 }, { width: 28 }, ...criteria.map(() => ({ width: 18 })), { width: 12 }, { width: 15 }, { width: 8 }, { width: 50 }], sheet: 'Marks' }).toBuffer();
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.attachment(`marks-${a.course_code}-${a.section_name}-${a.id}.xlsx`.replace(/[^\w.-]+/g, '_'));
  res.send(buffer);
});

async function ownSubmission(user, id) {
  const s = await one(`SELECT x.*, u.name AS student_name, u.email AS student_email, u.university_id FROM submissions x
    JOIN assignments a ON a.id = x.assignment_id JOIN sections s ON s.id = a.section_id JOIN users u ON u.id = x.student_id
    WHERE x.id = ? AND s.teacher_id = ?`, [idOf(id), user.id]);
  return s || fail(404, 'This submission was not found.');
}
r.get('/submissions/:id', async (req, res) => {
  const s = await ownSubmission(req.user, req.params.id);
  res.json({ submission: { ...(await submissionDetail(s)), student: s.student_name, universityId: s.university_id } });
});

/** Changes a submission only if it is still the version and in a state the teacher was looking at. */
async function change(req, from, sql, params, after) {
  const s = await ownSubmission(req.user, req.params.id);
  const a = await teacherAssignment(req.user, s.assignment_id);
  await tx(async (db) => {
    const now = await db.one('SELECT status, version FROM submissions WHERE id = ? FOR UPDATE', [s.id]);
    if (now.version !== Number(req.body.version)) fail(409, 'The student has uploaded a newer file. Open it again before you decide.');
    if (!from.includes(now.status)) fail(409, 'This submission has already moved on. Open it again to see where it stands.');
    await db.q(`UPDATE submissions SET ${sql} WHERE id = ?`, [...params, s.id]);
    await after?.(db, s, a, now);
  });
}
r.post('/submissions/:id/accept', async (req, res) => {
  await change(req, ['submitted'], "status = 'accepted', accepted_at = ?", [new Date()], (db, s, a) =>
    queueEmail(s.student_email, `Accepted: ${a.title}`, {
      heading: 'Your assignment is accepted', lines: [`Dear ${s.student_name},`, `${a.teacher_name} has accepted your work for ${a.title}. You will get another email when it is marked.`],
      link: linkOf(a), linkText: 'See your submission'
    }, db));
  res.json({ ok: true });
});
r.post('/submissions/:id/return', async (req, res) => {
  const reason = text(req.body.reason, 'A reason', { max: 2000 });
  await change(req, ['submitted', 'accepted'], "status = 'returned', returned_at = ?, accepted_at = NULL, return_reason = ?", [new Date(), reason], (db, s, a) =>
    queueEmail(s.student_email, `Please submit again: ${a.title}`, {
      heading: 'Your assignment was returned', lines: [`Dear ${s.student_name},`, `${a.teacher_name} has returned your work for ${a.title}:`, reason, 'Correct it and upload the new file.'],
      link: linkOf(a), linkText: 'Submit again'
    }, db));
  res.json({ ok: true });
});
r.post('/submissions/:id/marks', async (req, res) => {
  const comment = text(req.body.comment, 'Comment', { max: 5000, required: false });
  const given = req.body.marks || {};
  await change(req, ['accepted', 'marked'], "status = 'marked', marked_at = ?, comment = ?", [new Date(), comment], async (db, s, a, was) => {
    const criteria = await criteriaOf(a.id);
    const rows = criteria.map((c) => {
      const raw = given[c.id];
      const n = raw === '' || raw == null ? NaN : Number(raw);
      if (!(n >= 0 && n <= c.max_marks)) fail(400, `${c.name} must be between 0 and ${c.max_marks}.`);
      return { id: c.id, marks: Math.round(n * 100) / 100 };
    });
    await db.q('DELETE FROM marks WHERE submission_id = ?', [s.id]);
    for (const m of rows) await db.q('INSERT INTO marks (submission_id, criterion_id, marks) VALUES (?,?,?)', [s.id, m.id, m.marks]);
    const again = was.status === 'marked';
    await queueEmail(s.student_email, `${again ? 'Marks changed' : 'Your marks'}: ${a.title}`, {
      heading: again ? 'Your marks have changed' : 'Your marks are ready',
      lines: [`Dear ${s.student_name},`, `${a.teacher_name} has marked ${a.title} for ${a.course_code}-${a.section_name}.`, ...(comment ? [`Comment: ${comment}`] : [])],
      highlight: `${total(rows, 'marks')} / ${total(criteria, 'max_marks')}`, link: linkOf(a), linkText: 'See details'
    }, db);
  });
  res.json({ ok: true });
});
export default r;
