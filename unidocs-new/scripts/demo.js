// npm run demo: sample accounts and work for trying the site. Uses its own database, unidocs_demo.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, ROOT } from '../src/config.js';
config.db.database = 'unidocs_demo';
config.uploadDir = path.join(ROOT, 'storage/demo');
const { initDb, one, q } = await import('../src/db.js');
const { hash } = await import('../src/auth.js');
const { createApp } = await import('../src/app.js');
const { sendQueued } = await import('../src/mail.js');

function pdf(lines) {
  const body = `BT /F1 20 Tf 60 760 Td (${lines[0]}) Tj /F1 12 Tf ${lines.slice(1).map((l) => `0 -26 Td (${l.replace(/[()\\]/g, '\\$&')}) Tj`).join(' ')} ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const at = [];
  objects.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  return `${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
}
async function seed() {
  const now = Date.now(); const at = (days) => new Date(now + days * 864e5);
  const pass = await hash('demo-1234');
  const user = async (name, email, role, uid = null) => (await q('INSERT INTO users (name, email, role, university_id, password_hash, created_at) VALUES (?,?,?,?,?,?)', [name, `${email}@example.com`, role, uid, pass, at(-30)])).insertId;
  await user('Department Office', 'admin', 'admin');
  const teacher = await user('Nusrat Jahan', 'teacher', 'teacher');
  const names = ['Rafi Ahmed', 'Sumaiya Akter', 'Tanvir Hasan', 'Tasnim Akter', 'Shuvo Das', 'Farhana Yasmin', 'Mehedi Hasan', 'Jannatul Ferdous'];
  const students = [];
  for (const [i, n] of names.entries()) students.push({ id: await user(n, i ? `student${i + 1}` : 'student', 'student', `CSE-${101 + i}`), name: n });
  const course = async (c, t) => (await q('INSERT INTO courses (code, title) VALUES (?,?)', [c, t])).insertId;
  await course('CSE 101', 'Introduction to Programming');
  const ds = await course('CSE 201', 'Data Structures'); const se = await course('CSE 301', 'Software Engineering'); await course('CSE 401', 'Machine Learning');
  const section = async (c, name, joinCode) => {
    const id = (await q("INSERT INTO sections (course_id, teacher_id, name, term, join_code, created_at) VALUES (?,?,?,'Demo semester',?,?)", [c, teacher, name, joinCode, at(-30)])).insertId;
    for (const s of students) await q('INSERT INTO enrollments VALUES (?,?,?)', [id, s.id, at(-29)]);
    return id;
  };
  const a1 = await section(ds, 'A', 'DEMO201'); const a2 = await section(se, 'A', 'DEMO301');
  const work = async (sec, title, text, due) => {
    const id = (await q("INSERT INTO assignments (section_id, title, instructions, due_at, status, link_code, created_at, published_at, reminded_at) VALUES (?,?,?,?,'published',?,?,?,?)", [sec, title, text, at(due), crypto.randomBytes(5).toString('hex'), at(-10), at(-10), at(-1)])).insertId;
    const c = [];
    for (const [i, [n, m]] of [['Content', 10], ['Presentation', 5], ['References', 5]].entries()) c.push((await q('INSERT INTO criteria (assignment_id, name, max_marks, position) VALUES (?,?,?,?)', [id, n, m, i])).insertId);
    return { id, c };
  };
  const submit = async (a, s, status, days, marks, comment) => {
    const id = (await q('INSERT INTO submissions (assignment_id, student_id, status, first_submitted_at, submitted_at, accepted_at, marked_at, comment) VALUES (?,?,?,?,?,?,?,?)', [a.id, s.id, status, at(days), at(days), status === 'submitted' ? null : at(days + 0.3), marks ? at(days + 1) : null, comment || null])).insertId;
    const name = `${crypto.randomUUID()}.upload`;
    const bytes = pdf(['Sample assignment', `Submitted by ${s.name}`, 'This page stands in for the student work.', 'A node keeps a value and a pointer to the next node.', 'Insert at the head costs O(1).']);
    await fs.writeFile(path.join(config.uploadDir, name), bytes);
    await q("INSERT INTO submission_files (submission_id, version, original_name, stored_name, mime, size, uploaded_at) VALUES (?,1,?,?,'application/pdf',?,?)", [id, `${s.name.split(' ')[0].toLowerCase()}-assignment.pdf`, name, bytes.length, at(days)]);
    for (const [i, m] of (marks || []).entries()) await q('INSERT INTO marks VALUES (?,?,?)', [id, a.c[i], m]);
  };
  const stack = await work(a1, 'Stack and queue', 'Implement a stack and a queue. Compare the array version with the linked version.', -5);
  const M = [[9, 4, 4], [8, 4, 4], [7, 3, 3], [9, 5, 4], [6, 4, 3]];
  for (const [i, m] of M.entries()) await submit(stack, students[i], 'marked', i === 4 ? -4.5 : -7, m, 'Good use of diagrams. Compare both versions in more detail next time.');
  await submit(stack, students[5], 'submitted', -6);
  const list = await work(a1, 'Linked list implementation', 'Implement a singly linked list with insert, delete and search. Explain the time complexity of each operation and include sample output.', 8);
  for (const i of [1, 2, 3]) await submit(list, students[i], i === 3 ? 'accepted' : 'submitted', -i / 4);
  const srs = await work(a2, 'SRS document', 'Write the software requirements specification for your project.', 5);
  await submit(srs, students[4], 'submitted', -0.1);
}
if (config.jwtSecret.length < 32) config.jwtSecret = crypto.randomBytes(32).toString('hex');
await initDb();
await fs.mkdir(config.uploadDir, { recursive: true });
if (!(await one('SELECT id FROM users LIMIT 1'))) await seed();
setInterval(() => sendQueued().catch(() => {}), 10e3);
createApp().listen(config.port, '127.0.0.1', () => console.log(`Demo is running: http://localhost:${config.port}
  admin@example.com, teacher@example.com, student@example.com
  password for all: demo-1234
This demo opens on this computer only and keeps its data in a separate database, unidocs_demo.`));
