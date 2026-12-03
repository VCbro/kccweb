import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { migrate, one, q } from './lib/db.js';
import { requireAuth, requirePasswordFresh } from './lib/auth.js';
import { HttpError } from './lib/errors.js';
import { usingSupabase, ensureBucket } from './lib/storage.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import locationRoutes from './routes/locations.js';
import itemRoutes from './routes/items.js';
import stockRoutes from './routes/stock.js';
import fileRoutes from './routes/files.js';
import receiptRoutes from './routes/receipts.js';
import transferRoutes from './routes/transfers.js';
import cashRoutes from './routes/cash.js';
import dashboardRoutes from './routes/dashboard.js';
import reportRoutes from './routes/reports.js';
import workerRoutes from './routes/workers.js';
import settingsRoutes from './routes/settings.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);
const prod = process.env.NODE_ENV === 'production';

app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1)); // correct client IP behind Render/Vercel proxy
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'script-src': ["'self'"],
      'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:', 'blob:'],
      'connect-src': ["'self'"],
      'worker-src': ["'self'", 'blob:'],
      'frame-ancestors': ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  hsts: prod ? { maxAge: 31536000, includeSubDomains: true } : false,
}));
app.use(compression());
app.use(cookieParser());
app.use(express.json({ limit: '200kb' }));

// CSRF defence: cookies are SameSite=strict, and every state-changing API call must carry this header,
// which a cross-site HTML form cannot send.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'BuildStock') return next(new HttpError(403, 'Bad request origin', 'csrf'));
  next();
});
app.use('/api', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);

// Everything below needs a logged-in user who has set their own password.
const secured = [requireAuth, requirePasswordFresh];
app.use('/api/users', secured, userRoutes);
app.use('/api/locations', secured, locationRoutes);
app.use('/api/items', secured, itemRoutes);
app.use('/api/stock', secured, stockRoutes);
app.use('/api/files', secured, fileRoutes);
app.use('/api/receipts', secured, receiptRoutes);
app.use('/api/transfers', secured, transferRoutes);
app.use('/api/cash', secured, cashRoutes);
app.use('/api/dashboard', secured, dashboardRoutes);
app.use('/api/reports', secured, reportRoutes);
app.use('/api/workers', secured, workerRoutes);
app.use('/api/settings', secured, settingsRoutes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built React app
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, {
    index: false,
    setHeaders(res, p) {
      if (p.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
      else res.set('Cache-Control', 'no-cache');
    },
  }));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'File bahut badi hai / File too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.code === '23503') return res.status(400).json({ error: 'Galat reference (item/jagah/user) / Invalid reference' });
  if (err.code === '22P02') return res.status(400).json({ error: 'Galat input / Invalid input' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Server error' : err.message, code: err.code });
});

async function bootstrap() {
  await migrate();
  await ensureBucket();
  const count = await one("SELECT count(*)::int AS n FROM users WHERE role='super_admin'");
  if (count.n === 0) {
    const username = process.env.SUPERADMIN_USERNAME || 'owner';
    const password = process.env.SUPERADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url') + '9a';
    await q("INSERT INTO users (name, username, role, password_hash, must_change_password) VALUES ($1,$2,'super_admin',$3,true)",
      [process.env.SUPERADMIN_NAME || 'Main Admin', username, await bcrypt.hash(password, 12)]);
    console.log('\n=== First start: Super Admin created ===');
    console.log(`Username: ${username}`);
    if (!process.env.SUPERADMIN_PASSWORD) console.log(`Password: ${password}   (change it after first login)`);
    console.log('=========================================\n');
  }
  app.listen(PORT, () => console.log(`BuildStock running on http://localhost:${PORT}  (files: ${usingSupabase ? 'Supabase Storage' : 'local disk'})`));
}

bootstrap().catch((e) => { console.error(e); process.exit(1); });
