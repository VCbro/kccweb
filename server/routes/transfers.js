import { Router } from 'express';
import { z } from 'zod';
import { many, tx, pool } from '../lib/db.js';
import { ah, parse, bad, notFound, forbidden } from '../lib/errors.js';
import { assertLocation, canAccessLocation, isAdmin, isSuper } from '../lib/auth.js';
import { changeStock } from '../lib/stock.js';
import { assertOpen } from '../lib/guards.js';
import { claimFiles } from './files.js';
import { audit } from '../lib/audit.js';
import { itemLine, resolveItem } from '../lib/items.js';

const r = Router();

const listSql = `
  SELECT t.*, fl.name AS from_name, fl.type AS from_type, tl.name AS to_name, tl.type AS to_type,
    su.name AS sent_by_name, ru.name AS received_by_name,
    COALESCE((SELECT json_agg(json_build_object('id',ti.id,'item_id',ti.item_id,'qty',ti.qty,'received_qty',ti.received_qty,'from_tracked',ti.from_tracked,'name',i.name,'unit',i.unit) ORDER BY ti.id)
      FROM transfer_items ti JOIN items i ON i.id=ti.item_id WHERE ti.transfer_id=t.id), '[]') AS lines
  FROM transfers t JOIN locations fl ON fl.id=t.from_location_id JOIN locations tl ON tl.id=t.to_location_id
  JOIN users su ON su.id=t.sent_by LEFT JOIN users ru ON ru.id=t.received_by`;

r.get('/', ah(async (req, res) => {
  const params = [];
  let where = '1=1';
  if (!isAdmin(req.user)) {
    params.push(req.user.siteIds || []);
    where += ` AND (t.from_location_id = ANY($1::int[]) OR t.to_location_id = ANY($1::int[]))`;
  }
  if (req.query.location_id) { params.push(Number(req.query.location_id)); where += ` AND (t.from_location_id=$${params.length} OR t.to_location_id=$${params.length})`; }
  if (req.query.status) { params.push(String(req.query.status)); where += ` AND t.status=$${params.length}`; }
  if (req.query.from) { params.push(String(req.query.from)); where += ` AND t.sent_at::date >= $${params.length}`; }
  if (req.query.to) { params.push(String(req.query.to)); where += ` AND t.sent_at::date <= $${params.length}`; }
  res.json(await many(`${listSql} WHERE ${where} ORDER BY (t.status='in_transit') DESC, t.sent_at DESC LIMIT 500`, params));
}));

async function load(c, id) {
  const t = (await c.query(`${listSql} WHERE t.id=$1`, [id])).rows[0];
  if (!t) throw notFound();
  return t;
}

r.get('/:id', ah(async (req, res) => {
  const t = await load(pool, Number(req.params.id));
  if (!canAccessLocation(req.user, t.from_location_id) && !canAccessLocation(req.user, t.to_location_id)) throw notFound();
  res.json(t);
}));

/** Send: stock leaves source now (in transit), lands at destination when receiver approves. */
r.post('/', ah(async (req, res) => {
  const b = parse(z.object({
    from_location_id: z.number().int(),
    to_location_id: z.number().int(),
    vehicle_no: z.string().trim().max(30).optional().nullable(),
    note: z.string().trim().max(500).optional().nullable(),
    signature_file_id: z.number().int({ message: 'Bhejne wale ka sign zaroori hai / Sender signature required' }),
    // item_id = picked from the source's stock (deducted there); name = typed by hand, not in source stock (not deducted)
    lines: z.array(itemLine()).min(1).max(100),
  }), req.body);
  if (b.from_location_id === b.to_location_id) throw bad('Same jagah par nahi bhej sakte');
  assertLocation(req.user, b.from_location_id);
  const row = await tx(async (c) => {
    await assertOpen(c, b.from_location_id);
    const dest = await assertOpen(c, b.to_location_id);
    if (dest.status === 'closing') throw bad(`${dest.name} band ho rahi hai, wahan maal nahi bhej sakte`);
    await claimFiles(c, req.user, [b.signature_file_id], b.from_location_id);
    const t = (await c.query(
      `INSERT INTO transfers (from_location_id,to_location_id,vehicle_no,note,sent_by,sender_signature_file)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [b.from_location_id, b.to_location_id, b.vehicle_no || null, b.note || null, req.user.id, b.signature_file_id]
    )).rows[0];
    const seen = new Set();
    for (const l of b.lines) {
      const tracked = Boolean(l.item_id);
      const { id: itemId } = await resolveItem(c, l);
      const key = itemId + ':' + tracked;
      if (seen.has(key)) throw bad('Ek item do baar hai / Duplicate item');
      seen.add(key);
      await c.query('INSERT INTO transfer_items (transfer_id,item_id,qty,from_tracked) VALUES ($1,$2,$3,$4)', [t.id, itemId, l.qty, tracked]);
      if (tracked) {
        await changeStock(c, { locationId: b.from_location_id, itemId, change: -l.qty, reason: 'transfer_out', refType: 'transfer', refId: t.id, note: `Challan #${t.id}`, userId: req.user.id });
      }
    }
    await audit(req, 'transfer_sent', 'transfer', t.id, b, c);
    return t;
  });
  res.status(201).json(row);
}));

/** Who may receive: the destination's site incharge; for godowns any admin; super admin always. */
function canReceive(user, t) {
  if (isSuper(user)) return true;
  if (t.to_type === 'godown') return isAdmin(user);
  return user.role === 'site_incharge' ? user.siteIds?.includes(t.to_location_id) : isAdmin(user);
}

r.post('/:id/receive', ah(async (req, res) => {
  const b = parse(z.object({
    signature_file_id: z.number().int({ message: 'Lene wale ka sign zaroori hai / Receiver signature required' }),
    receive_note: z.string().trim().max(500).optional().nullable(),
    lines: z.array(z.object({ id: z.number().int(), received_qty: z.number().min(0).max(1e9) })).optional(),
  }), req.body);
  await tx(async (c) => {
    await c.query('SELECT 1 FROM transfers WHERE id=$1 FOR UPDATE', [req.params.id]);
    const t = await load(c, Number(req.params.id));
    if (!canReceive(req.user, t)) throw forbidden('Sirf lene wali site ka incharge receive kar sakta hai');
    if (t.status !== 'in_transit') throw bad('Yeh challan pehle hi ' + t.status);
    await claimFiles(c, req.user, [b.signature_file_id], t.to_location_id);
    const got = new Map((b.lines || []).map((l) => [l.id, l.received_qty]));
    const shortages = [];
    for (const l of t.lines) {
      const rq = got.has(l.id) ? got.get(l.id) : l.qty;
      if (rq > l.qty) throw bad(`${l.name}: bheje gaye (${l.qty}) se zyada receive nahi kar sakte`);
      if (rq < l.qty) shortages.push(`${l.name}: ${l.qty - rq} ${l.unit} kam`);
      await c.query('UPDATE transfer_items SET received_qty=$2 WHERE id=$1', [l.id, rq]);
      if (rq > 0) await changeStock(c, { locationId: t.to_location_id, itemId: l.item_id, change: rq, reason: 'transfer_in', refType: 'transfer', refId: t.id, note: `Challan #${t.id} from ${t.from_name}`, userId: req.user.id });
    }
    const note = [b.receive_note, shortages.length ? 'SHORTAGE: ' + shortages.join(', ') : null].filter(Boolean).join(' | ') || null;
    await c.query(`UPDATE transfers SET status='received', received_by=$2, received_at=now(), receiver_signature_file=$3, receive_note=$4 WHERE id=$1`,
      [t.id, req.user.id, b.signature_file_id, note]);
    await audit(req, 'transfer_received', 'transfer', t.id, { lines: b.lines, shortages }, c);
  });
  res.json({ ok: true });
}));

/** Reject (receiver) or cancel (sender/admin): stock goes back to source. */
async function revert(req, res, newStatus) {
  const { reason } = parse(z.object({ reason: z.string().trim().min(2, 'Karan likhein / give a reason').max(300) }), req.body);
  await tx(async (c) => {
    await c.query('SELECT 1 FROM transfers WHERE id=$1 FOR UPDATE', [req.params.id]);
    const t = await load(c, Number(req.params.id));
    if (t.status !== 'in_transit') throw bad('Yeh challan pehle hi ' + t.status);
    const allowed = newStatus === 'rejected' ? canReceive(req.user, t) : (isAdmin(req.user) || t.sent_by === req.user.id);
    if (!allowed) throw forbidden();
    for (const l of t.lines.filter((x) => x.from_tracked)) {
      await changeStock(c, { locationId: t.from_location_id, itemId: l.item_id, change: l.qty, reason: 'transfer_return', refType: 'transfer', refId: t.id, note: `Challan #${t.id} ${newStatus}`, userId: req.user.id });
    }
    await c.query('UPDATE transfers SET status=$2, received_by=$3, received_at=now(), receive_note=$4 WHERE id=$1', [t.id, newStatus, req.user.id, reason]);
    await audit(req, 'transfer_' + newStatus, 'transfer', t.id, { reason }, c);
  });
  res.json({ ok: true });
}
r.post('/:id/reject', ah((req, res) => revert(req, res, 'rejected')));
r.post('/:id/cancel', ah((req, res) => revert(req, res, 'cancelled')));

export default r;
