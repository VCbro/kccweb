import { Router } from 'express';
import { z } from 'zod';
import { many, one, tx } from '../lib/db.js';
import { ah, parse, bad, notFound, forbidden } from '../lib/errors.js';
import { requireAdmin, assertLocation, locationScope, isAdmin, isSuper } from '../lib/auth.js';
import { assertOpen } from '../lib/guards.js';
import { claimFiles } from './files.js';
import { audit } from '../lib/audit.js';

const r = Router();

export const EXPENSE_CATEGORIES = ['labour', 'food', 'transport', 'diesel', 'material', 'repair', 'rent', 'electricity', 'water', 'misc'];

const body = z.object({
  location_id: z.number().int(),
  person_id: z.number().int().optional(),
  kind: z.enum(['received', 'expense']),
  amount: z.number().positive().max(1e10),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().trim().max(40).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  bill_no: z.string().trim().max(60).optional().nullable(),
  mode: z.enum(['cash', 'upi', 'bank', 'cheque']).optional().nullable(),
  file_id: z.number().int().optional().nullable(),
});

function filters(req, params) {
  let where = '1=1' + locationScope(req.user, 'c.location_id', params);
  // Site incharge only sees cash in their own hand, not the other incharge's purse
  if (!isAdmin(req.user)) { params.push(req.user.id); where += ` AND c.person_id=$${params.length}`; }
  for (const [k, col] of [['location_id', 'c.location_id'], ['person_id', 'c.person_id']]) {
    if (req.query[k]) { params.push(Number(req.query[k])); where += ` AND ${col}=$${params.length}`; }
  }
  for (const [k, col] of [['kind', 'c.kind'], ['status', 'c.status'], ['category', 'c.category']]) {
    if (req.query[k]) { params.push(String(req.query[k])); where += ` AND ${col}=$${params.length}`; }
  }
  if (req.query.from) { params.push(String(req.query.from)); where += ` AND c.entry_date >= $${params.length}`; }
  if (req.query.to) { params.push(String(req.query.to)); where += ` AND c.entry_date <= $${params.length}`; }
  return where;
}

r.get('/', ah(async (req, res) => {
  const params = [];
  const where = filters(req, params);
  res.json(await many(`
    SELECT c.*, l.name AS location_name, p.name AS person_name, cu.name AS created_by_name, au.name AS approved_by_name
    FROM cash_entries c JOIN locations l ON l.id=c.location_id JOIN users p ON p.id=c.person_id
    JOIN users cu ON cu.id=c.created_by LEFT JOIN users au ON au.id=c.approved_by
    WHERE ${where} ORDER BY c.entry_date DESC, c.id DESC LIMIT 1000`, params));
}));

/** Per site + person: total received, total spent, balance in hand. Rejected entries don't count. */
r.get('/summary', ah(async (req, res) => {
  const params = [];
  const where = filters(req, params);
  res.json(await many(`
    SELECT c.location_id, l.name AS location_name, c.person_id, p.name AS person_name,
      COALESCE(sum(c.amount) FILTER (WHERE c.kind='received'),0) AS received,
      COALESCE(sum(c.amount) FILTER (WHERE c.kind='expense'),0) AS spent,
      COALESCE(sum(c.amount) FILTER (WHERE c.kind='received'),0) - COALESCE(sum(c.amount) FILTER (WHERE c.kind='expense'),0) AS balance,
      count(*) FILTER (WHERE c.status='pending')::int AS pending,
      max(c.entry_date) AS last_entry
    FROM cash_entries c JOIN locations l ON l.id=c.location_id JOIN users p ON p.id=c.person_id
    WHERE ${where} AND c.status<>'rejected'
    GROUP BY c.location_id, l.name, c.person_id, p.name ORDER BY l.name, p.name`, params));
}));

r.get('/categories', (req, res) => res.json(EXPENSE_CATEGORIES));

r.post('/', ah(async (req, res) => {
  const b = parse(body, req.body);
  assertLocation(req.user, b.location_id);
  const admin = isAdmin(req.user);
  const personId = admin && b.person_id ? b.person_id : req.user.id;
  const row = await tx(async (c) => {
    await assertOpen(c, b.location_id);
    if (b.file_id) await claimFiles(c, req.user, [b.file_id], b.location_id);
    const e = (await c.query(
      `INSERT INTO cash_entries (location_id,person_id,kind,amount,entry_date,category,description,bill_no,mode,file_id,status,created_by,approved_by,approved_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [b.location_id, personId, b.kind, b.amount, b.entry_date, b.category || null, b.description || null, b.bill_no || null,
        b.mode || null, b.file_id || null, admin ? 'approved' : 'pending', req.user.id, admin ? req.user.id : null, admin ? new Date() : null]
    )).rows[0];
    await audit(req, 'cash_' + b.kind, 'cash', e.id, b, c);
    return e;
  });
  res.status(201).json(row);
}));

r.post('/:id/approve', requireAdmin, ah(async (req, res) => {
  const row = await one("UPDATE cash_entries SET status='approved', approved_by=$2, approved_at=now() WHERE id=$1 AND status='pending' RETURNING id", [req.params.id, req.user.id]);
  if (!row) throw bad('Sirf pending entry approve hoti hai');
  await audit(req, 'cash_approved', 'cash', row.id);
  res.json({ ok: true });
}));

r.post('/approve-bulk', requireAdmin, ah(async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.number().int()).min(1).max(500) }), req.body);
  const rows = await many("UPDATE cash_entries SET status='approved', approved_by=$2, approved_at=now() WHERE id = ANY($1::int[]) AND status='pending' RETURNING id", [ids, req.user.id]);
  await audit(req, 'cash_bulk_approved', 'cash', null, { ids: rows.map((x) => x.id) });
  res.json({ ok: true, count: rows.length });
}));

r.post('/:id/reject', requireAdmin, ah(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(2).max(300) }), req.body);
  const row = await one("UPDATE cash_entries SET status='rejected', reject_reason=$2, approved_by=$3, approved_at=now() WHERE id=$1 AND status='pending' RETURNING id", [req.params.id, reason, req.user.id]);
  if (!row) throw bad('Sirf pending entry reject hoti hai');
  await audit(req, 'cash_rejected', 'cash', row.id, { reason });
  res.json({ ok: true });
}));

r.put('/:id', ah(async (req, res) => {
  const b = parse(body, req.body);
  await tx(async (c) => {
    const e = (await c.query('SELECT * FROM cash_entries WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
    if (!e) throw notFound();
    assertLocation(req.user, e.location_id);
    assertLocation(req.user, b.location_id);
    const canEdit = isSuper(req.user) || (e.status !== 'approved' && (isAdmin(req.user) || e.created_by === req.user.id));
    if (!canEdit) throw forbidden('Approve hone ke baad sirf Main Admin edit kar sakta hai');
    if (b.file_id) await claimFiles(c, req.user, [b.file_id], b.location_id);
    await c.query(`UPDATE cash_entries SET location_id=$2, person_id=$3, kind=$4, amount=$5, entry_date=$6, category=$7, description=$8,
      bill_no=$9, mode=$10, file_id=$11, status = CASE WHEN status='rejected' THEN 'pending' ELSE status END WHERE id=$1`,
      [e.id, b.location_id, isAdmin(req.user) && b.person_id ? b.person_id : e.person_id, b.kind, b.amount, b.entry_date,
        b.category || null, b.description || null, b.bill_no || null, b.mode || null, b.file_id || null]);
    await audit(req, 'cash_updated', 'cash', e.id, { before: e, after: b }, c);
  });
  res.json({ ok: true });
}));

r.delete('/:id', ah(async (req, res) => {
  const e = await one('SELECT * FROM cash_entries WHERE id=$1', [req.params.id]);
  if (!e) throw notFound();
  assertLocation(req.user, e.location_id);
  if (!(isSuper(req.user) || (e.status !== 'approved' && e.created_by === req.user.id))) throw forbidden('Delete sirf Main Admin kar sakta hai');
  await one('DELETE FROM cash_entries WHERE id=$1 RETURNING id', [e.id]);
  await audit(req, 'cash_deleted', 'cash', e.id, e);
  res.json({ ok: true });
}));

export default r;
