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

export const DEFAULT_SETTINGS = {
  appName: 'KCC Vehicles', company: '', theme: 'orange', dark: false, autoLockMin: 15, showExcelToViewer: true,
  sections: { vehicles: true, moves: true, places: true, types: true, backup: true },
};
/** Settings without the password hash, safe to send to the screen. */
export function publicSettings(s) {
  const { passHash, passSalt, ...rest } = s || {};
  return { ...DEFAULT_SETTINGS, ...rest, sections: { ...DEFAULT_SETTINGS.sections, ...(rest.sections || {}) } };
}

/** Check a data object (from file / backup / import) and fill missing parts. Never drops records. */
export function normalize(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.vehicles)) throw new Error('Ye KCC Vehicles ka backup nahi hai / Not a KCC Vehicles backup');
  for (const k of ['types', 'places', 'moves']) if (!Array.isArray(d[k])) d[k] = [];
  d.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}), sections: { ...DEFAULT_SETTINGS.sections, ...(d.settings?.sections || {}) } };
  const maxId = Math.max(99, ...[d.types, d.places, d.vehicles, d.moves].flat().map((x) => Number(x.id) || 0));
  if (!(Number(d.nextId) > maxId)) d.nextId = maxId + 1;
  d.version = d.version || 1;
  return d;
}

const pad = (n) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const stamp = () => { const d = new Date(); return `${today()}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`; };

export function emptyData() {
  let id = 1;
  return {
    version: 1,
    nextId: 100,
    types: DEFAULT_TYPES.map(([name]) => ({ id: id++, name, icon: '' })), // icon '' = picked from the name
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
    const tries = [this.jsonPath, this.jsonPath + '.tmp'];
    const exists = tries.some((p) => fs.existsSync(p));
    // If the main file is damaged, fall back to the newest backup instead of starting empty.
    if (exists) tries.push(...this.listBackups().map((b) => path.join(this.backupDir, b.name + '.json')));
    for (const p of tries) {
      try {
        const d = normalize(JSON.parse(fs.readFileSync(p, 'utf8')));
        if (p !== this.jsonPath) this.writeJson(d);
        return d;
      } catch { /* try next */ }
    }
    if (exists) throw new Error('vehicles.json kharab hai aur koi backup nahi mila');
    const d = normalize(emptyData());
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
    return this.replaceData(JSON.parse(fs.readFileSync(path.join(this.backupDir, name + '.json'), 'utf8')), 'before-restore');
  }

  /** Replace all data with a backup. Current data is backed up first; the current password always stays. */
  replaceData(d, reason) {
    d = normalize(d);
    // Keep this PC's look & sections. Only on a fresh install (look never changed) take the backup's name/colour.
    const cur = this.data.settings || {};
    const freshLook = cur.appName === DEFAULT_SETTINGS.appName && !cur.company && cur.theme === DEFAULT_SETTINGS.theme && !cur.dark;
    d.settings = freshLook ? { ...d.settings } : { ...cur };
    delete d.settings.passHash; delete d.settings.passSalt;
    if (cur.passHash) { d.settings.passHash = cur.passHash; d.settings.passSalt = cur.passSalt; }
    this.backup(reason);
    this.data = d;
    this.changed();
    return { vehicles: d.vehicles.length, places: d.places.length, moves: d.moves.length };
  }

  /** Read an Excel file made by this app (Vehicles.xlsx or a backup .xlsx) back into data. */
  async fromExcel(buf) {
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(buf); } catch { throw new Error('Excel file khul nahi payi / Cannot read Excel file'); }
    const rows = (sheetName) => {
      const ws = wb.getWorksheet(sheetName);
      if (!ws) return [];
      const head = ws.getRow(1).values.map((v) => String(v ?? '').trim());
      const out = [];
      ws.eachRow((r, i) => {
        if (i === 1) return;
        const o = {};
        head.forEach((h, c) => { if (h) { const v = r.getCell(c).value; o[h] = v == null ? '' : (v.text ?? v.result ?? v).toString().replace(/^'/, '').trim(); } });
        out.push(o);
      });
      return out;
    };
    const ymd = (s) => { s = String(s || '').trim(); let m = s.match(/^(\d{2})-(\d{2})-(\d{4})$/); if (m) return `${m[3]}-${m[2]}-${m[1]}`; m = s.match(/^\d{4}-\d{2}-\d{2}/); return m ? m[0] : ''; };
    const all = rows('All Vehicles');
    if (!wb.getWorksheet('All Vehicles')) throw new Error('Isme "All Vehicles" sheet nahi hai — ye KCC Vehicles ki Excel nahi lagti');
    let id = 100;
    const types = []; const places = []; const vehicles = []; const moves = [];
    const typeId = (name) => { name = name || 'Other'; let t = types.find((x) => x.name.toLowerCase() === name.toLowerCase()); if (!t) types.push(t = { id: id++, name, icon: '' }); return t.id; };
    const kindOf = { site: 'site', godown: 'godown', office: 'office', workshop: 'workshop', other: 'other' };
    const placeId = (name, kind) => { if (!name || name === '—' || name === '(new)') return null; let p = places.find((x) => x.name.toLowerCase() === name.toLowerCase()); if (!p) places.push(p = { id: id++, name, kind: kind || 'site', active: true }); return p.id; };
    rows('Types').forEach((r) => r.Type && typeId(r.Type));
    rows('Sites & Places').forEach((r) => { if (r.Name) { const pid = placeId(r.Name, kindOf[String(r.Kind).toLowerCase()] || 'site'); places.find((p) => p.id === pid).active = r.Active !== 'No'; } });
    const statusOf = (s) => (/repair/i.test(s) ? 'repair' : /idle|khadi/i.test(s) ? 'idle' : /band|sold|off/i.test(s) ? 'off' : 'working');
    for (const r of all) {
      if (!r.Number && !r['Name / Model']) continue;
      vehicles.push({
        id: id++, typeId: typeId(r.Type), name: r['Name / Model'] || '', number: r.Number || '', placeId: placeId(r['Kahan hai (Location)']),
        since: ymd(r['Kab se (Since)']), status: statusOf(r.Status), ownership: /rent|kiraya/i.test(r['Own / Rent']) ? 'rent' : 'own',
        driver: r.Driver || '', driverPhone: r.Phone || '', insuranceUpto: ymd(r['Insurance upto']), pucUpto: ymd(r['PUC upto']),
        fitnessUpto: ymd(r['Fitness upto']), notes: r.Notes || '', createdAt: new Date().toISOString(),
      });
    }
    const hist = rows('Movement History').reverse(); // sheet is newest first
    hist.forEach((r, i) => {
      const v = vehicles.find((x) => (r.Number && x.number === r.Number) || (!r.Number && x.name === r.Vehicle));
      if (!v) return;
      moves.push({ id: id++, vehicleId: v.id, vehicleName: v.name, vehicleNumber: v.number, date: ymd(r.Date), fromPlaceId: placeId(r['From (Kahan se)']),
        fromName: r['From (Kahan se)'] || '(new)', toPlaceId: placeId(r['To (Kahan)']), toName: r['To (Kahan)'] || '', driver: r.Driver || '', note: r.Note || '',
        at: new Date(Date.now() - (hist.length - i) * 1000).toISOString() });
    });
    if (!places.length) DEFAULT_PLACES.forEach(([n, k]) => placeId(n, k));
    return { version: 1, nextId: id, types, places, vehicles, moves };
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
  wb.creator = d.settings?.appName || 'KCC Vehicles';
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
  title(sum, `${d.settings?.appName || 'KCC Vehicles'}${d.settings?.company ? ' — ' + d.settings.company : ''} — Summary`, 'Updated: ' + new Date().toLocaleString('en-IN'));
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
