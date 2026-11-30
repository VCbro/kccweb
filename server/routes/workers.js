import { Router } from 'express';
import { z } from 'zod';
import { many, one, tx } from '../lib/db.js';
import { ah, parse, bad, notFound } from '../lib/errors.js';
import { assertLocation, isAdmin, isSuper, locationScope } from '../lib/auth.js';
import { audit } from '../lib/audit.js';

const r = Router();
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['P', 'H', 'A', 'L', 'O'];

/** Supervisors never see wage rates. */
const strip = (user, w) => {
  if (isAdmin(user)) return w;
  const { daily_rate, ...rest } = w;
  return rest;
};

async function loadWorker(user, id) {
  const w = await one('SELECT * FROM workers WHERE id=$1', [id]);
  if (!w) throw notFound();
  assertLocation(user, w.location_id);
  return w;
}

const todayStr = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/* ---------- workers list / add / edit ---------- */

r.get('/', ah(async (req, res) => {
  const params = [];
  let where = '1=1' + locationScope(req.user, 'w.location_id', params);
  if (req.query.location_id) { params.push(Number(req.query.location_id)); where += ` AND w.location_id=$${params.length}`; }
  if (req.query.active === '1') where += ' AND w.active';
  const rows = await many(`
    SELECT w.*, l.name AS location_name,
      COALESCE((SELECT sum(amount) FROM cash_entries c WHERE c.worker_id=w.id AND c.kind='expense' AND c.status<>'rejected'),0) AS total_upad
    FROM workers w JOIN locations l ON l.id=w.location_id
    WHERE ${where} ORDER BY w.active DESC, w.name`, params);
  res.json(rows.map((w) => strip(req.user, w)));
}));

const body = z.object({
  location_id: z.number().int(),
  name: z.string().trim().min(1, 'Naam likhein').max(80),
  phone: z.string().trim().max(20).optional().nullable(),
  trade: z.string().trim().max(40).optional().nullable(),
  daily_rate: z.number().min(0).max(1e6).optional().nullable(),
  active: z.boolean().optional(),
});

r.post('/', ah(async (req, res) => {
  const b = parse(body, req.body);
  assertLocation(req.user, b.location_id);
  const dup = await one('SELECT 1 FROM workers WHERE location_id=$1 AND lower(name)=lower($2) AND active', [b.location_id, b.name]);
  if (dup) throw bad('Is naam ka worker pehle se hai / Worker with this name already exists');
  const w = await one(
    'INSERT INTO workers (location_id,name,phone,trade,daily_rate,created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [b.location_id, b.name, b.phone || null, b.trade || null, isAdmin(req.user) ? b.daily_rate ?? null : null, req.user.id]);
  await audit(req, 'worker_created', 'worker', w.id, b);
  res.status(201).json(strip(req.user, w));
}));

r.put('/:id', ah(async (req, res) => {
  const w = await loadWorker(req.user, Number(req.params.id));
  const b = parse(body.omit({ location_id: true }), req.body);
  // Supervisor's save must not wipe a rate set by admin
  const rate = isAdmin(req.user) ? b.daily_rate ?? null : w.daily_rate;
  const row = await one(
    'UPDATE workers SET name=$2, phone=$3, trade=$4, daily_rate=$5, active=COALESCE($6, active) WHERE id=$1 RETURNING *',
    [w.id, b.name, b.phone || null, b.trade || null, rate, b.active ?? null]);
  await audit(req, 'worker_updated', 'worker', w.id, { before: w, after: b });
  res.json(strip(req.user, row));
}));

r.delete('/:id', ah(async (req, res) => {
  if (!isSuper(req.user)) throw bad('Sirf Main Admin delete kar sakta hai. Worker ko "band" (inactive) karein');
  const w = await loadWorker(req.user, Number(req.params.id));
  const used = await one('SELECT (SELECT count(*) FROM attendance WHERE worker_id=$1) + (SELECT count(*) FROM cash_entries WHERE worker_id=$1) AS n', [w.id]);
  if (Number(used.n) > 0) throw bad('Is worker ki hazri/upad ka record hai, delete nahi ho sakta. Inactive karein');
  await one('DELETE FROM workers WHERE id=$1 RETURNING id', [w.id]);
  await audit(req, 'worker_deleted', 'worker', w.id, w);
  res.json({ ok: true });
}));

/* ---------- attendance ---------- */

/** Month register: workers + every marked day of the month. month = YYYY-MM */
r.get('/attendance', ah(async (req, res) => {
  const { location_id, month } = parse(z.object({
    location_id: z.coerce.number().int(),
    month: z.string().regex(/^\d{4}-\d{2}$/),
  }), req.query);
  assertLocation(req.user, location_id);
  const from = `${month}-01`;
  const workers = await many(`SELECT id, name, trade, active FROM workers WHERE location_id=$1
    AND (active OR EXISTS (SELECT 1 FROM attendance a WHERE a.worker_id=workers.id AND a.day >= $2::date AND a.day < ($2::date + interval '1 month')))
    ORDER BY name`, [location_id, from]);
  const marks = await many(`SELECT a.worker_id, to_char(a.day,'YYYY-MM-DD') AS day, a.status FROM attendance a JOIN workers w ON w.id=a.worker_id
    WHERE w.location_id=$1 AND a.day >= $2::date AND a.day < ($2::date + interval '1 month')`, [location_id, from]);
  res.json({ workers, marks });
}));

/** Save one day's attendance for many workers. status null = clear that day. */
r.post('/attendance', ah(async (req, res) => {
  const b = parse(z.object({
    location_id: z.number().int(),
    day: z.string().regex(dateRe),
    entries: z.array(z.object({ worker_id: z.number().int(), status: z.enum(STATUSES).nullable() })).min(1).max(500),
  }), req.body);
  assertLocation(req.user, b.location_id);
  if (b.day > todayStr()) throw bad('Aage ki tarikh ki hazri nahi bhar sakte / Cannot mark a future date');
  await tx(async (c) => {
    const ids = b.entries.map((e) => e.worker_id);
    const ok = await c.query('SELECT count(*)::int n FROM workers WHERE id = ANY($1::int[]) AND location_id=$2', [ids, b.location_id]);
    if (ok.rows[0].n !== new Set(ids).size) throw bad('Galat worker / Worker not at this site');
    for (const e of b.entries) {
      if (e.status) {
        await c.query(`INSERT INTO attendance (worker_id, day, status, marked_by) VALUES ($1,$2,$3,$4)
          ON CONFLICT (worker_id, day) DO UPDATE SET status=EXCLUDED.status, marked_by=EXCLUDED.marked_by, updated_at=now()`,
        [e.worker_id, b.day, e.status, req.user.id]);
      } else {
        await c.query('DELETE FROM attendance WHERE worker_id=$1 AND day=$2', [e.worker_id, b.day]);
      }
    }
    await audit(req, 'attendance_saved', 'location', b.location_id, { day: b.day, count: b.entries.length }, c);
  });
  res.json({ ok: true });
}));

/* ---------- worker ledger: attendance per month + upad (advance) ---------- */

r.get('/:id/ledger', ah(async (req, res) => {
  const w = await loadWorker(req.user, Number(req.params.id));
  const months = await many(`
    SELECT to_char(day,'YYYY-MM') AS month,
      count(*) FILTER (WHERE status='P')::int AS present,
      count(*) FILTER (WHERE status='H')::int AS half,
      count(*) FILTER (WHERE status='A')::int AS absent,
      count(*) FILTER (WHERE status='L')::int AS leave,
      count(*) FILTER (WHERE status='O')::int AS off
    FROM attendance WHERE worker_id=$1 GROUP BY 1 ORDER BY 1 DESC`, [w.id]);
  const upad = await many(`
    SELECT c.id, c.entry_date, c.amount, c.description, c.mode, c.status, u.name AS given_by
    FROM cash_entries c JOIN users u ON u.id=c.person_id
    WHERE c.worker_id=$1 AND c.status<>'rejected' ORDER BY c.entry_date DESC, c.id DESC`, [w.id]);
  const loc = await one('SELECT name FROM locations WHERE id=$1', [w.location_id]);
  const totalDays = months.reduce((s, m) => s + m.present + m.half / 2, 0);
  const totalUpad = upad.reduce((s, u) => s + u.amount, 0);
  const out = { worker: { ...strip(req.user, w), location_name: loc.name }, months, upad, totals: { days: totalDays, upad: totalUpad } };
  if (isAdmin(req.user)) {
    const rate = w.daily_rate || 0;
    for (const m of months) m.earned = (m.present + m.half / 2) * rate;
    out.totals.earned = totalDays * rate;
    out.totals.balance = out.totals.earned - totalUpad;
  }
  res.json(out);
}));

export default r;
