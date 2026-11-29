import { Router } from 'express';
import { many, one } from '../lib/db.js';
import { ah } from '../lib/errors.js';
import { isAdmin, locationScope, requireSuper } from '../lib/auth.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  const p1 = [];
  const scopeL = locationScope(req.user, 'l.id', p1);
  const locations = await many(`
    SELECT l.id, l.name, l.type, l.status,
      COALESCE((SELECT sum(qty) FROM stock s WHERE s.location_id=l.id),0) AS total_qty,
      (SELECT count(*) FROM stock s WHERE s.location_id=l.id AND s.qty>0)::int AS item_count,
      COALESCE((SELECT json_agg(x ORDER BY x.qty DESC) FROM (
        SELECT i.category, sum(s.qty) AS qty FROM stock s JOIN items i ON i.id=s.item_id
        WHERE s.location_id=l.id AND s.qty>0 GROUP BY i.category) x), '[]') AS by_category
    FROM locations l WHERE l.status<>'closed' ${scopeL} ORDER BY l.type, l.name`, p1);

  const ids = locations.map((l) => l.id);
  const counts = await one(`SELECT
    (SELECT count(*) FROM transfers WHERE status='in_transit' AND (to_location_id = ANY($1::int[]) OR from_location_id = ANY($1::int[])))::int AS in_transit,
    (SELECT count(*) FROM receipts WHERE status='pending' AND location_id = ANY($1::int[]))::int AS pending_receipts,
    (SELECT count(*) FROM cash_entries WHERE status='pending' AND location_id = ANY($1::int[]))::int AS pending_cash,
    (SELECT count(*) FROM items WHERE active)::int AS items`, [ids]);

  const cashParams = [ids];
  let cashWhere = "status<>'rejected' AND location_id = ANY($1::int[])";
  if (!isAdmin(req.user)) { cashParams.push(req.user.id); cashWhere += ' AND person_id=$2'; }
  const cash = await one(`SELECT
    COALESCE(sum(amount) FILTER (WHERE kind='received'),0) AS received,
    COALESCE(sum(amount) FILTER (WHERE kind='expense'),0) AS spent,
    COALESCE(sum(amount) FILTER (WHERE kind='expense' AND entry_date=CURRENT_DATE),0) AS spent_today
    FROM cash_entries WHERE ${cashWhere}`, cashParams);

  const incoming = await many(`
    SELECT t.id, t.sent_at, fl.name AS from_name, tl.name AS to_name, t.to_location_id,
      (SELECT count(*) FROM transfer_items WHERE transfer_id=t.id)::int AS lines
    FROM transfers t JOIN locations fl ON fl.id=t.from_location_id JOIN locations tl ON tl.id=t.to_location_id
    WHERE t.status='in_transit' AND t.to_location_id = ANY($1::int[]) ORDER BY t.sent_at DESC LIMIT 10`, [ids]);

  const recent = await many(`
    SELECT m.created_at, m.change, m.reason, l.name AS location_name, i.name AS item_name, i.unit, u.name AS user_name
    FROM stock_movements m JOIN locations l ON l.id=m.location_id JOIN items i ON i.id=m.item_id LEFT JOIN users u ON u.id=m.user_id
    WHERE m.location_id = ANY($1::int[]) ORDER BY m.created_at DESC, m.id DESC LIMIT 12`, [ids]);

  res.json({ locations, counts, cash, incoming, recent });
}));

r.get('/audit', requireSuper, ah(async (req, res) => {
  const params = [];
  let where = '1=1';
  if (req.query.user_id) { params.push(Number(req.query.user_id)); where += ` AND a.user_id=$${params.length}`; }
  if (req.query.action) { params.push('%' + String(req.query.action) + '%'); where += ` AND a.action ILIKE $${params.length}`; }
  params.push(Math.min(Number(req.query.limit) || 200, 1000));
  params.push(Math.max(Number(req.query.offset) || 0, 0));
  res.json(await many(`SELECT a.*, u.name AS user_name, u.username FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id
    WHERE ${where} ORDER BY a.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params));
}));

export default r;
