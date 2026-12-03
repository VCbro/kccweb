import { Router } from 'express';
import { getSettings } from '../lib/settings.js';
import { z } from 'zod';
import { many, one, q, tx } from '../lib/db.js';
import { ah, parse, bad, notFound } from '../lib/errors.js';
import { requireAdmin, requireSuper, assertLocation, locationScope, isAdmin } from '../lib/auth.js';
import { audit } from '../lib/audit.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  const params = [];
  const scope = locationScope(req.user, 'l.id', params);
  // site incharge only sees the cash in their own hand
  let personFilter = '';
  if (!isAdmin(req.user)) {
    params.push(req.user.id);
    personFilter = 'AND c.person_id=$' + params.length;
  }
  const rows = await many(`
    SELECT l.*,
      COALESCE((SELECT sum(qty) FROM stock s WHERE s.location_id=l.id), 0) AS total_qty,
      (SELECT count(*) FROM stock s WHERE s.location_id=l.id AND s.qty > 0)::int AS item_count,
      (SELECT count(*) FROM transfers t WHERE t.to_location_id=l.id AND t.status='in_transit')::int AS incoming,
      COALESCE((SELECT json_agg(json_build_object('id',u.id,'name',u.name)) FROM site_assignments sa JOIN users u ON u.id=sa.user_id WHERE sa.location_id=l.id), '[]') AS incharges,
      COALESCE((SELECT sum(CASE WHEN kind='received' THEN amount ELSE -amount END) FROM cash_entries c WHERE c.location_id=l.id AND c.status<>'rejected' ${personFilter}), 0) AS cash_balance
    FROM locations l WHERE 1=1 ${scope}
    ORDER BY l.type, (l.status='closed'), l.name`, params);
  res.json(rows);
}));

/** Names only, for choosing where to send material (incharge must see godowns to return stock). */
r.get('/destinations', ah(async (req, res) => {
  res.json(await many("SELECT id, name, type, status FROM locations WHERE status<>'closed' ORDER BY type, name"));
}));

r.get('/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  assertLocation(req.user, id);
  const loc = await one('SELECT * FROM locations WHERE id=$1', [id]);
  if (!loc) throw notFound();
  const stock = await many(`
    SELECT s.item_id, s.qty, i.name, i.name_hi, i.category, i.unit, i.returnable
    FROM stock s JOIN items i ON i.id=s.item_id
    WHERE s.location_id=$1 AND s.qty > 0 ORDER BY i.category, i.name`, [id]);
  const incharges = await many(`SELECT u.id, u.name, u.phone FROM site_assignments sa JOIN users u ON u.id=sa.user_id WHERE sa.location_id=$1`, [id]);
  const cash = await many(`
    SELECT u.id AS person_id, u.name,
      COALESCE(sum(amount) FILTER (WHERE kind='received'),0) AS received,
      COALESCE(sum(amount) FILTER (WHERE kind='expense'),0) AS spent
    FROM cash_entries c JOIN users u ON u.id=c.person_id
    WHERE c.location_id=$1 AND c.status<>'rejected' AND ($2::int IS NULL OR c.person_id=$2)
    GROUP BY u.id, u.name`, [id, isAdmin(req.user) ? null : req.user.id]);
  res.json({ ...loc, stock, incharges, cash });
}));

const body = z.object({
  type: z.enum(['godown', 'site']),
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().max(300).optional().nullable(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

r.post('/', requireAdmin, ah(async (req, res) => {
  const b = parse(body, req.body);
  const row = await one('INSERT INTO locations (type,name,address,start_date) VALUES ($1,$2,$3,$4) RETURNING *',
    [b.type, b.name, b.address || null, b.start_date || null]);
  await audit(req, 'location_created', 'location', row.id, b);
  res.status(201).json(row);
}));

r.put('/:id', requireAdmin, ah(async (req, res) => {
  const b = parse(body.partial(), req.body);
  const row = await one(`UPDATE locations SET name=COALESCE($2,name), address=COALESCE($3,address), start_date=COALESCE($4,start_date)
    WHERE id=$1 RETURNING *`, [req.params.id, b.name, b.address, b.start_date]);
  if (!row) throw notFound();
  await audit(req, 'location_updated', 'location', row.id, b);
  res.json(row);
}));

/** Status flow: active -> closing (return stock) -> closed (only when no stock left). */
r.post('/:id/status', requireAdmin, ah(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['active', 'closing', 'closed']) }), req.body);
  const id = Number(req.params.id);
  if (status === 'closed') {
    if (!isAdmin(req.user) || req.user.role !== 'super_admin') throw bad('Site sirf Main Admin band kar sakta hai / Only super admin can close');
    const left = await one('SELECT count(*)::int n FROM stock WHERE location_id=$1 AND qty>0', [id]);
    if (left.n > 0 && (await getSettings()).stock) throw bad(`Site par abhi ${left.n} item ka stock bacha hai. Pehle wapas bhejein / Return remaining stock first`);
    const pending = await one("SELECT count(*)::int n FROM transfers WHERE (to_location_id=$1 OR from_location_id=$1) AND status='in_transit'", [id]);
    if (pending.n > 0) throw bad('Rasta mein maal hai (in transit). Pehle receive karwayein / Transfers still in transit');
  }
  const row = await one(`UPDATE locations SET status=$2, closed_at = CASE WHEN $2='closed' THEN now() ELSE NULL END WHERE id=$1 RETURNING *`, [id, status]);
  if (!row) throw notFound();
  await audit(req, 'location_status', 'location', id, { status });
  res.json(row);
}));

r.delete('/:id', requireSuper, ah(async (req, res) => {
  const id = Number(req.params.id);
  const used = await one(`SELECT
    (SELECT count(*) FROM stock_movements WHERE location_id=$1) + (SELECT count(*) FROM cash_entries WHERE location_id=$1)
    + (SELECT count(*) FROM transfers WHERE from_location_id=$1 OR to_location_id=$1) AS n`, [id]);
  if (Number(used.n) > 0) throw bad('Is jagah ka record hai, delete nahi ho sakta. Band (close) karein / Has history; close it instead');
  await q('DELETE FROM locations WHERE id=$1', [id]);
  await audit(req, 'location_deleted', 'location', id);
  res.json({ ok: true });
}));

export default r;
