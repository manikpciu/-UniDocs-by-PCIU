import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

const e = process.env;
export const config = {
  port: Number(e.PORT || 5000),
  appUrl: (e.APP_URL || `http://localhost:${e.PORT || 5000}`).replace(/\/+$/, ''),
  db: {
    host: e.DB_HOST || 'localhost',
    port: Number(e.DB_PORT || 3306),
    user: e.DB_USER || 'root',
    password: e.DB_PASS || '',
    database: e.DB_NAME || 'unidocs'
  },
  jwtSecret: e.JWT_SECRET || '',
  emailUser: e.EMAIL_USER || '',
  emailPass: e.EMAIL_PASS || '',
  studentDomain: (e.STUDENT_EMAIL_DOMAIN || '').trim().toLowerCase().replace(/^@/, ''),
  maxFileMb: Number(e.MAX_FILE_MB || 20),
  uploadDir: path.resolve(ROOT, e.UPLOAD_DIR || 'storage/uploads')
};
config.secure = config.appUrl.startsWith('https://');

export function requireSecret() {
  if (config.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET in .env must be at least 32 characters. See .env.example for a command that makes one.');
  }
}
