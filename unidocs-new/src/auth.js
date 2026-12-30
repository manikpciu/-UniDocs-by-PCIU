import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { config } from './config.js';
import { one, q } from './db.js';
import { fail, sha256 } from './util.js';

const COOKIE = 'unidocs';
const cookieOptions = () => ({ httpOnly: true, sameSite: 'lax', secure: config.secure, path: '/' });

export const hash = (password) => bcrypt.hash(password, 11);
// Compared when the email is unknown, so both cases take the same time.
const nobody = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 11);
export const passwordMatches = (password, stored) => bcrypt.compare(String(password || ''), stored || nobody);

export function startSession(res, user) {
  const token = jwt.sign({ id: user.id, v: user.token_version }, config.jwtSecret, { expiresIn: '7d', algorithm: 'HS256' });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: 7 * 864e5 });
}
export const endSession = (res) => res.clearCookie(COOKIE, cookieOptions());

/** Loads the user from the database at each request, so a role change or a block works at once. */
export async function loadUser(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { id, v } = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
      const user = await one('SELECT id, name, email, university_id, role, active, token_version FROM users WHERE id = ?', [id]);
      if (user?.active && user.token_version === v) req.user = user;
    } catch (err) {
      if (!(err instanceof jwt.JsonWebTokenError)) throw err;
    }
  }
  next();
}
export const allow = (...roles) => (req, _res, next) => {
  if (!req.user) fail(401, 'Please log in.');
  if (roles.length && !roles.includes(req.user.role)) fail(403, 'Your account cannot do this.');
  next();
};
/** Other sites cannot set this header, so they cannot act with a visitor's cookie. */
export function sameSiteOnly(req, _res, next) {
  if (!['GET', 'HEAD'].includes(req.method) && req.get('X-UniDocs') !== '1') fail(403, 'Open the page again and retry.');
  next();
}
export async function passwordLink(userId, hours) {
  const token = crypto.randomBytes(32).toString('hex');
  await q('INSERT INTO user_tokens (user_id, token_hash, expires_at) VALUES (?,?,?)',
    [userId, sha256(token), new Date(Date.now() + hours * 36e5)]);
  return `${config.appUrl}/password#${token}`;
}
