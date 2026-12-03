// Data for KCC Vehicles.
//  - vehicles.json : the main data file (written safely after every change)
//  - Vehicles.xlsx : the same data as Excel (updated after every change and when the app closes)
//  - Backup/       : a dated copy (json + xlsx) on every start and every close, last 200 kept
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';

export const DEFAULT_TYPES = [
  ['Bike', '🏍️'], ['JCB', '🚜'], ['Hitachi', '🏗️'], ['Fiori', '🚛'], ['Mixer', '🌀'],
  ['Tractor', '🚜'], ['Trailer', '🚚'], ['Tanker', '🛢️'],
];
export const DEFAULT_PLACES = [['Office', 'office'], ['Godown / Yard', 'godown'], ['Workshop / Repair', 'workshop']];
export const STATUSES = ['working', 'idle', 'repair', 'off'];
const STATUS_LABEL = { working: 'Working / Chalu', idle: 'Idle / Khadi', repair: 'Repair', off: 'Band / Sold' };
const KIND_LABEL = { site: 'Site', godown: 'Godown', office: 'Office', workshop: 'Workshop', other: 'Other' };
const KEEP_BACKUPS = 200;

const pad = (n) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const stamp = () => { const d = new Date(); return `${today()}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`; };

export function emptyData() {
  let id = 1;
  return {
    version: 1,
    nextId: 100,
    types: DEFAULT_TYPES.map(([name, icon]) => ({ id: id++, name, icon })),
    places: DEFAULT_PLACES.map(([name, kind]) => ({ id: id++, name, kind, active: true })),
    vehicles: [],
    moves: [],
  };
}

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.backupDir = path.join(dir, 'Backup');
    this.jsonPath = path.join(dir, 'vehicles.json');
    this.excelPath = path.join(dir, 'Vehicles.xlsx');
    this.excelError = null;
    this.lastSaved = null;
    this.timer = null;
    fs.mkdirSync(this.backupDir, { recursive: true });
    this.data = this.load();
  }

  load() {
    for (const p of [this.jsonPath, this.jsonPath + '.tmp']) {
      try {
        const d = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (d && Array.isArray(d.vehicles)) return d;
      } catch { /* try next */ }
    }
    const d = emptyData();
    this.writeJson(d);
    return d;
  }

  writeJson(d = this.data) {
    const tmp = this.jsonPath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(d, null, 1));
    fs.renameSync(tmp, this.jsonPath); // atomic: never a half-written file
  }

  newId() { return this.data.nextId++; }

  /** Call after every change: json now, Excel a moment later. */
  changed() {
    this.writeJson();
    this.lastSaved = new Date().toISOString();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.saveExcel().catch(() => {}), 800);
  }

  async saveExcel() {
    clearTimeout(this.timer);
    const buf = await buildWorkbook(this.data).xlsx.writeBuffer();
    try {
      fs.writeFileSync(this.excelPath, Buffer.from(buf));
      this.excelError = null;
    } catch (e) {
      // Usually: the Excel file is open in Excel. Data is still safe in vehicles.json; retry later.
      this.excelError = e.code === 'EBUSY' || e.code === 'EPERM' ? 'locked' : e.message;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.saveExcel().catch(() => {}), 10_000);
    }
    return !this.excelError;
  }

  /** Copy json + Excel into Backup/ with date-time in the name. Sync, so it also works while closing. */
  backup(reason = 'auto') {
    const base = `Vehicles_${stamp()}_${reason}`;
    fs.copyFileSync(this.jsonPath, path.join(this.backupDir, base + '.json'));
    if (fs.existsSync(this.excelPath)) {
      try { fs.copyFileSync(this.excelPath, path.join(this.backupDir, base + '.xlsx')); } catch { /* Excel open: json is enough */ }
    }
    const old = this.listBackups().slice(KEEP_BACKUPS);
    for (const b of old) {
      for (const ext of ['.json', '.xlsx']) fs.rmSync(path.join(this.backupDir, b.name + ext), { force: true });
    }
    return base;
  }

  listBackups() {
    return fs.readdirSync(this.backupDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const name = f.slice(0, -5);
        const st = fs.statSync(path.join(this.backupDir, f));
        return { name, at: st.mtime.toISOString(), size: st.size, excel: fs.existsSync(path.join(this.backupDir, name + '.xlsx')) };
      })
      .sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  restore(name) {
    if (!/^[\w.-]+$/.test(name)) throw new Error('Bad backup name');
    const d = JSON.parse(fs.readFileSync(path.join(this.backupDir, name + '.json'), 'utf8'));
    if (!Array.isArray(d.vehicles)) throw new Error('Not a vehicles backup');
    this.backup('before-restore');
    this.data = d;
    this.changed();
  }
}

/* ------------------------------ Excel ------------------------------ */

const HEAD = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9480F' } } };
const dmy = (s) => (s ? s.split('-').reverse().join('-') : ''); // 2026-12-03 -> 03-12-2026
const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v); // no formula injection

function table(ws, columns, rows, startRow) {
  const r0 = startRow ?? (ws.rowCount ? ws.rowCount + 2 : 1);
  const head = ws.getRow(r0);
  columns.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header;
    cell.font = HEAD.font;
    cell.fill = HEAD.fill;
    cell.alignment = { vertical: 'middle' };
    const col = ws.getColumn(i + 1);
    col.width = Math.max(col.width || 0, c.width || 14);
  });
  rows.forEach((row, ri) => {
    const xr = ws.getRow(r0 + 1 + ri);
    row.forEach((v, i) => { xr.getCell(i + 1).value = safe(v ?? ''); });
    if (ri % 2) row.forEach((_, i) => { xr.getCell(i + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF4EC' } }; });
  });
  return r0;
}

function title(ws, text, sub) {
  const r = ws.rowCount ? ws.rowCount + 2 : 1;
  ws.getCell(r, 1).value = text;
  ws.getCell(r, 1).font = { bold: true, size: 14, color: { argb: 'FFD9480F' } };
  if (sub) { ws.getCell(r + 1, 1).value = sub; ws.getCell(r + 1, 1).font = { italic: true, color: { argb: 'FF6B665F' } }; }
}

function sheetName(base, used) {
  let n = base.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || 'Sheet';
  let k = n; let i = 2;
  while (used.has(k.toLowerCase())) k = `${n.slice(0, 25)} ${i++}`;
  used.add(k.toLowerCase());
  return k;
}

export function expiring(v, days = 30) {
  const out = [];
  const lim = new Date(); lim.setDate(lim.getDate() + days);
  const limS = `${lim.getFullYear()}-${pad(lim.getMonth() + 1)}-${pad(lim.getDate())}`;
  for (const [k, label] of [['insuranceUpto', 'Insurance'], ['pucUpto', 'PUC'], ['fitnessUpto', 'Fitness']]) {
    if (v[k] && v[k] <= limS && v.status !== 'off') out.push({ key: k, label, date: v[k], expired: v[k] < today() });
  }
  return out;
}

export function buildWorkbook(d) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'KCC Vehicles';
  wb.created = new Date();
  const used = new Set();
  const typeOf = Object.fromEntries(d.types.map((t) => [t.id, t]));
  const placeOf = Object.fromEntries(d.places.map((p) => [p.id, p]));
  const tName = (v) => typeOf[v.typeId]?.name || '?';
  const pName = (v) => placeOf[v.placeId]?.name || '—';
  const vehicles = [...d.vehicles].sort((a, b) => tName(a).localeCompare(tName(b)) || (a.number || '').localeCompare(b.number || ''));
  const live = vehicles.filter((v) => v.status !== 'off');
  const vRow = (v, i) => [i + 1, tName(v), v.name, v.number, pName(v), STATUS_LABEL[v.status] || v.status, dmy(v.since),
    v.driver, v.driverPhone, v.ownership === 'rent' ? 'Rent / Kiraya' : 'Own / Apna', dmy(v.insuranceUpto), dmy(v.pucUpto), dmy(v.fitnessUpto), v.notes];
  const vCols = [
    { header: '#', width: 5 }, { header: 'Type', width: 12 }, { header: 'Name / Model', width: 20 }, { header: 'Number', width: 15 },
    { header: 'Kahan hai (Location)', width: 22 }, { header: 'Status', width: 15 }, { header: 'Kab se (Since)', width: 13 },
    { header: 'Driver', width: 16 }, { header: 'Phone', width: 13 }, { header: 'Own / Rent', width: 13 },
    { header: 'Insurance upto', width: 14 }, { header: 'PUC upto', width: 12 }, { header: 'Fitness upto', width: 12 }, { header: 'Notes', width: 30 },
  ];

  // 1. Summary
  const sum = wb.addWorksheet(sheetName('Summary', used));
  title(sum, 'KCC Vehicles — Summary', 'Updated: ' + new Date().toLocaleString('en-IN'));
  sum.getCell(4, 1).value = 'Total vehicles (chalu)'; sum.getCell(4, 2).value = live.length; sum.getCell(4, 2).font = { bold: true, size: 14 };
  sum.getCell(5, 1).value = 'In repair'; sum.getCell(5, 2).value = live.filter((v) => v.status === 'repair').length;
  sum.getCell(6, 1).value = 'Band / Sold'; sum.getCell(6, 2).value = vehicles.length - live.length;
  table(sum, [{ header: 'Type', width: 26 }, { header: 'Total', width: 10 }],
    d.types.map((t) => [`${t.name}`, live.filter((v) => v.typeId === t.id).length]), 8);
  // Matrix: places x types
  const places = d.places.filter((p) => live.some((v) => v.placeId === p.id) || p.active !== false);
  title(sum, 'Kahan kya hai — Location x Type');
  table(sum, [{ header: 'Location', width: 26 }, ...d.types.map((t) => ({ header: t.name, width: 10 })), { header: 'Total', width: 10 }],
    places.map((p) => {
      const here = live.filter((v) => v.placeId === p.id);
      return [p.name, ...d.types.map((t) => here.filter((v) => v.typeId === t.id).length || ''), here.length];
    }));
  const alerts = live.flatMap((v) => expiring(v).map((x) => [tName(v), v.number || v.name, x.label, dmy(x.date), x.expired ? 'EXPIRED' : 'Soon']));
  if (alerts.length) {
    title(sum, 'Papers expiring in 30 days / expired');
    table(sum, [{ header: 'Type' }, { header: 'Vehicle' }, { header: 'Paper' }, { header: 'Upto' }, { header: 'State' }], alerts);
  }

  // 2. All vehicles
  const all = wb.addWorksheet(sheetName('All Vehicles', used), { views: [{ state: 'frozen', ySplit: 1 }] });
  table(all, vCols, vehicles.map(vRow), 1);
  all.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: vCols.length } };

  // 3. Movement history
  const mv = wb.addWorksheet(sheetName('Movement History', used), { views: [{ state: 'frozen', ySplit: 1 }] });
  const vOf = Object.fromEntries(d.vehicles.map((v) => [v.id, v]));
  const moves = [...d.moves].sort((a, b) => (a.date + a.at < b.date + b.at ? 1 : -1));
  table(mv, [{ header: 'Date', width: 12 }, { header: 'Type', width: 12 }, { header: 'Vehicle', width: 20 }, { header: 'Number', width: 15 },
    { header: 'From (Kahan se)', width: 22 }, { header: 'To (Kahan)', width: 22 }, { header: 'Driver', width: 16 }, { header: 'Note', width: 30 }],
  moves.map((m) => { const v = vOf[m.vehicleId] || {}; return [dmy(m.date), typeOf[v.typeId]?.name || '', v.name || m.vehicleName, v.number || m.vehicleNumber, m.fromName, m.toName, m.driver, m.note]; }), 1);
  mv.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 8 } };

  // 4. Lists
  const pl = wb.addWorksheet(sheetName('Sites & Places', used));
  table(pl, [{ header: 'Name', width: 28 }, { header: 'Kind', width: 12 }, { header: 'Active', width: 8 }, { header: 'Vehicles now', width: 13 }],
    d.places.map((p) => [p.name, KIND_LABEL[p.kind] || p.kind, p.active === false ? 'No' : 'Yes', live.filter((v) => v.placeId === p.id).length]), 1);
  const ty = wb.addWorksheet(sheetName('Types', used));
  table(ty, [{ header: 'Type', width: 22 }, { header: 'Vehicles', width: 10 }], d.types.map((t) => [t.name, live.filter((v) => v.typeId === t.id).length]), 1);

  // 5. One sheet per location (new site = new sheet automatically)
  for (const p of d.places) {
    const here = vehicles.filter((v) => v.placeId === p.id);
    const hist = moves.filter((m) => m.toPlaceId === p.id || m.fromPlaceId === p.id);
    if (!here.length && !hist.length) continue;
    const ws = wb.addWorksheet(sheetName(`${p.kind === 'site' ? 'S' : 'P'} - ${p.name}`, used));
    title(ws, `${p.name}  (${KIND_LABEL[p.kind] || p.kind})`, `Vehicles here now: ${here.filter((v) => v.status !== 'off').length}`);
    if (here.length) table(ws, vCols, here.map(vRow), 4);
    if (hist.length) {
      title(ws, 'Aana-Jaana (in / out)');
      table(ws, [{ header: 'Date' }, { header: 'In/Out' }, { header: 'Vehicle' }, { header: 'Number' }, { header: 'From' }, { header: 'To' }, { header: 'Note' }],
        hist.map((m) => { const v = vOf[m.vehicleId] || {}; return [dmy(m.date), m.toPlaceId === p.id ? 'IN' : 'OUT', v.name || m.vehicleName, v.number || m.vehicleNumber, m.fromName, m.toName, m.note]; }));
    }
  }
  return wb;
}
