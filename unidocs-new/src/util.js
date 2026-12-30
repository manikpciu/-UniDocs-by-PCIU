import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

export function text(value, label, { max = 200, required = true } = {}) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (required && !s) fail(400, `${label} is required.`);
  if (s.length > max) fail(400, `${label} is too long (${max} characters at most).`);
  return s;
}
export function emailOf(value) {
  const s = text(value, 'Email', { max: 190 }).toLowerCase();
  if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(s)) fail(400, 'Enter a valid email address.');
  return s;
}
export function passwordOf(value) {
  const s = typeof value === 'string' ? value : '';
  if (s.length < 8) fail(400, 'The password needs at least 8 characters.');
  if (Buffer.byteLength(s) > 72) fail(400, 'The password is too long.');
  return s;
}
export function idOf(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) fail(404, 'Not found.');
  return n;
}
/** Letters and digits that are hard to mix up when read aloud or copied by hand. */
export function code(length) {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length }, () => abc[crypto.randomInt(abc.length)]).join('');
}
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const isDuplicate = (err) => err?.code === 'ER_DUP_ENTRY';

// Bangladesh is UTC+6 all year. The database holds UTC.
export function dhakaToDate(local) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local || '')) fail(400, 'Choose a deadline.');
  const d = new Date(`${local}:00+06:00`);
  if (Number.isNaN(d.getTime())) fail(400, 'Choose a deadline.');
  return d;
}
export const when = (d) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true
}).format(d);
