// npm run setup: asks for the Gmail account, checks it, writes .env and makes the first admin.
// Nothing typed here leaves this computer except to sign in to Gmail.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import { config, ROOT } from '../src/config.js';

const FILE = path.join(ROOT, '.env');
const read = (file) => (fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {});
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
let hidden = false;
const write = rl._writeToOutput?.bind(rl);
rl._writeToOutput = (s) => { if (!hidden) write(s); };
async function ask(question, { secret = false, fallback = '' } = {}) {
  process.stdout.write(`${question}${fallback ? ` [${fallback}]` : ''}: `);
  hidden = secret;
  const { value, done } = await lines.next();
  hidden = false;
  if (secret) process.stdout.write('\n');
  if (done) throw new Error('Setup was closed before it finished. Nothing was saved.');
  return value.trim() || fallback;
}
const line = (key, value) => `${key}=${/^[\w@.:/+-]*$/.test(value) ? value : value.includes("'") ? `"${value}"` : `'${value}'`}`;
const mask = (email) => email.replace(/^(.{2}).*(@.*)$/, '$1***$2');

async function works(user, pass) {
  process.stdout.write('Checking Gmail... ');
  const t = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  try {
    await t.verify();
    await t.sendMail({ from: `"UniDocs PCIU" <${user}>`, to: user, subject: 'UniDocs email works', text: 'UniDocs can now send email from this account.' });
    console.log(`it works. A test email is on its way to ${mask(user)}.`);
    return true;
  } catch (err) {
    console.log('it did not work.');
    console.log(err.code === 'EAUTH' ? 'Gmail refused this address and App Password.' : `Gmail could not be reached (${err.code || err.message}). Check the internet connection.`);
    return false;
  }
}

async function gmail(now) {
  const old = read(path.join(ROOT, '../backend/.env'));
  for (const [where, e] of [['UniDocs', now], ['the old project', old]]) {
    if (!e.EMAIL_USER || !e.EMAIL_PASS) continue;
    const yes = await ask(`Use the Gmail account saved in ${where}, ${mask(e.EMAIL_USER)}? (y/n)`, { fallback: 'y' });
    if (/^y/i.test(yes) && await works(e.EMAIL_USER, e.EMAIL_PASS)) return [e.EMAIL_USER, e.EMAIL_PASS];
  }
  console.log('\nMake an App Password at https://myaccount.google.com/apppasswords (2-Step Verification must be on).');
  for (;;) {
    const user = await ask('Gmail address, or press Enter to go on without email');
    if (!user) return ['', ''];
    const pass = (await ask('App Password, 16 letters (it stays hidden)', { secret: true })).replace(/\s+/g, '');
    if (pass && await works(user, pass)) return [user, pass];
  }
}

try {
  console.log('UniDocs setup\n');
  const now = read(FILE);
  const { db } = config;
  const [user, pass] = await gmail(now);
  const values = { ...now, PORT: String(config.port), APP_URL: config.appUrl, DB_HOST: db.host, DB_PORT: String(db.port), DB_USER: db.user, DB_PASS: db.password, DB_NAME: db.database,
    JWT_SECRET: now.JWT_SECRET?.length >= 32 ? now.JWT_SECRET : crypto.randomBytes(48).toString('hex'), EMAIL_USER: user, EMAIL_PASS: pass };
  fs.writeFileSync(FILE, `# Made by npm run setup. Never upload this file.\n${Object.entries(values).map(([k, v]) => line(k, v)).join('\n')}\n`, { mode: 0o600 });
  console.log('Settings are saved.\n');

  const { closeDb, initDb, one, q } = await import('../src/db.js');
  const { passwordLink } = await import('../src/auth.js');
  const { emailOf, text } = await import('../src/util.js');
  await initDb();
  if (await one("SELECT id FROM users WHERE role = 'admin' LIMIT 1")) console.log('An admin account already exists.');
  else {
    const name = text(await ask('Name of the first admin', { fallback: 'Department Office' }), 'Name', { max: 120 });
    let email;
    while (!email) {
      try { email = emailOf(await ask('Email of the first admin', { fallback: user })); } catch (err) { if (!err.status) throw err; console.log(err.message); }
    }
    const made = await q("INSERT INTO users (name, email, role, created_at) VALUES (?,?,'admin',?)", [name, email, new Date()]);
    console.log(`\nStart UniDocs, then open this link within 24 hours to set the admin password:\n\n${await passwordLink(made.insertId, 24)}\n`);
  }
  await closeDb();
  console.log('Setup is finished.');
} catch (err) {
  console.error(`\n${err.code === 'ECONNREFUSED' ? 'The database is not running. Start it, then run setup again.' : err.message || err.code}`);
  process.exitCode = 1;
}
rl.close();
