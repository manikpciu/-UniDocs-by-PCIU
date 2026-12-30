import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './config.js';
import { loadUser, sameSiteOnly } from './auth.js';
import { HttpError } from './util.js';
import account from './routes/account.js';
import admin from './routes/admin.js';
import teacher from './routes/teacher.js';
import student from './routes/student.js';
import files from './routes/files.js';

export function createApp() {
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const app = express();
  const pub = path.join(ROOT, 'public');
  if (config.secure) app.set('trust proxy', 1); // behind one proxy that adds HTTPS
  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], fontSrc: ["'self'"],
      frameSrc: ["'self'"], objectSrc: ["'self'"], frameAncestors: ["'self'"], upgradeInsecureRequests: config.secure ? [] : null } },
    strictTransportSecurity: config.secure
  }));
  app.use(express.static(pub, { index: false }));
  app.use(cookieParser(), loadUser);
  app.use('/files', files);
  app.use('/api', sameSiteOnly, express.json({ limit: '200kb' }), (req, res, next) => { req.body ??= {}; res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api', account);
  app.use('/api/admin', admin);
  app.use('/api/teacher', teacher);
  app.use('/api/student', student);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.get(/^\/(?!.*\.\w+$).*/, (_req, res) => res.sendFile(path.join(pub, 'index.html')));
  app.use((_req, res) => res.status(404).send('Not found.'));
  app.use((err, req, res, _next) => {
    let status = err instanceof HttpError ? err.status : 500;
    let message = err.message;
    if (err instanceof multer.MulterError) {
      status = 400;
      message = err.code === 'LIMIT_FILE_SIZE' ? `The file is larger than ${config.maxFileMb} MB.` : 'The upload did not work. Try again.';
    } else if (err.type?.startsWith?.('entity.')) { status = 400; message = 'The request was not understood.'; }
    if (status === 500) { console.error(err); message = 'Something went wrong on the server. Try again in a moment.'; }
    if (res.headersSent) return res.end();
    if (req.originalUrl.startsWith('/files')) return res.status(status).type('text').send(message);
    res.status(status).json({ error: message });
  });
  return app;
}
