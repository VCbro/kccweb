import ExcelJS from 'exceljs';
import { many } from './db.js';

/**
 * One Excel file with everything: summary, all stock, all invoices, all cash, challans, users,
 * and one sheet per godown/site (new sites automatically get their own sheet).
 */
const HEAD_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9480F' } };
const SECTION_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE8D9' } };
const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);
const STATUS = { P: 'Present', H: 'Half day', A: 'Absent', L: 'Leave (raja)', O: 'Off (chhutti)' };

function uniqueSheetName(wb, raw) {
  const base = raw.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Sheet';
  let name = base;
  for (let i = 2; wb.getWorksheet(name); i++) name = `${base.slice(0, 26)} ${i}`;
  return name;
}

/** Flat table sheet. columns: [key, header, width] */
function tableSheet(wb, title, columns, rows) {
  const ws = wb.addWorksheet(uniqueSheetName(wb, title));
  ws.columns = columns.map(([key, header, width]) => ({ key, header, width: width || 14 }));
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h.fill = HEAD_FILL;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const r of rows) ws.addRow(Object.fromEntries(columns.map(([k]) => [k, safe(r[k])])));
  return ws;
}

/** Writes a titled block (heading row, header row, data rows, optional total) under the previous one. */
function section(ws, title, columns, rows, totals = []) {
  if (ws.rowCount > 0) ws.addRow([]);
  const t = ws.addRow([title]);
  t.font = { bold: true, size: 12 };
  t.getCell(1).fill = SECTION_FILL;
  const h = ws.addRow(columns.map(([, header]) => header));
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h.eachCell((c) => { c.fill = HEAD_FILL; });
  if (!rows.length) ws.addRow(['(none)']).font = { italic: true, color: { argb: 'FF888888' } };
  for (const r of rows) ws.addRow(columns.map(([k]) => safe(r[k])));
  if (totals.length && rows.length) {
    const tr = ws.addRow(columns.map(([k], i) => (i === 0 ? 'TOTAL' : totals.includes(k) ? rows.reduce((s, x) => s + (Number(x[k]) || 0), 0) : null)));
    tr.font = { bold: true };
  }
  columns.forEach(([, header, width], i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(col.width || 10, width || 14, String(header).length + 2);
  });
}

export async function buildBackup() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BuildStock';
  wb.created = new Date();

  const locations = await many(`
    SELECT l.*, (SELECT string_agg(u.name, ', ') FROM site_assignments sa JOIN users u ON u.id=sa.user_id WHERE sa.location_id=l.id) AS supervisor,
      (SELECT count(*) FROM stock s WHERE s.location_id=l.id AND s.qty>0)::int AS item_types,
      COALESCE((SELECT sum(amount) FROM cash_entries c WHERE c.location_id=l.id AND c.kind='received' AND c.status<>'rejected'),0) AS cash_received,
      COALESCE((SELECT sum(amount) FROM cash_entries c WHERE c.location_id=l.id AND c.kind='expense' AND c.status<>'rejected'),0) AS cash_spent,
      COALESCE((SELECT sum(amount) FROM cash_entries c WHERE c.location_id=l.id AND c.category='upad' AND c.status<>'rejected'),0) AS upad,
      COALESCE((SELECT sum(amount) FROM cash_entries c WHERE c.location_id=l.id AND c.category='diesel' AND c.status<>'rejected'),0) AS diesel,
      COALESCE((SELECT sum(amount) FROM receipts r WHERE r.location_id=l.id AND r.status<>'rejected'),0) AS invoices_total,
      (SELECT count(*) FROM receipts r WHERE r.location_id=l.id)::int AS invoices,
      (SELECT count(*) FROM workers w WHERE w.location_id=l.id AND w.active)::int AS workers
    FROM locations l ORDER BY l.type, l.name`);
  for (const l of locations) l.balance = l.cash_received - l.cash_spent;

  // ---- 1. Summary
  const sum = tableSheet(wb, 'Summary', [
    ['type', 'Type', 9], ['name', 'Name', 26], ['status', 'Status', 9], ['supervisor', 'Supervisor', 18], ['item_types', 'Stock item types', 10],
    ['invoices', 'Invoices', 9], ['invoices_total', 'Invoice amount', 14], ['cash_received', 'Cash received', 14], ['cash_spent', 'Cash spent', 14],
    ['upad', 'of which Upad', 13], ['diesel', 'of which Diesel/Petrol', 13], ['balance', 'Balance in hand', 14], ['workers', 'Active workers', 9],
  ], locations);
  sum.insertRow(1, [`BuildStock full backup — ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`]);
  sum.getRow(1).font = { bold: true, size: 13 };
  sum.views = [{ state: 'frozen', ySplit: 2 }];

  // ---- 2. Stock matrix (item x location)
  const stock = await many(`SELECT s.location_id, s.item_id, s.qty, i.name, i.category, i.unit FROM stock s JOIN items i ON i.id=s.item_id WHERE s.qty>0 ORDER BY i.category, i.name`);
  const withStock = locations.filter((l) => stock.some((s) => s.location_id === l.id));
  const matrix = new Map();
  for (const s of stock) {
    if (!matrix.has(s.item_id)) matrix.set(s.item_id, { name: s.name, category: s.category, unit: s.unit, total: 0 });
    const row = matrix.get(s.item_id);
    row['l' + s.location_id] = s.qty;
    row.total += s.qty;
  }
  tableSheet(wb, 'Stock (All)', [['category', 'Category', 18], ['name', 'Item', 26], ['unit', 'Unit', 8],
    ...withStock.map((l) => ['l' + l.id, `${l.type === 'godown' ? 'G' : 'S'}: ${l.name}`, 14]), ['total', 'TOTAL', 12]], [...matrix.values()]);

  // ---- 3. Items master
  tableSheet(wb, 'Items', [['id', 'ID', 6], ['name', 'Item', 28], ['name_hi', 'Hindi', 18], ['category', 'Category', 18], ['unit', 'Unit', 8], ['returnable', 'Returnable', 10], ['active', 'Active', 8]],
    await many('SELECT * FROM items ORDER BY category, name'));

  // ---- 4. All invoices
  const invoices = await many(`
    SELECT r.id, r.location_id, r.receipt_date, l.name AS location, r.bill_no, r.supplier, r.vehicle_no, r.amount, r.status, r.note,
      u.name AS entry_by, au.name AS approved_by,
      (SELECT string_agg(i.name || ' ' || ri.qty || ' ' || i.unit, ', ') FROM receipt_items ri JOIN items i ON i.id=ri.item_id WHERE ri.receipt_id=r.id) AS new_stock
    FROM receipts r JOIN locations l ON l.id=r.location_id JOIN users u ON u.id=r.created_by LEFT JOIN users au ON au.id=r.approved_by
    ORDER BY r.receipt_date, r.id`);
  const invCols = [['receipt_date', 'Invoice date', 12], ['location', 'Site/Godown', 22], ['bill_no', 'Invoice No', 14], ['supplier', 'Company', 24],
    ['amount', 'Amount', 13], ['new_stock', 'New stock added', 30], ['vehicle_no', 'Vehicle', 12], ['status', 'Status', 10], ['entry_by', 'Entry by', 16], ['approved_by', 'Approved by', 16], ['note', 'Note', 24]];
  tableSheet(wb, 'Invoices (All)', invCols, invoices);

  // ---- 5. All cash
  const cash = await many(`
    SELECT c.*, l.name AS location, p.name AS person, w.name AS worker,
      CASE WHEN c.kind='received' THEN c.amount END AS received, CASE WHEN c.kind='expense' THEN c.amount END AS spent
    FROM cash_entries c JOIN locations l ON l.id=c.location_id JOIN users p ON p.id=c.person_id LEFT JOIN workers w ON w.id=c.worker_id
    ORDER BY c.entry_date, c.id`);
  const cashCols = [['entry_date', 'Date', 12], ['location', 'Site', 22], ['person', 'Supervisor/Person', 18], ['category', 'Category', 14], ['worker', 'Worker (upad)', 16],
    ['description', 'Details', 30], ['bill_no', 'Bill No', 10], ['mode', 'Mode', 8], ['received', 'Received (In)', 13], ['spent', 'Spent (Out)', 13], ['status', 'Status', 10]];
  tableSheet(wb, 'Cash (All)', cashCols, cash);

  // ---- 6. Challans
  const transfers = await many(`
    SELECT t.id, t.from_location_id, t.to_location_id, to_char(t.sent_at,'YYYY-MM-DD HH24:MI') AS sent, fl.name AS from_name, tl.name AS to_name,
      i.name AS item, ti.qty, ti.received_qty, i.unit, CASE WHEN ti.from_tracked THEN 'stock' ELSE 'typed/new' END AS source, t.status,
      su.name AS sent_by, ru.name AS received_by, t.vehicle_no, t.receive_note
    FROM transfers t JOIN transfer_items ti ON ti.transfer_id=t.id JOIN items i ON i.id=ti.item_id
    JOIN locations fl ON fl.id=t.from_location_id JOIN locations tl ON tl.id=t.to_location_id
    JOIN users su ON su.id=t.sent_by LEFT JOIN users ru ON ru.id=t.received_by ORDER BY t.sent_at, t.id, ti.id`);
  const trCols = [['id', 'Challan #', 9], ['sent', 'Sent', 16], ['from_name', 'From', 20], ['to_name', 'To', 20], ['item', 'Item', 24], ['qty', 'Sent', 9],
    ['received_qty', 'Received', 9], ['unit', 'Unit', 7], ['source', 'From stock?', 10], ['status', 'Status', 11], ['sent_by', 'Sent by', 15], ['received_by', 'Received by', 15], ['vehicle_no', 'Vehicle', 12], ['receive_note', 'Note', 26]];
  tableSheet(wb, 'Challans (All)', trCols, transfers);

  // ---- 7. Users (no passwords)
  tableSheet(wb, 'Users', [['name', 'Name', 20], ['username', 'Username', 14], ['role', 'Role', 14], ['phone', 'Phone', 13], ['sites', 'Sites', 26], ['active', 'Active', 8], ['last_login_at', 'Last login', 20]],
    await many(`SELECT u.*, (SELECT string_agg(l.name, ', ') FROM site_assignments sa JOIN locations l ON l.id=sa.location_id WHERE sa.user_id=u.id) AS sites FROM users u ORDER BY role, name`));

  // ---- 8. One sheet per godown / site
  const workers = await many(`SELECT w.*,
      COALESCE((SELECT sum(amount) FROM cash_entries c WHERE c.worker_id=w.id AND c.status<>'rejected'),0) AS total_upad
    FROM workers w ORDER BY w.name`);
  const att = await many(`SELECT a.worker_id, to_char(a.day,'YYYY-MM') AS month, a.status, count(*)::int AS n FROM attendance a GROUP BY 1,2,3`);
  const ledger = await many(`SELECT m.location_id, to_char(m.created_at,'YYYY-MM-DD HH24:MI') AS date, i.name AS item, m.change, m.balance, i.unit, m.reason, m.note, u.name AS by
    FROM stock_movements m JOIN items i ON i.id=m.item_id LEFT JOIN users u ON u.id=m.user_id ORDER BY m.created_at, m.id`);

  for (const l of locations) {
    const ws = wb.addWorksheet(uniqueSheetName(wb, `${l.type === 'godown' ? 'G' : 'S'} - ${l.name}`));
    ws.addRow([`${l.type === 'godown' ? 'GODOWN' : 'SITE'}: ${l.name}`]).font = { bold: true, size: 14 };
    ws.addRow([`Address: ${l.address || '-'}`, `Status: ${l.status}`, `Supervisor: ${l.supervisor || '-'}`, `Start: ${l.start_date || '-'}`]);
    if (l.type === 'site') {
      ws.addRow([`Cash received: ${l.cash_received}`, `Spent: ${l.cash_spent}`, `Balance: ${l.balance}`, `Upad: ${l.upad}`, `Diesel/Petrol: ${l.diesel}`]);
    }

    section(ws, 'STOCK', [['category', 'Category', 18], ['name', 'Item', 26], ['qty', 'Qty', 10], ['unit', 'Unit', 8]],
      stock.filter((s) => s.location_id === l.id));
    section(ws, 'INVOICES / BILLS', invCols.filter(([k]) => k !== 'location'), invoices.filter((r) => r.location_id === l.id), ['amount']);

    const myCash = cash.filter((c) => c.location_id === l.id);
    if (myCash.length || l.type === 'site') {
      section(ws, 'CASH: RECEIVED & EXPENSES', cashCols.filter(([k]) => k !== 'location'), myCash, ['received', 'spent']);
      const byCat = {};
      for (const c of myCash.filter((x) => x.kind === 'expense' && x.status !== 'rejected')) byCat[c.category || 'other'] = (byCat[c.category || 'other'] || 0) + c.amount;
      section(ws, 'EXPENSE BY CATEGORY', [['category', 'Category', 18], ['total', 'Total', 13]],
        Object.entries(byCat).map(([category, total]) => ({ category, total })), ['total']);
    }

    const myWorkers = workers.filter((w) => w.location_id === l.id);
    if (myWorkers.length) {
      const rows = myWorkers.map((w) => {
        const a = att.filter((x) => x.worker_id === w.id);
        const c = (s) => a.filter((x) => x.status === s).reduce((t, x) => t + x.n, 0);
        const days = c('P') + c('H') / 2;
        return { ...w, P: c('P'), H: c('H'), A: c('A'), L: c('L'), O: c('O'), days, earned: w.daily_rate ? days * w.daily_rate : null,
          balance: w.daily_rate ? days * w.daily_rate - w.total_upad : null, active: w.active ? 'yes' : 'no' };
      });
      section(ws, 'WORKERS (total attendance & upad)', [['name', 'Worker', 20], ['trade', 'Work', 12], ['phone', 'Phone', 12], ['daily_rate', 'Rate/day', 10],
        ['P', 'Present', 8], ['H', 'Half', 7], ['A', 'Absent', 7], ['L', 'Leave', 7], ['O', 'Off', 6], ['days', 'Paid days', 9], ['earned', 'Earned', 11],
        ['total_upad', 'Upad given', 11], ['balance', 'Balance', 11], ['active', 'Active', 7]], rows, ['total_upad', 'earned', 'balance']);

      const monthly = [];
      for (const w of myWorkers) {
        const months = [...new Set(att.filter((x) => x.worker_id === w.id).map((x) => x.month))].sort();
        for (const m of months) {
          const row = { worker: w.name, month: m };
          for (const s of Object.keys(STATUS)) row[s] = att.find((x) => x.worker_id === w.id && x.month === m && x.status === s)?.n || 0;
          monthly.push(row);
        }
      }
      section(ws, 'ATTENDANCE BY MONTH', [['worker', 'Worker', 20], ['month', 'Month', 9], ...Object.entries(STATUS).map(([k, v]) => [k, v, 10])], monthly);

      const upad = myCash.filter((c) => c.worker_id);
      section(ws, 'UPAD (ADVANCE) LEDGER', [['entry_date', 'Date', 12], ['worker', 'Worker', 18], ['amount', 'Amount', 11], ['description', 'Details', 30], ['status', 'Status', 10]],
        upad, ['amount']);
    }

    section(ws, 'CHALLANS (IN / OUT)', trCols, transfers.filter((t) => t.from_location_id === l.id || t.to_location_id === l.id));
    section(ws, 'STOCK LEDGER (every in/out)', [['date', 'Date', 16], ['item', 'Item', 24], ['change', 'In/Out', 9], ['balance', 'Balance', 9], ['unit', 'Unit', 7], ['reason', 'Reason', 14], ['note', 'Note', 26], ['by', 'By', 15]],
      ledger.filter((m) => m.location_id === l.id));
  }
  return wb;
}
