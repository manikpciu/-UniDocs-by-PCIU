// Every statement can run again safely, so the server applies them at each start.
const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
export const schema = [
`CREATE TABLE IF NOT EXISTS users (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  university_id VARCHAR(50) NULL UNIQUE,
  password_hash VARCHAR(100) NULL,
  role ENUM('student','teacher','admin') NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  token_version INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL
) ${T}`,
`CREATE TABLE IF NOT EXISTS user_tokens (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ${T}`,
`CREATE TABLE IF NOT EXISTS courses (
  id INT PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(20) NOT NULL UNIQUE,
  title VARCHAR(160) NOT NULL
) ${T}`,
`CREATE TABLE IF NOT EXISTS sections (
  id INT PRIMARY KEY AUTO_INCREMENT,
  course_id INT NOT NULL,
  teacher_id INT NOT NULL,
  name VARCHAR(20) NOT NULL,
  term VARCHAR(40) NOT NULL,
  join_code VARCHAR(12) NOT NULL UNIQUE,
  created_at DATETIME NOT NULL,
  UNIQUE KEY one_section (course_id, name, term),
  FOREIGN KEY (course_id) REFERENCES courses(id),
  FOREIGN KEY (teacher_id) REFERENCES users(id)
) ${T}`,
`CREATE TABLE IF NOT EXISTS enrollments (
  section_id INT NOT NULL,
  student_id INT NOT NULL,
  joined_at DATETIME NOT NULL,
  PRIMARY KEY (section_id, student_id),
  FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
) ${T}`,
`CREATE TABLE IF NOT EXISTS assignments (
  id INT PRIMARY KEY AUTO_INCREMENT,
  section_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  instructions TEXT NOT NULL,
  due_at DATETIME NOT NULL,
  allow_late TINYINT(1) NOT NULL DEFAULT 1,
  status ENUM('draft','published') NOT NULL DEFAULT 'draft',
  link_code VARCHAR(16) NOT NULL UNIQUE,
  created_at DATETIME NOT NULL,
  published_at DATETIME NULL,
  reminded_at DATETIME NULL,
  KEY due (status, due_at),
  FOREIGN KEY (section_id) REFERENCES sections(id)
) ${T}`,
`CREATE TABLE IF NOT EXISTS criteria (
  id INT PRIMARY KEY AUTO_INCREMENT,
  assignment_id INT NOT NULL,
  name VARCHAR(80) NOT NULL,
  max_marks DECIMAL(5,2) NOT NULL,
  position INT NOT NULL,
  FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE
) ${T}`,
`CREATE TABLE IF NOT EXISTS submissions (
  id INT PRIMARY KEY AUTO_INCREMENT,
  assignment_id INT NOT NULL,
  student_id INT NOT NULL,
  status ENUM('submitted','returned','accepted','marked') NOT NULL,
  version INT NOT NULL DEFAULT 1,
  first_submitted_at DATETIME NOT NULL,
  submitted_at DATETIME NOT NULL,
  returned_at DATETIME NULL,
  accepted_at DATETIME NULL,
  marked_at DATETIME NULL,
  return_reason TEXT NULL,
  comment TEXT NULL,
  UNIQUE KEY one_each (assignment_id, student_id),
  FOREIGN KEY (assignment_id) REFERENCES assignments(id),
  FOREIGN KEY (student_id) REFERENCES users(id)
) ${T}`,
`CREATE TABLE IF NOT EXISTS submission_files (
  id INT PRIMARY KEY AUTO_INCREMENT,
  submission_id INT NOT NULL,
  version INT NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(80) NOT NULL UNIQUE,
  mime VARCHAR(120) NOT NULL,
  size INT NOT NULL,
  note VARCHAR(500) NOT NULL DEFAULT '',
  uploaded_at DATETIME NOT NULL,
  UNIQUE KEY one_version (submission_id, version),
  FOREIGN KEY (submission_id) REFERENCES submissions(id)
) ${T}`,
`CREATE TABLE IF NOT EXISTS marks (
  submission_id INT NOT NULL,
  criterion_id INT NOT NULL,
  marks DECIMAL(5,2) NOT NULL,
  PRIMARY KEY (submission_id, criterion_id),
  FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE,
  FOREIGN KEY (criterion_id) REFERENCES criteria(id)
) ${T}`,
`CREATE TABLE IF NOT EXISTS emails (
  id INT PRIMARY KEY AUTO_INCREMENT,
  to_email VARCHAR(190) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  html MEDIUMTEXT NOT NULL,
  status ENUM('queued','sent','failed','skipped') NOT NULL DEFAULT 'queued',
  attempts INT NOT NULL DEFAULT 0,
  next_try_at DATETIME NOT NULL,
  error VARCHAR(500) NULL,
  created_at DATETIME NOT NULL,
  sent_at DATETIME NULL,
  KEY waiting (status, next_try_at)
) ${T}`
];
