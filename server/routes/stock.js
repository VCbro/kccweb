import { Router } from 'express';
import { z } from 'zod';
import { many, one, tx } from '../lib/db.js';
import { ah, parse, bad, notFound } from '../lib/errors.js';
import { requireAdmin, requireSuper, assertLocation, locationScope, isSuper } from '../lib/auth.js';
import { changeStock } from '../lib/stock.js';
import { audit } from '../lib/audit.js';

const r = Router();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Stock matrix: one row per (location, item) with qty > 0. */
r.get('/', ah(async (req, res) => {
  const params = [];
  let where = 's.qty > 0' + locationScope(req.user, 's.location_id', params);
  if (req.query.location_id) { params.push(Number(req.query.location_id)); where += ` AND s.location_id=$${params.length}`; }
  if (req.query.item_id) { params.push(Number(req.query.item_id)); where += ` AND s.item_id=$${params.length}`; }
  res.json(await many(`
    SELECT s.location_id, s.item_id, s.qty, l.name AS location_name, l.type AS location_type, l.status AS location_status,
           i.name, i.name_hi, i.category, i.unit, i.returnable
    FROM stock s JOIN locations l ON l.id=s.location_id JOIN items i ON i.id=s.item_id
    WHERE ${where} ORDER BY i.category, i.name, l.type, l.name`, params));
}));

/** Ledger of every stock change. */
r.get('/movements', ah(async (req, res) => {
  const params = [];
  let where = '1=1' + locationScope(req.user, 'm.location_id', params);
  if (req.query.location_id) { params.push(Number(req.query.location_id)); where += ` AND m.location_id=$${params.length}`; }
  if (req.query.item_id) { params.push(Number(req.query.item_id)); where += ` AND m.item_id=$${params.length}`; }
  params.push(Math.min(Number(req.query.limit) || 200, 1000));
  res.json(await many(`
    SELECT m.*, l.name AS location_name, i.name AS item_name, i.unit, u.name AS user_name
    FROM stock_movements m JOIN locations l ON l.id=m.location_id JOIN items i ON i.id=m.item_id LEFT JOIN users u ON u.id=m.user_id
    WHERE ${where} ORDER BY m.created_at DESC, m.id DESC LIMIT $${params.length}`, params));
}));

/** Admin: add opening / new stock directly (positive only). */
r.post('/add', requireAdmin, ah(async (req, res) => {
  const b = parse(z.object({
    location_id: z.number().int(),
    note: z.string().trim().max(300).optional(),
    lines: z.array(z.object({ item_id: z.number().int(), qty: z.number().positive().max(1e9) })).min(1).max(100),
  }), req.body);
  const loc = await one('SELECT status FROM locations WHERE id=$1', [b.location_id]);
  if (!loc) throw notFound();
  await tx(async (c) => {
    for (const l of b.lines) {
      await changeStock(c, { locationId: b.location_id, itemId: l.item_id, change: l.qty, reason: 'opening', note: b.note, userId: req.user.id });
    }
    await audit(req, 'stock_added', 'location', b.location_id, b, c);
  });
  res.json({ ok: true });
}));

/** Super admin: set exact quantity after physical count (+ or -). */
r.post('/adjust', requireSuper, ah(async (req, res) => {
  const b = parse(z.object({
    location_id: z.number().int(), item_id: z.number().int(),
    new_qty: z.number().min(0).max(1e9), note: z.string().trim().min(3, 'Karan likhein / give a reason').max(300),
  }), req.body);
  await tx(async (c) => {
    const cur = (await c.query('SELECT qty FROM stock WHERE location_id=$1 AND item_id=$2 FOR UPDATE', [b.location_id, b.item_id])).rows[0]?.qty ?? 0;
    const diff = Math.round((b.new_qty - cur) * 1000) / 1000;
    if (diff === 0) throw bad('Quantity same hai / No change');
    await changeStock(c, { locationId: b.location_id, itemId: b.item_id, change: diff, reason: 'adjustment', note: b.note, userId: req.user.id });
    await audit(req, 'stock_adjusted', 'location', b.location_id, { ...b, old_qty: cur }, c);
  });
  res.json({ ok: true });
}));

/* ---------- Usage / consumption at a site ---------- */

r.get('/usages', ah(async (req, res) => {
  const params = [];
  let where = '1=1' + locationScope(req.user, 'g.location_id', params);
  if (req.query.location_id) { params.push(Number(req.query.location_id)); where += ` AND g.location_id=$${params.length}`; }
  res.json(await many(`
    SELECT g.*, l.name AS location_name, i.name AS item_name, i.unit, u.name AS created_by_name
    FROM usages g JOIN locations l ON l.id=g.location_id JOIN items i ON i.id=g.item_id JOIN users u ON u.id=g.created_by
    WHERE ${where} ORDER BY g.usage_date DESC, g.id DESC LIMIT 500`, params));
}));

r.post('/usages', ah(async (req, res) => {
  const b = parse(z.object({
    location_id: z.number().int(), usage_date: date, note: z.string().trim().max(300).optional(),
    lines: z.array(z.object({ item_id: z.number().int(), qty: z.number().positive().max(1e9) })).min(1).max(50),
  }), req.body);
  assertLocation(req.user, b.location_id);
  await tx(async (c) => {
    for (const l of b.lines) {
      const u = (await c.query('INSERT INTO usages (location_id,item_id,qty,usage_date,note,created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [b.location_id, l.item_id, l.qty, b.usage_date, b.note || null, req.user.id])).rows[0];
      await changeStock(c, { locationId: b.location_id, itemId: l.item_id, change: -l.qty, reason: 'usage', refType: 'usage', refId: u.id, note: b.note, userId: req.user.id });
    }
    await audit(req, 'usage_recorded', 'location', b.location_id, b, c);
  });
  res.json({ ok: true });
}));

r.delete('/usages/:id', requireSuper, ah(async (req, res) => {
  await tx(async (c) => {
    const u = (await c.query('DELETE FROM usages WHERE id=$1 RETURNING *', [req.params.id])).rows[0];
    if (!u) throw notFound();
    await changeStock(c, { locationId: u.location_id, itemId: u.item_id, change: u.qty, reason: 'adjustment', refType: 'usage', refId: u.id, note: 'Usage entry deleted', userId: req.user.id });
    await audit(req, 'usage_deleted', 'usage', u.id, u, c);
  });
  res.json({ ok: true });
}));

export default r;
