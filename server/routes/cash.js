import { Router } from 'express';
import { z } from 'zod';
import { many, one, tx } from '../lib/db.js';
import { ah, parse, bad, notFound, forbidden } from '../lib/errors.js';
import { requireAdmin, assertLocation, locationScope, isAdmin, isSuper } from '../lib/auth.js';
import { assertOpen } from '../lib/guards.js';
import { claimFiles } from './files.js';
import { audit } from '../lib/audit.js';

const r = Router();

// Built-in expense heads. Any other text typed by the user is also accepted as a category.
// upad = advance to a worker (goes into that worker's ledger); side = chai/nashta/small site expenses; diesel = diesel/petrol (separate head)
export const EXPENSE_CATEGORIES = ['upad', 'side', 'diesel', 'labour', 'transport', 'material', 'repair', 'rent', 'electricity'];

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
  worker_id: z.number().int().optional().nullable(),
});

/** Upad must name a worker of the same site; other categories never carry a worker. */
async function checkWorker(c, b) {
  if (b.kind !== 'expense' || b.category !== 'upad') return null;
  if (!b.worker_id) throw bad('Upad ke liye worker chunein / Select the worker');
  const w = (await c.query('SELECT location_id FROM workers WHERE id=$1', [b.worker_id])).rows[0];
  if (!w || w.location_id !== b.location_id) throw bad('Yeh worker is site ka nahi hai / Worker not at this site');
  return b.worker_id;
}

function filters(req, params) {
  let where = '1=1' + locationScope(req.user, 'c.location_id', params);
  // Site incharge only sees cash in their own hand, not the other incharge's purse
  if (!isAdmin(req.user)) { params.push(req.user.id); where += ` AND c.person_id=$${params.length}`; }
  for (const [k, col] of [['location_id', 'c.location_id'], ['person_id', 'c.person_id'], ['worker_id', 'c.worker_id']]) {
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
    SELECT c.*, l.name AS location_name, p.name AS person_name, cu.name AS created_by_name, au.name AS approved_by_name, w.name AS worker_name
    FROM cash_entries c JOIN locations l ON l.id=c.location_id JOIN users p ON p.id=c.person_id LEFT JOIN workers w ON w.id=c.worker_id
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

/** Built-in heads plus every custom category already used (so typed names appear as choices next time). */
r.get('/categories', ah(async (req, res) => {
  const used = await many("SELECT DISTINCT category FROM cash_entries WHERE kind='expense' AND category IS NOT NULL ORDER BY 1");
  const extra = used.map((u) => u.category).filter((c) => !EXPENSE_CATEGORIES.includes(c) && !['food', 'misc', 'water'].includes(c));
  res.json({ builtin: EXPENSE_CATEGORIES, custom: extra });
}));

/** Expense total per category (upad, diesel, side... shown separately). */
r.get('/by-category', ah(async (req, res) => {
  const params = [];
  const where = filters(req, params);
  res.json(await many(`SELECT COALESCE(c.category,'other') AS category, sum(c.amount) AS total, count(*)::int AS n
    FROM cash_entries c WHERE ${where} AND c.kind='expense' AND c.status<>'rejected'
    GROUP BY 1 ORDER BY total DESC`, params));
}));

r.post('/', ah(async (req, res) => {
  const b = parse(body, req.body);
  assertLocation(req.user, b.location_id);
  const admin = isAdmin(req.user);
  const personId = admin && b.person_id ? b.person_id : req.user.id;
  const row = await tx(async (c) => {
    await assertOpen(c, b.location_id);
    if (b.file_id) await claimFiles(c, req.user, [b.file_id], b.location_id);
    const workerId = await checkWorker(c, b);
    const e = (await c.query(
      `INSERT INTO cash_entries (location_id,person_id,kind,amount,entry_date,category,description,bill_no,mode,file_id,status,created_by,approved_by,approved_at,worker_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [b.location_id, personId, b.kind, b.amount, b.entry_date, b.kind === 'expense' ? b.category || null : null, b.description || null, b.bill_no || null,
        b.mode || null, b.file_id || null, admin ? 'approved' : 'pending', req.user.id, admin ? req.user.id : null, admin ? new Date() : null, workerId]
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
    const workerId = await checkWorker(c, b);
    await c.query(`UPDATE cash_entries SET location_id=$2, person_id=$3, kind=$4, amount=$5, entry_date=$6, category=$7, description=$8,
      bill_no=$9, mode=$10, file_id=$11, worker_id=$12, status = CASE WHEN status='rejected' THEN 'pending' ELSE status END WHERE id=$1`,
      [e.id, b.location_id, isAdmin(req.user) && b.person_id ? b.person_id : e.person_id, b.kind, b.amount, b.entry_date,
        b.kind === 'expense' ? b.category || null : null, b.description || null, b.bill_no || null, b.mode || null, b.file_id || null, workerId]);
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
