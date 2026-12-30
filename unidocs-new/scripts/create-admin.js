// npm run create-admin -- "Department Office" office@pciu.ac.bd
import { closeDb, initDb, q } from '../src/db.js';
import { config } from '../src/config.js';
import { passwordLink } from '../src/auth.js';
import { emailOf, isDuplicate, text } from '../src/util.js';

try {
  const name = text(process.argv[2], 'Name', { max: 120 });
  const email = emailOf(process.argv[3]);
  await initDb();
  const made = await q("INSERT INTO users (name, email, role, created_at) VALUES (?,?,'admin',?)", [name, email, new Date()]);
  console.log(`Admin account made. Start the server, then open this link within 24 hours to set the password:\n\n${await passwordLink(made.insertId, 24)}\n`);
  if (config.appUrl.includes('localhost')) console.log('The link opens on this computer only.');
} catch (err) {
  console.error(isDuplicate(err) ? 'An account with this email already exists.' : err.message);
  if (!process.argv[3]) console.error('Use it like this: npm run create-admin -- "Department Office" office@pciu.ac.bd');
  process.exitCode = 1;
}
await closeDb();
