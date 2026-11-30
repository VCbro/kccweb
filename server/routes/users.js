import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { many, one, tx } from '../lib/db.js';
import { ah, parse, bad, notFound } from '../lib/errors.js';
import { requireSuper, requireAdmin } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { passwordRule } from './auth.js';

const r = Router();

const userSelect = `
  SELECT u.id, u.name, u.username, u.phone, u.role, u.active, u.must_change_password, u.last_login_at, u.created_at,
         (u.locked_until IS NOT NULL AND u.locked_until > now()) AS locked,
         COALESCE(json_agg(json_build_object('id', l.id, 'name', l.name)) FILTER (WHERE l.id IS NOT NULL), '[]') AS sites
  FROM users u
  LEFT JOIN site_assignments sa ON sa.user_id = u.id
  LEFT JOIN locations l ON l.id = sa.location_id`;

// Admins can list users (to pick the person who got cash); only super admin manages them.
r.get('/', requireAdmin, ah(async (req, res) => {
  res.json(await many(`${userSelect} GROUP BY u.id ORDER BY u.role, u.name`));
}));

const tempPassword = () => {
  const s = crypto.randomBytes(9).toString('base64url');
  return /\d/.test(s) && /[A-Za-z]/.test(s) ? s : s + '7a';
};

const userBody = z.object({
  name: z.string().trim().min(2).max(80),
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'sirf a-z, 0-9, . _ -'),
  phone: z.string().trim().max(20).optional().nullable(),
  role: z.enum(['admin', 'site_incharge', 'super_admin']),
  active: z.boolean().optional(),
  siteIds: z.array(z.number().int()).default([]),
  password: passwordRule.optional(),
});

async function setSites(client, userId, siteIds, role) {
  await client.query('DELETE FROM site_assignments WHERE user_id=$1', [userId]);
  if (role !== 'site_incharge' || !siteIds.length) return;
  const valid = await client.query("SELECT id FROM locations WHERE id = ANY($1::int[]) AND type='site'", [siteIds]);
  // Only one supervisor per site, so that one person is responsible for that site's account
  const taken = await client.query(
    `SELECT l.name AS site, u.name AS person FROM site_assignments sa JOIN locations l ON l.id=sa.location_id JOIN users u ON u.id=sa.user_id
     WHERE sa.location_id = ANY($1::int[]) AND sa.user_id <> $2`, [siteIds, userId]);
  if (taken.rowCount) {
    const t = taken.rows[0];
    throw bad(`${t.site} par pehle se supervisor ${t.person} hai. Pehle unse site hatayein / Site already has a supervisor`);
  }
  for (const { id } of valid.rows) {
    await client.query('INSERT INTO site_assignments (user_id, location_id) VALUES ($1,$2)', [userId, id]);
  }
}

r.post('/', requireSuper, ah(async (req, res) => {
  const b = parse(userBody, req.body);
  if (await one('SELECT 1 FROM users WHERE lower(username)=lower($1)', [b.username])) throw bad('Yeh username pehle se hai / Username taken');
  const pwd = b.password || tempPassword();
  const hash = await bcrypt.hash(pwd, 12);
  const user = await tx(async (c) => {
    const u = (await c.query(
      'INSERT INTO users (name, username, phone, role, password_hash, must_change_password) VALUES ($1,$2,$3,$4,$5,true) RETURNING id',
      [b.name, b.username, b.phone || null, b.role, hash]
    )).rows[0];
    await setSites(c, u.id, b.siteIds, b.role);
    await audit(req, 'user_created', 'user', u.id, { username: b.username, role: b.role, siteIds: b.siteIds }, c);
    return u;
  });
  res.status(201).json({ id: user.id, tempPassword: pwd });
}));

r.put('/:id', requireSuper, ah(async (req, res) => {
  const id = Number(req.params.id);
  const b = parse(userBody.omit({ password: true }), req.body);
  const existing = await one('SELECT * FROM users WHERE id=$1', [id]);
  if (!existing) throw notFound();
  if (id === req.user.id && (b.role !== 'super_admin' || b.active === false)) throw bad('Apna khud ka role/status nahi badal sakte / Cannot demote yourself');
  if (await one('SELECT 1 FROM users WHERE lower(username)=lower($1) AND id<>$2', [b.username, id])) throw bad('Yeh username pehle se hai / Username taken');
  await tx(async (c) => {
    const revoke = existing.role !== b.role || (b.active === false && existing.active);
    await c.query(
      `UPDATE users SET name=$2, username=$3, phone=$4, role=$5, active=COALESCE($6, active),
       token_version = token_version + $7 WHERE id=$1`,
      [id, b.name, b.username, b.phone || null, b.role, b.active ?? null, revoke ? 1 : 0]
    );
    await setSites(c, id, b.siteIds, b.role);
    await audit(req, 'user_updated', 'user', id, { role: b.role, active: b.active, siteIds: b.siteIds }, c);
  });
  res.json({ ok: true });
}));

r.post('/:id/reset-password', requireSuper, ah(async (req, res) => {
  const id = Number(req.params.id);
  const pwd = tempPassword();
  const u = await one(
    `UPDATE users SET password_hash=$2, must_change_password=true, failed_attempts=0, locked_until=NULL,
     token_version=token_version+1 WHERE id=$1 RETURNING id`,
    [id, await bcrypt.hash(pwd, 12)]
  );
  if (!u) throw notFound();
  await audit(req, 'password_reset', 'user', id);
  res.json({ tempPassword: pwd });
}));

r.post('/:id/unlock', requireSuper, ah(async (req, res) => {
  await one('UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=$1', [req.params.id]);
  await audit(req, 'user_unlocked', 'user', Number(req.params.id));
  res.json({ ok: true });
}));

r.post('/:id/logout-all', requireSuper, ah(async (req, res) => {
  await one('UPDATE users SET token_version=token_version+1 WHERE id=$1', [req.params.id]);
  await audit(req, 'force_logout', 'user', Number(req.params.id));
  res.json({ ok: true });
}));

export default r;
