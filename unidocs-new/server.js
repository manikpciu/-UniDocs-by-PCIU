import { config, requireSecret } from './src/config.js';
import { initDb } from './src/db.js';
import { createApp } from './src/app.js';
import { emailReady, sendQueued } from './src/mail.js';
import { sendReminders } from './src/reminders.js';

try {
  requireSecret();
  await initDb();
} catch (err) {
  console.error(`UniDocs could not start: ${err.message || err.code}`);
  if (err.code === 'ECONNREFUSED') console.error('Is MySQL running? In XAMPP, press Start next to MySQL.');
  process.exit(1);
}
const every = (ms, job) => setInterval(() => job().catch((err) => console.error(err)), ms);
every(10e3, sendQueued);
every(10 * 60e3, sendReminders);
sendReminders().catch((err) => console.error(err));

createApp().listen(config.port, (err) => {
  if (err) { console.error(`UniDocs could not start: ${err.message}`); process.exit(1); }
  console.log(`UniDocs is running: ${config.appUrl}`);
  if (!emailReady()) console.log('Email is off: set EMAIL_USER and EMAIL_PASS in .env. Emails wait in the queue until then.');
});
