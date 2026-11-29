import { Router } from 'express';
import { z } from 'zod';
import { many, one, q } from '../lib/db.js';
import { ah, parse, bad, notFound } from '../lib/errors.js';
import { requireAdmin, requireSuper } from '../lib/auth.js';
import { audit } from '../lib/audit.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  res.json(await many(`SELECT i.*, COALESCE((SELECT sum(qty) FROM stock s WHERE s.item_id=i.id),0) AS total_qty
    FROM items i ORDER BY i.active DESC, i.category, i.name`));
}));

const body = z.object({
  name: z.string().trim().min(1).max(100),
  name_hi: z.string().trim().max(100).optional().nullable(),
  category: z.string().trim().min(1).max(60),
  unit: z.string().trim().min(1).max(20),
  returnable: z.boolean().default(true),
  active: z.boolean().optional(),
});

r.post('/', requireAdmin, ah(async (req, res) => {
  const b = parse(body, req.body);
  if (await one('SELECT 1 FROM items WHERE lower(name)=lower($1) AND lower(category)=lower($2)', [b.name, b.category])) throw bad('Yeh item pehle se hai / Item already exists');
  const row = await one('INSERT INTO items (name,name_hi,category,unit,returnable) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [b.name, b.name_hi || null, b.category, b.unit, b.returnable]);
  await audit(req, 'item_created', 'item', row.id, b);
  res.status(201).json(row);
}));

r.put('/:id', requireAdmin, ah(async (req, res) => {
  const b = parse(body, req.body);
  const row = await one(`UPDATE items SET name=$2, name_hi=$3, category=$4, unit=$5, returnable=$6, active=COALESCE($7,active) WHERE id=$1 RETURNING *`,
    [req.params.id, b.name, b.name_hi || null, b.category, b.unit, b.returnable, b.active ?? null]);
  if (!row) throw notFound();
  await audit(req, 'item_updated', 'item', row.id, b);
  res.json(row);
}));

r.delete('/:id', requireSuper, ah(async (req, res) => {
  const id = Number(req.params.id);
  const used = await one('SELECT count(*)::int n FROM stock_movements WHERE item_id=$1', [id]);
  if (used.n > 0) {
    await q('UPDATE items SET active=false WHERE id=$1', [id]);
    await audit(req, 'item_deactivated', 'item', id);
    return res.json({ ok: true, deactivated: true });
  }
  await q('DELETE FROM items WHERE id=$1', [id]);
  await audit(req, 'item_deleted', 'item', id);
  res.json({ ok: true });
}));

export default r;
