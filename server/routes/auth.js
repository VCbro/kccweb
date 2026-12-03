import { Router } from 'express';
import { getSettings } from '../lib/settings.js';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { one, q, many } from '../lib/db.js';
import { ah, parse, HttpError, bad } from '../lib/errors.js';
import { issueSession, clearSession, requireAuth } from '../lib/auth.js';
import { audit } from '../lib/audit.js';

const r = Router();
const MAX_FAILS = 5;
const LOCK_MIN = 15;
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', 12);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Bahut zyada koshish. 15 minute baad try karein / Too many attempts' },
});

export const passwordRule = z
  .string()
  .min(8, 'Kam se kam 8 akshar / at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Ek letter zaroori / needs a letter')
  .regex(/[0-9]/, 'Ek number zaroori / needs a number');

r.post('/login', loginLimiter, ah(async (req, res) => {
  const { username, password } = parse(z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(128) }), req.body);
  const user = await one('SELECT * FROM users WHERE lower(username)=lower($1)', [username]);
  const ok = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  const generic = new HttpError(401, 'Username ya password galat hai / Wrong username or password', 'bad_credentials');

  if (!user) throw generic;
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(user.locked_until) - Date.now()) / 60000);
    throw new HttpError(423, `Account ${mins} minute ke liye lock hai / Account locked for ${mins} min`, 'locked');
  }
  if (!ok) {
    const fails = user.failed_attempts + 1;
    const lock = fails >= MAX_FAILS;
    await q('UPDATE users SET failed_attempts=$2, locked_until=$3 WHERE id=$1', [
      user.id, lock ? 0 : fails, lock ? new Date(Date.now() + LOCK_MIN * 60000) : null,
    ]);
    await audit({ ...req, user: { id: user.id } }, lock ? 'login_locked' : 'login_failed', 'user', user.id);
    throw generic;
  }
  if (!user.active) throw new HttpError(403, 'Account band hai. Admin se baat karein / Account disabled', 'disabled');

  await q('UPDATE users SET failed_attempts=0, locked_until=NULL, last_login_at=now() WHERE id=$1', [user.id]);
  issueSession(res, user);
  await audit({ ...req, user }, 'login', 'user', user.id);
  res.json({ ok: true });
}));

r.post('/logout', requireAuth, ah(async (req, res) => {
  await audit(req, 'logout', 'user', req.user.id);
  clearSession(res);
  res.json({ ok: true });
}));

/** Log out from every device: bump token version. */
r.post('/logout-all', requireAuth, ah(async (req, res) => {
  await q('UPDATE users SET token_version = token_version + 1 WHERE id=$1', [req.user.id]);
  await audit(req, 'logout_all', 'user', req.user.id);
  clearSession(res);
  res.json({ ok: true });
}));

r.get('/me', requireAuth, ah(async (req, res) => {
  const { token_version, ...u } = req.user;
  let sites = [];
  if (u.role === 'site_incharge') {
    sites = await many("SELECT id, name, type, status FROM locations WHERE id = ANY($1::int[]) ORDER BY name", [u.siteIds]);
  }
  res.json({ user: u, sites, settings: await getSettings() });
}));

r.post('/change-password', requireAuth, ah(async (req, res) => {
  const { current, next } = parse(z.object({ current: z.string().min(1), next: passwordRule }), req.body);
  const row = await one('SELECT password_hash, token_version FROM users WHERE id=$1', [req.user.id]);
  if (!(await bcrypt.compare(current, row.password_hash))) throw bad('Purana password galat hai / Current password is wrong');
  if (current === next) throw bad('Naya password purane se alag rakhein / New password must differ');
  const hash = await bcrypt.hash(next, 12);
  const u = await one(
    'UPDATE users SET password_hash=$2, must_change_password=false, token_version=token_version+1 WHERE id=$1 RETURNING id, token_version',
    [req.user.id, hash]
  );
  issueSession(res, u); // other devices are logged out, this one stays in
  await audit(req, 'password_changed', 'user', req.user.id);
  res.json({ ok: true });
}));

export default r;
