import { Router } from 'express';
import { z } from 'zod';
import { many, one, tx } from '../lib/db.js';
import { ah, parse, bad, notFound, forbidden } from '../lib/errors.js';
import { requireAdmin, assertLocation, locationScope, isAdmin, isSuper } from '../lib/auth.js';
import { changeStock } from '../lib/stock.js';
import { assertOpen } from '../lib/guards.js';
import { claimFiles } from './files.js';
import { audit } from '../lib/audit.js';
import { itemLine, resolveItem } from '../lib/items.js';

const r = Router();

// A purchase at site = an invoice (no., date, company, amount). Cement/steel bought for use: invoice only, no stock.
// New material that stays with us (grinder, fan...) is listed in `lines` and is added to that site's stock on approval.
const body = z.object({
  location_id: z.number().int(),
  receipt_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bill_no: z.string().trim().min(1, 'Invoice / bill number likhein').max(60),
  supplier: z.string().trim().min(1, 'Company/supplier ka naam likhein').max(120),
  vehicle_no: z.string().trim().max(30).optional().nullable(),
  amount: z.number().positive('Amount likhein').max(1e11),
  note: z.string().trim().max(500).optional().nullable(),
  lines: z.array(itemLine({ rate: z.number().min(0).max(1e9).optional().nullable() })).max(100).default([]),
  file_ids: z.array(z.number().int()).max(10).default([]),
});

const listSql = `
  SELECT r.*, l.name AS location_name, l.type AS location_type, cu.name AS created_by_name, au.name AS approved_by_name,
    COALESCE((SELECT json_agg(json_build_object('item_id',ri.item_id,'qty',ri.qty,'rate',ri.rate,'name',i.name,'unit',i.unit) ORDER BY ri.id)
      FROM receipt_items ri JOIN items i ON i.id=ri.item_id WHERE ri.receipt_id=r.id), '[]') AS lines,
    COALESCE((SELECT json_agg(rf.file_id) FROM receipt_files rf WHERE rf.receipt_id=r.id), '[]') AS file_ids
  FROM receipts r JOIN locations l ON l.id=r.location_id JOIN users cu ON cu.id=r.created_by LEFT JOIN users au ON au.id=r.approved_by`;

r.get('/', ah(async (req, res) => {
  const params = [];
  let where = '1=1' + locationScope(req.user, 'r.location_id', params);
  for (const [k, col] of [['location_id', 'r.location_id'], ['status', 'r.status']]) {
    if (req.query[k]) { params.push(k === 'status' ? String(req.query[k]) : Number(req.query[k])); where += ` AND ${col}=$${params.length}`; }
  }
  if (req.query.q) {
    params.push('%' + String(req.query.q).trim() + '%');
    where += ` AND (r.bill_no ILIKE $${params.length} OR r.supplier ILIKE $${params.length})`;
  }
  if (req.query.from) { params.push(String(req.query.from)); where += ` AND r.receipt_date >= $${params.length}`; }
  if (req.query.to) { params.push(String(req.query.to)); where += ` AND r.receipt_date <= $${params.length}`; }
  res.json(await many(`${listSql} WHERE ${where} ORDER BY r.receipt_date DESC, r.id DESC LIMIT 500`, params));
}));

r.get('/:id', ah(async (req, res) => {
  const row = await one(`${listSql} WHERE r.id=$1`, [Number(req.params.id)]);
  if (!row) throw notFound();
  assertLocation(req.user, row.location_id);
  res.json(row);
}));

async function applyStock(c, receipt, lines, sign, userId) {
  for (const l of lines) {
    await changeStock(c, {
      locationId: receipt.location_id, itemId: l.item_id, change: sign * l.qty,
      reason: sign > 0 ? 'receipt' : 'adjustment', refType: 'receipt', refId: receipt.id,
      note: sign > 0 ? `Bill ${receipt.bill_no || '-'} / ${receipt.supplier}` : 'Receipt reversed', userId,
    });
  }
}

/** Replace the receipt's lines (typed names become items) and return [{item_id, qty}] for stock. */
async function writeLines(c, id, b) {
  await c.query('DELETE FROM receipt_items WHERE receipt_id=$1', [id]);
  const out = [];
  for (const l of b.lines) {
    const { id: itemId } = await resolveItem(c, l);
    await c.query('INSERT INTO receipt_items (receipt_id,item_id,qty,rate) VALUES ($1,$2,$3,$4)', [id, itemId, l.qty, l.rate ?? null]);
    out.push({ item_id: itemId, qty: l.qty });
  }
  await c.query('DELETE FROM receipt_files WHERE receipt_id=$1', [id]);
  for (const f of b.file_ids) await c.query('INSERT INTO receipt_files (receipt_id,file_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, f]);
  return out;
}

r.post('/', ah(async (req, res) => {
  const b = parse(body, req.body);
  assertLocation(req.user, b.location_id);
  const autoApprove = isAdmin(req.user);
  const row = await tx(async (c) => {
    await assertOpen(c, b.location_id);
    await claimFiles(c, req.user, b.file_ids, b.location_id);
    const rec = (await c.query(
      `INSERT INTO receipts (location_id,receipt_date,bill_no,supplier,vehicle_no,amount,note,status,created_by,approved_by,approved_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [b.location_id, b.receipt_date, b.bill_no || null, b.supplier, b.vehicle_no || null, b.amount ?? null, b.note || null,
        autoApprove ? 'approved' : 'pending', req.user.id, autoApprove ? req.user.id : null, autoApprove ? new Date() : null]
    )).rows[0];
    const lines = await writeLines(c, rec.id, b);
    if (autoApprove) await applyStock(c, rec, lines, +1, req.user.id);
    await audit(req, 'receipt_created', 'receipt', rec.id, b, c);
    return rec;
  });
  res.status(201).json(row);
}));

r.post('/:id/approve', requireAdmin, ah(async (req, res) => {
  await tx(async (c) => {
    const rec = (await c.query('SELECT * FROM receipts WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
    if (!rec) throw notFound();
    if (rec.status !== 'pending') throw bad('Pehle hi ' + rec.status);
    await assertOpen(c, rec.location_id);
    const lines = (await c.query('SELECT item_id, qty FROM receipt_items WHERE receipt_id=$1', [rec.id])).rows;
    await applyStock(c, rec, lines, +1, req.user.id);
    await c.query("UPDATE receipts SET status='approved', approved_by=$2, approved_at=now() WHERE id=$1", [rec.id, req.user.id]);
    await audit(req, 'receipt_approved', 'receipt', rec.id, null, c);
  });
  res.json({ ok: true });
}));

r.post('/:id/reject', requireAdmin, ah(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(2).max(300) }), req.body);
  const row = await one("UPDATE receipts SET status='rejected', reject_reason=$2, approved_by=$3, approved_at=now() WHERE id=$1 AND status='pending' RETURNING id", [req.params.id, reason, req.user.id]);
  if (!row) throw bad('Sirf pending entry reject ho sakti hai / Only pending can be rejected');
  await audit(req, 'receipt_rejected', 'receipt', row.id, { reason });
  res.json({ ok: true });
}));

/** Edit: creator/admin while pending; super admin anytime (stock is re-computed). */
r.put('/:id', ah(async (req, res) => {
  const b = parse(body, req.body);
  await tx(async (c) => {
    const rec = (await c.query('SELECT * FROM receipts WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
    if (!rec) throw notFound();
    assertLocation(req.user, rec.location_id);
    assertLocation(req.user, b.location_id);
    const canEdit = isSuper(req.user) || (rec.status === 'pending' && (isAdmin(req.user) || rec.created_by === req.user.id));
    if (!canEdit) throw forbidden('Approve hone ke baad sirf Main Admin edit kar sakta hai / Only super admin can edit after approval');
    await claimFiles(c, req.user, b.file_ids, b.location_id);
    if (rec.status === 'approved') {
      const old = (await c.query('SELECT item_id, qty FROM receipt_items WHERE receipt_id=$1', [rec.id])).rows;
      await applyStock(c, rec, old, -1, req.user.id);
    }
    const upd = (await c.query(
      `UPDATE receipts SET location_id=$2, receipt_date=$3, bill_no=$4, supplier=$5, vehicle_no=$6, amount=$7, note=$8,
       status = CASE WHEN status='rejected' THEN 'pending' ELSE status END WHERE id=$1 RETURNING *`,
      [rec.id, b.location_id, b.receipt_date, b.bill_no || null, b.supplier, b.vehicle_no || null, b.amount ?? null, b.note || null]
    )).rows[0];
    const lines = await writeLines(c, rec.id, b);
    if (upd.status === 'approved') await applyStock(c, upd, lines, +1, req.user.id);
    await audit(req, 'receipt_updated', 'receipt', rec.id, { before: rec, after: b }, c);
  });
  res.json({ ok: true });
}));

r.delete('/:id', ah(async (req, res) => {
  await tx(async (c) => {
    const rec = (await c.query('SELECT * FROM receipts WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
    if (!rec) throw notFound();
    assertLocation(req.user, rec.location_id);
    const canDelete = isSuper(req.user) || (rec.status !== 'approved' && rec.created_by === req.user.id);
    if (!canDelete) throw forbidden('Delete sirf Main Admin kar sakta hai / Only super admin can delete');
    if (rec.status === 'approved') {
      const old = (await c.query('SELECT item_id, qty FROM receipt_items WHERE receipt_id=$1', [rec.id])).rows;
      await applyStock(c, rec, old, -1, req.user.id);
    }
    await c.query('DELETE FROM receipts WHERE id=$1', [rec.id]);
    await audit(req, 'receipt_deleted', 'receipt', rec.id, rec, c);
  });
  res.json({ ok: true });
}));

export default r;
