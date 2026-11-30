import { Router } from 'express';
import ExcelJS from 'exceljs';
import { many } from '../lib/db.js';
import { ah, bad } from '../lib/errors.js';
import { isAdmin, locationScope, requireSuper } from '../lib/auth.js';
import { buildBackup } from '../lib/backup.js';
import { audit } from '../lib/audit.js';

const r = Router();

function where(req, params, locCol, dateCol) {
  let w = '1=1' + locationScope(req.user, locCol, params);
  if (req.query.location_id) { params.push(Number(req.query.location_id)); w += ` AND ${locCol}=$${params.length}`; }
  if (dateCol && req.query.from) { params.push(String(req.query.from)); w += ` AND ${dateCol} >= $${params.length}`; }
  if (dateCol && req.query.to) { params.push(String(req.query.to)); w += ` AND ${dateCol} <= $${params.length}`; }
  return w;
}

const REPORTS = {
  stock: {
    title: 'Stock Report',
    columns: [['location', 'Jagah / Location', 24], ['type', 'Type', 10], ['category', 'Category', 16], ['item', 'Item', 28], ['qty', 'Qty', 12], ['unit', 'Unit', 10]],
    async rows(req) {
      const p = []; const w = where(req, p, 's.location_id');
      return many(`SELECT l.name AS location, l.type, i.category, i.name AS item, s.qty, i.unit
        FROM stock s JOIN locations l ON l.id=s.location_id JOIN items i ON i.id=s.item_id
        WHERE ${w} AND s.qty>0 ORDER BY l.type, l.name, i.category, i.name`, p);
    },
  },
  cash: {
    title: 'Cash / Kharcha Report',
    columns: [['date', 'Date', 12], ['location', 'Site', 22], ['person', 'Person', 18], ['kind', 'Type', 10], ['category', 'Category', 14], ['worker', 'Worker (upad)', 18],
      ['description', 'Details', 34], ['bill_no', 'Bill No', 12], ['received', 'Mila (In)', 14], ['spent', 'Kharcha (Out)', 14], ['status', 'Status', 10]],
    async rows(req) {
      const p = []; let w = where(req, p, 'c.location_id', 'c.entry_date');
      if (!isAdmin(req.user)) { p.push(req.user.id); w += ` AND c.person_id=$${p.length}`; }
      return many(`SELECT c.entry_date AS date, l.name AS location, u.name AS person, c.kind, c.category, w.name AS worker, c.description, c.bill_no,
        CASE WHEN c.kind='received' THEN c.amount END AS received, CASE WHEN c.kind='expense' THEN c.amount END AS spent, c.status
        FROM cash_entries c JOIN locations l ON l.id=c.location_id JOIN users u ON u.id=c.person_id LEFT JOIN workers w ON w.id=c.worker_id
        WHERE ${w} ORDER BY c.entry_date, c.id`, p);
    },
    totals: ['received', 'spent'],
  },
  receipts: {
    title: 'Invoices / Bills',
    columns: [['date', 'Invoice Date', 12], ['location', 'Site/Godown', 22], ['bill_no', 'Invoice No', 14], ['supplier', 'Company', 22], ['item', 'New stock item', 24],
      ['qty', 'Qty', 10], ['unit', 'Unit', 8], ['rate', 'Rate', 10], ['amount', 'Bill Amount', 14], ['status', 'Status', 10], ['by', 'Entry by', 16]],
    async rows(req) {
      const p = []; const w = where(req, p, 'r.location_id', 'r.receipt_date');
      return many(`SELECT r.receipt_date AS date, l.name AS location, r.bill_no, r.supplier, i.name AS item, ri.qty, i.unit, ri.rate, r.amount, r.status, u.name AS by
        FROM receipts r LEFT JOIN receipt_items ri ON ri.receipt_id=r.id LEFT JOIN items i ON i.id=ri.item_id JOIN locations l ON l.id=r.location_id JOIN users u ON u.id=r.created_by
        WHERE ${w} ORDER BY r.receipt_date, r.id, ri.id NULLS FIRST`, p);
    },
  },
  transfers: {
    title: 'Transfers / Challan',
    columns: [['id', 'Challan #', 10], ['date', 'Sent', 18], ['from', 'From', 20], ['to', 'To', 20], ['item', 'Item', 24], ['qty', 'Sent Qty', 10],
      ['received_qty', 'Received', 10], ['unit', 'Unit', 8], ['status', 'Status', 12], ['sent_by', 'Sent by', 16], ['received_by', 'Received by', 16]],
    async rows(req) {
      const p = []; let w = '1=1';
      if (!isAdmin(req.user)) { p.push(req.user.siteIds || []); w += ' AND (t.from_location_id = ANY($1::int[]) OR t.to_location_id = ANY($1::int[]))'; }
      if (req.query.location_id) { p.push(Number(req.query.location_id)); w += ` AND (t.from_location_id=$${p.length} OR t.to_location_id=$${p.length})`; }
      if (req.query.from) { p.push(String(req.query.from)); w += ` AND t.sent_at::date >= $${p.length}`; }
      if (req.query.to) { p.push(String(req.query.to)); w += ` AND t.sent_at::date <= $${p.length}`; }
      return many(`SELECT t.id, to_char(t.sent_at, 'YYYY-MM-DD HH24:MI') AS date, fl.name AS from, tl.name AS to, i.name AS item, ti.qty, ti.received_qty, i.unit, t.status,
        su.name AS sent_by, ru.name AS received_by
        FROM transfers t JOIN transfer_items ti ON ti.transfer_id=t.id JOIN items i ON i.id=ti.item_id
        JOIN locations fl ON fl.id=t.from_location_id JOIN locations tl ON tl.id=t.to_location_id
        JOIN users su ON su.id=t.sent_by LEFT JOIN users ru ON ru.id=t.received_by
        WHERE ${w} ORDER BY t.sent_at, t.id, ti.id`, p);
    },
  },
  movements: {
    title: 'Stock Ledger',
    columns: [['date', 'Date', 18], ['location', 'Location', 22], ['item', 'Item', 24], ['change', 'In/Out', 10], ['balance', 'Balance', 10], ['unit', 'Unit', 8], ['reason', 'Reason', 16], ['note', 'Note', 30], ['by', 'By', 16]],
    async rows(req) {
      const p = []; const w = where(req, p, 'm.location_id', 'm.created_at::date');
      return many(`SELECT to_char(m.created_at, 'YYYY-MM-DD HH24:MI') AS date, l.name AS location, i.name AS item, m.change, m.balance, i.unit, m.reason, m.note, u.name AS by
        FROM stock_movements m JOIN locations l ON l.id=m.location_id JOIN items i ON i.id=m.item_id LEFT JOIN users u ON u.id=m.user_id
        WHERE ${w} ORDER BY m.created_at, m.id LIMIT 20000`, p);
    },
  },
};

/** JSON (for on-screen table + print/PDF) */
/** Main Admin: everything in one Excel file, one sheet per godown/site. */
r.get('/backup.xlsx', requireSuper, ah(async (req, res) => {
  const wb = await buildBackup();
  await audit(req, 'backup_downloaded', 'report', null, { sheets: wb.worksheets.length });
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="BuildStock-backup-${stamp}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}));

r.get('/:kind', ah(async (req, res, next) => {
  if (req.params.kind.endsWith('.xlsx')) return next();
  const rep = REPORTS[req.params.kind];
  if (!rep) throw bad('Unknown report');
  res.json({ title: rep.title, columns: rep.columns.map(([key, label]) => ({ key, label })), rows: await rep.rows(req), totals: rep.totals || [] });
}));

/** Excel download */
r.get('/:kind.xlsx', ah(async (req, res) => {
  const rep = REPORTS[req.params.kind];
  if (!rep) throw bad('Unknown report');
  const rows = await rep.rows(req);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BuildStock';
  const ws = wb.addWorksheet(rep.title.slice(0, 30));
  ws.columns = rep.columns.map(([key, header, width]) => ({ key, header, width }));
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9480F' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  // Guard against spreadsheet formula injection from user-entered text
  const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);
  for (const row of rows) ws.addRow(Object.fromEntries(Object.entries(row).map(([k, v]) => [k, safe(v)])));
  if (rep.totals?.length) {
    const t = { [rep.columns[0][0]]: 'TOTAL' };
    for (const k of rep.totals) t[k] = rows.reduce((s, x) => s + (Number(x[k]) || 0), 0);
    const tr = ws.addRow(t);
    tr.font = { bold: true };
  }
  await audit(req, 'report_exported', 'report', null, { kind: req.params.kind, query: req.query });
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.kind}-${stamp}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}));

export default r;
