import nodemailer from 'nodemailer';
import { config } from './config.js';
import { q } from './db.js';
import { esc } from './util.js';

const B = '#27348b';
function layout({ heading, lines, highlight, link, linkText }) {
  const p = (s) => `<p style="margin:0 0 14px">${esc(s).replace(/\n/g, '<br>')}</p>`;
  return `<div style="background:#e9ebf5;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#15193a">
<div style="max-width:580px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden">
<div style="background:${B};color:#fff;padding:18px 26px"><strong style="font-size:22px">UniDocs</strong><br>Port City International University</div>
<div style="height:6px;background:#c98b5a"></div><div style="height:6px;background:#c81e26"></div>
<div style="padding:26px"><h1 style="margin:0 0 14px;font-size:26px;line-height:1.2">${esc(heading)}</h1>
${lines.map(p).join('')}
${highlight ? `<p style="margin:0 0 18px;background:#f7b32b;border-radius:10px;padding:14px 20px;font-size:32px;font-weight:bold">${esc(highlight)}</p>` : ''}
${link ? `<p style="margin:0"><a href="${esc(link)}" style="display:inline-block;background:${B};color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">${esc(linkText)}</a></p>` : ''}
</div></div></div>`;
}

/**
 * Puts an email in the queue. The queue is in the database, so a mail server that is down
 * never blocks a submission or a mark, and nothing is lost at a restart.
 */
export async function queueEmail(to, subject, content, db = { q }) {
  const now = new Date();
  await db.q('INSERT INTO emails (to_email, subject, html, next_try_at, created_at) VALUES (?,?,?,?,?)',
    [to, subject.replace(/\s+/g, ' ').slice(0, 250), layout(content), now, now]);
}

export const emailReady = () => Boolean(config.emailUser && config.emailPass);
let transport;
export function setTransport(t) { transport = t; }

let busy = false;
export async function sendQueued() {
  if (busy || !(transport || emailReady())) return;
  busy = true;
  try {
    transport ||= nodemailer.createTransport({ service: 'gmail', auth: { user: config.emailUser, pass: config.emailPass } });
    const rows = await q("SELECT * FROM emails WHERE status = 'queued' AND next_try_at <= ? ORDER BY id LIMIT 20", [new Date()]);
    for (const m of rows) {
      if (/[@.]example\.(com|org|net)$/i.test(m.to_email)) { // demo accounts
        await q("UPDATE emails SET status = 'skipped' WHERE id = ?", [m.id]);
        continue;
      }
      try {
        await transport.sendMail({ from: `"UniDocs PCIU" <${config.emailUser}>`, to: m.to_email, subject: m.subject, html: m.html });
        await q("UPDATE emails SET status = 'sent', sent_at = ?, attempts = attempts + 1, error = NULL, html = '' WHERE id = ?", [new Date(), m.id]);
      } catch (err) {
        const attempts = m.attempts + 1;
        await q('UPDATE emails SET status = ?, attempts = ?, next_try_at = ?, error = ? WHERE id = ?',
          [attempts >= 6 ? 'failed' : 'queued', attempts, new Date(Date.now() + 2 ** attempts * 60e3), String(err.message).slice(0, 500), m.id]);
      }
    }
  } finally { busy = false; }
}
