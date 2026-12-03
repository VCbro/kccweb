// KCC Vehicles — runs on this PC only (127.0.0.1) and shows itself in its own app window.
// Closing the window saves everything (json + Excel + backup) and exits.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { Store, STATUSES, today, DEFAULT_SETTINGS, publicSettings } from './store.js';
import { ICON_LIST, MATCH } from './icons.js';
import UI from './ui.html';

const PORT = Number(process.env.PORT || 4620);
const APP_ID = 'kcc-vehicles-1';
const PAGE = UI.replace('/*__ICONS__*/', `const ICONS = ${JSON.stringify(Object.fromEntries(ICON_LIST.map((i) => [i.key, [i.label, i.svg]])))};\n`
  + `const ICON_MATCH = ${JSON.stringify(MATCH.map(([re, k]) => [re.source, k]))};`);

function isPackaged() {
  try { return require('node:sea').isSea(); } catch { return false; } // eslint-disable-line no-undef
}
// Data folder sits next to the .exe, so the whole folder can be copied to a pendrive as backup.
const baseDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR)
  : isPackaged() ? path.join(path.dirname(process.execPath), 'KCC-Vehicles-Data')
  : path.resolve('KCC-Vehicles-Data');

/* ------------------------------ log file + error popup (the exe has no black window) ------------------------------ */
const logFile = path.join(baseDir, 'app-log.txt');
function log(...a) {
  const line = `[${new Date().toLocaleString('en-IN')}] ${a.map((x) => (x instanceof Error ? x.stack : String(x))).join(' ')}\n`;
  try {
    fs.mkdirSync(baseDir, { recursive: true });
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 300_000) fs.renameSync(logFile, logFile + '.old');
    fs.appendFileSync(logFile, line);
  } catch { /* ignore */ }
  try { process.stdout.write(line); } catch { /* no console */ }
}
function popup(msg) {
  log('POPUP', msg);
  if (process.platform !== 'win32') return;
  const ps = "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($env:KCC_MSG, 'KCC Vehicles') | Out-Null";
  try { spawn('powershell', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, KCC_MSG: msg } }).unref(); } catch { /* ignore */ }
}
process.on('uncaughtException', (e) => { log('ERROR', e); });
process.on('unhandledRejection', (e) => { log('ERROR', e); });

/* ------------------------------ helpers ------------------------------ */
const str = (v, max = 120) => (v == null ? '' : String(v).trim().slice(0, max));
const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
class Bad extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const must = (cond, msg) => { if (!cond) throw new Bad(msg); };
const iconValue = (v, fallback) => { const s = str(v, 24); return /^svg:[a-z]+$/.test(s) || (s && s.length <= 8 && !s.startsWith('svg')) ? s : fallback; };

function open(target) {
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', target], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [target], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

/** Own app window: Edge (or Chrome) with its own private profile, no address bar, no tabs. */
let windowProc = null;
function openWindow(url) {
  if (process.env.NO_BROWSER) return;
  if (process.platform === 'win32') {
    const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    const candidates = pf.flatMap((p) => [path.join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(p, 'Google', 'Chrome', 'Application', 'chrome.exe')]);
    const exe = candidates.find((c) => fs.existsSync(c));
    if (exe) {
      const profile = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'KCC-Vehicles', 'window');
      const started = Date.now();
      windowProc = spawn(exe, [`--app=${url}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
        '--disable-features=Translate,msEdgeSidebarV2,msUndersideButton', '--disable-extensions', '--window-size=1280,820'], { stdio: 'ignore' });
      windowProc.on('error', (e) => { log('window error', e); open(url); });
      // When the app window is closed, its browser process ends -> save and exit.
      // (this private profile's browser process only ends when its last window is closed; a quick exit = hand-off, ignore)
      windowProc.on('exit', () => { if (Date.now() - started > 4000 && !shuttingDown) setTimeout(() => shutdown('closed'), 1500); });
      return;
    }
  }
  open(url);
}

/* ------------------------------ password lock ------------------------------ */
// Without the password the app is view-only. Unlocking gives a token that expires after N idle minutes.
const sessions = new Map(); // token -> last used ms
let wrongTries = 0; let blockedUntil = 0;
const hashPass = (pass, salt) => crypto.scryptSync(String(pass), salt, 32).toString('hex');
function checkPass(pass) {
  const s = store.data.settings;
  if (!s.passHash) return false;
  const a = Buffer.from(hashPass(pass, s.passSalt), 'hex'); const b = Buffer.from(s.passHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function setPass(pass) {
  must(String(pass || '').length >= 4, 'Password kam se kam 4 akshar ka ho / At least 4 characters');
  must(String(pass).length <= 64, 'Password bahut lamba hai / Too long');
  const salt = crypto.randomBytes(16).toString('hex');
  store.data.settings.passSalt = salt;
  store.data.settings.passHash = hashPass(pass, salt);
  sessions.clear();
}
function newToken() { const t = crypto.randomBytes(24).toString('hex'); sessions.set(t, Date.now()); return t; }
function tokenOk(t) {
  if (!t || !sessions.has(t)) return false;
  const idle = (store.data.settings.autoLockMin || 15) * 60_000;
  if (Date.now() - sessions.get(t) > idle) { sessions.delete(t); return false; }
  sessions.set(t, Date.now());
  return true;
}

/* ------------------------------ data ops ------------------------------ */
let store;

function vehicleFrom(body, old = {}) {
  const d = store.data;
  const v = {
    ...old,
    typeId: Number(body.typeId),
    name: str(body.name, 80),
    number: str(body.number, 30).toUpperCase(),
    status: STATUSES.includes(body.status) ? body.status : 'working',
    ownership: body.ownership === 'rent' ? 'rent' : 'own',
    driver: str(body.driver, 60),
    driverPhone: str(body.driverPhone, 20),
    insuranceUpto: date(body.insuranceUpto),
    pucUpto: date(body.pucUpto),
    fitnessUpto: date(body.fitnessUpto),
    notes: str(body.notes, 500),
  };
  must(d.types.some((t) => t.id === v.typeId), 'Type chunein / Select type');
  must(v.name || v.number, 'Naam ya number likhein / Enter name or number');
  if (v.number) {
    const dup = d.vehicles.find((x) => x.id !== old.id && x.number && x.number.replace(/\W/g, '') === v.number.replace(/\W/g, ''));
    must(!dup, `Ye number pehle se hai / Number already exists: ${v.number}`);
  }
  return v;
}

function placeName(id) { return store.data.places.find((p) => p.id === id)?.name || '—'; }

function moveVehicles({ vehicleIds, toPlaceId, date: day, driver, note }) {
  const d = store.data;
  const to = d.places.find((p) => p.id === Number(toPlaceId));
  must(to, 'Kahan bhejna hai chunein / Select where');
  const ids = [...new Set((vehicleIds || []).map(Number))];
  must(ids.length, 'Gaadi chunein / Select vehicle');
  const when = date(day) || today();
  must(when <= today(), 'Aage ki date nahi / No future date');
  const out = [];
  for (const id of ids) {
    const v = d.vehicles.find((x) => x.id === id);
    must(v, 'Gaadi nahi mili / Vehicle not found');
    if (v.placeId === to.id) continue;
    const m = {
      id: store.newId(), vehicleId: v.id, vehicleName: v.name, vehicleNumber: v.number, date: when,
      fromPlaceId: v.placeId ?? null, fromName: v.placeId ? placeName(v.placeId) : '(new)',
      toPlaceId: to.id, toName: to.name, driver: str(driver, 60), note: str(note, 300), at: new Date().toISOString(),
    };
    d.moves.push(m);
    v.placeId = to.id;
    v.since = when;
    if (m.driver) v.driver = m.driver;
    out.push(m);
  }
  return out;
}

const KINDS = ['site', 'godown', 'office', 'workshop', 'other'];
const THEMES = ['orange', 'blue', 'green', 'purple', 'red', 'teal'];
const SECTION_KEYS = ['vehicles', 'moves', 'places', 'types', 'backup'];

// Routes anyone may use (view only). Everything else needs the password token.
const OPEN = new Set(['GET /api/ping', 'GET /api/data', 'GET /api/backups', 'GET /api/export', 'POST /api/backup', 'POST /api/open',
  'POST /api/excel', 'POST /api/quit', 'POST /api/unlock', 'POST /api/lock', 'POST /api/setpass']);
// Routes that do not change data (no save needed).
const NO_SAVE = new Set(['GET /api/ping', 'GET /api/data', 'GET /api/backups', 'GET /api/export', 'POST /api/backup', 'POST /api/open',
  'POST /api/excel', 'POST /api/quit', 'POST /api/unlock', 'POST /api/lock', 'POST /api/import', 'POST /api/restore']);

const routes = {
  'GET /api/ping': () => ({ app: APP_ID }),
  'GET /api/data': (b, id, ctx) => {
    const { settings, ...rest } = store.data;
    return {
      ...rest,
      settings: publicSettings(settings),
      meta: {
        dataDir: store.dir, excelPath: store.excelPath, excelError: store.excelError, lastSaved: store.lastSaved, today: today(),
        hasPassword: Boolean(settings.passHash), unlocked: tokenOk(ctx.token),
      },
    };
  },

  /* --- lock --- */
  'POST /api/unlock': (b) => {
    must(store.data.settings.passHash, 'NO_PASSWORD');
    if (Date.now() < blockedUntil) throw new Bad(`Bahut galat try. ${Math.ceil((blockedUntil - Date.now()) / 1000)} second baad / Too many tries, wait`, 429);
    if (!checkPass(b.password)) {
      wrongTries += 1;
      if (wrongTries >= 5) { blockedUntil = Date.now() + 60_000; wrongTries = 0; }
      log('wrong password');
      throw new Bad('Galat password / Wrong password', 401);
    }
    wrongTries = 0;
    return { token: newToken() };
  },
  'POST /api/lock': (b, id, ctx) => { sessions.delete(ctx.token); return { ok: true }; },
  // First password can be set by anyone (only when none exists); changing it needs the unlocked token.
  'POST /api/setpass': (b, id, ctx) => {
    must(!store.data.settings.passHash || tokenOk(ctx.token), 'Pehle unlock karein / Unlock first');
    setPass(b.password);
    store.changed();
    return { token: newToken() };
  },
  'PUT /api/settings': (b) => {
    const s = store.data.settings;
    s.appName = str(b.appName, 40) || DEFAULT_SETTINGS.appName;
    s.company = str(b.company, 60);
    s.theme = THEMES.includes(b.theme) ? b.theme : s.theme;
    s.dark = Boolean(b.dark);
    s.autoLockMin = [5, 10, 15, 30, 60, 120].includes(Number(b.autoLockMin)) ? Number(b.autoLockMin) : s.autoLockMin;
    s.sections = Object.fromEntries(SECTION_KEYS.map((k) => [k, b.sections?.[k] !== false]));
    s.showExcelToViewer = b.showExcelToViewer !== false;
    return publicSettings(s);
  },

  /* --- vehicles --- */
  'POST /api/vehicles': (b) => {
    const v = { id: store.newId(), ...vehicleFrom(b), placeId: null, since: '', createdAt: new Date().toISOString() };
    store.data.vehicles.push(v);
    if (b.placeId) moveVehicles({ vehicleIds: [v.id], toPlaceId: b.placeId, date: b.since, note: 'Nayi gaadi / New vehicle' });
    return v;
  },
  'PUT /api/vehicles/:id': (b, id) => {
    const i = store.data.vehicles.findIndex((x) => x.id === id);
    must(i >= 0, 'Not found');
    store.data.vehicles[i] = vehicleFrom(b, store.data.vehicles[i]);
    return store.data.vehicles[i];
  },
  'DELETE /api/vehicles/:id': (b, id) => {
    const d = store.data;
    must(d.vehicles.some((x) => x.id === id), 'Not found');
    d.vehicles = d.vehicles.filter((x) => x.id !== id);
    d.moves = d.moves.filter((m) => m.vehicleId !== id);
    return { ok: true };
  },
  'POST /api/move': (b) => ({ moved: moveVehicles(b).length }),
  'DELETE /api/moves/:id': (b, id) => {
    const d = store.data;
    const m = d.moves.find((x) => x.id === id);
    must(m, 'Not found');
    // Undo only the latest move of that vehicle, so "where it is now" stays right.
    const latest = d.moves.filter((x) => x.vehicleId === m.vehicleId).sort((a, c) => (a.date + a.at < c.date + c.at ? 1 : -1))[0];
    must(latest.id === m.id, 'Sirf aakhri entry hata sakte hain / Only the latest move of a vehicle can be undone');
    const v = d.vehicles.find((x) => x.id === m.vehicleId);
    if (v) {
      v.placeId = m.fromPlaceId;
      const prev = d.moves.filter((x) => x.vehicleId === v.id && x.id !== m.id).sort((a, c) => (a.date + a.at < c.date + c.at ? 1 : -1))[0];
      v.since = prev?.date || '';
    }
    d.moves = d.moves.filter((x) => x.id !== id);
    return { ok: true };
  },

  /* --- places & types --- */
  'POST /api/places': (b) => {
    const name = str(b.name, 60);
    must(name, 'Naam likhein / Enter name');
    must(!store.data.places.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'Ye naam pehle se hai / Already exists');
    const p = { id: store.newId(), name, kind: KINDS.includes(b.kind) ? b.kind : 'site', active: true };
    store.data.places.push(p);
    return p;
  },
  'PUT /api/places/:id': (b, id) => {
    const p = store.data.places.find((x) => x.id === id);
    must(p, 'Not found');
    const name = str(b.name, 60);
    must(name, 'Naam likhein / Enter name');
    must(!store.data.places.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()), 'Ye naam pehle se hai / Already exists');
    Object.assign(p, { name, kind: KINDS.includes(b.kind) ? b.kind : p.kind, active: b.active !== false });
    return p;
  },
  'DELETE /api/places/:id': (b, id) => {
    const d = store.data;
    must(!d.vehicles.some((v) => v.placeId === id), 'Yahan gaadi khadi hai. Pehle gaadi hatayein, ya "Band" karein / Vehicles are here; move them or mark inactive');
    must(!d.moves.some((m) => m.toPlaceId === id || m.fromPlaceId === id), 'Iska history hai — delete nahi, "Band (inactive)" karein / Has history: mark inactive instead');
    d.places = d.places.filter((p) => p.id !== id);
    return { ok: true };
  },
  'POST /api/types': (b) => {
    const name = str(b.name, 40);
    must(name, 'Naam likhein / Enter name');
    must(!store.data.types.some((t) => t.name.toLowerCase() === name.toLowerCase()), 'Ye type pehle se hai / Already exists');
    const t = { id: store.newId(), name, icon: iconValue(b.icon, '') };
    store.data.types.push(t);
    return t;
  },
  'PUT /api/types/:id': (b, id) => {
    const t = store.data.types.find((x) => x.id === id);
    must(t, 'Not found');
    const name = str(b.name, 40);
    must(name, 'Naam likhein / Enter name');
    must(!store.data.types.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()), 'Ye type pehle se hai / Already exists');
    Object.assign(t, { name, icon: iconValue(b.icon, t.icon) });
    return t;
  },
  'DELETE /api/types/:id': (b, id) => {
    must(!store.data.vehicles.some((v) => v.typeId === id), 'Is type ki gaadi hai, delete nahi ho sakta / Vehicles use this type');
    store.data.types = store.data.types.filter((t) => t.id !== id);
    return { ok: true };
  },

  /* --- backup --- */
  'GET /api/backups': () => store.listBackups(),
  'POST /api/backup': async () => { await store.saveExcel(); return { name: store.backup('manual') }; },
  'POST /api/restore': (b) => { store.restore(str(b.name, 120)); return { ok: true }; },
  // Bring in a backup file chosen by the user (.json or .xlsx made by this app), e.g. from a pendrive.
  'POST /api/import': async (b) => {
    const name = str(b.fileName, 200).toLowerCase();
    const buf = Buffer.from(String(b.base64 || ''), 'base64');
    must(buf.length > 10, 'File khali hai / Empty file');
    let d;
    if (name.endsWith('.json')) {
      try { d = JSON.parse(buf.toString('utf8')); } catch { throw new Bad('Ye sahi backup file nahi hai / Not a valid backup file'); }
    } else if (name.endsWith('.xlsx')) {
      d = await store.fromExcel(buf);
    } else throw new Bad('Sirf .json ya .xlsx backup file / Only .json or .xlsx');
    const res = store.replaceData(d, 'before-import');
    return { ok: true, ...res };
  },
  'POST /api/open': (b) => {
    const target = b.what === 'excel' ? store.excelPath : b.what === 'backup' ? store.backupDir : store.dir;
    open(target);
    return { ok: true };
  },
  'POST /api/excel': async () => ({ ok: await store.saveExcel(), excelError: store.excelError }),
  'POST /api/quit': () => { setTimeout(() => shutdown('closed'), 100); return { ok: true }; },
};

/* ------------------------------ window tracking ------------------------------ */
// The page says "hello" every 15 s and "bye" when its window closes.
// When no window is left, everything is saved, backed up, and the app exits.
const windows = new Map();
let everSeen = false;
let lastBye = 0;
setInterval(() => {
  const now = Date.now();
  for (const [id, seen] of windows) if (now - seen > 150_000) windows.delete(id);
  if (everSeen && windows.size === 0 && now - lastBye > 6_000 && !shuttingDown) shutdown('closed');
}, 2_000).unref();

/* ------------------------------ server ------------------------------ */
function readBody(req, limit = 40_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Bad('File bahut badi hai / Too large', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Bad('Bad JSON')); } });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json; charset=utf-8', extra = {}) => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', ...extra });
    res.end(type.startsWith('application/json') && typeof body !== 'string' ? JSON.stringify(body) : body);
  };
  try {
    // Only this PC: refuse other host names (blocks DNS-rebinding tricks from websites).
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1'].includes(host)) return send(403, { error: 'Forbidden' });
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
      return send(200, PAGE, 'text/html; charset=utf-8');
    }
    // Window hello/bye come from sendBeacon (no custom header possible); they only carry a random window id.
    if (req.method === 'POST' && (url.pathname === '/api/hello' || url.pathname === '/api/bye')) {
      const id = str((await readBody(req, 2000).catch(() => ({}))).id, 40);
      if (id) {
        if (url.pathname === '/api/hello') { windows.set(id, Date.now()); everSeen = true; } else if (windows.delete(id)) lastBye = Date.now();
      }
      return send(200, { ok: true });
    }
    if (url.pathname === '/api/export' && req.method === 'GET') {
      const { passHash, passSalt, ...safeSettings } = store.data.settings;
      const file = `KCC-Vehicles-Backup_${today()}.json`;
      return send(200, JSON.stringify({ ...store.data, settings: safeSettings }, null, 1), 'application/json; charset=utf-8',
        { 'Content-Disposition': `attachment; filename="${file}"` });
    }
    if (url.pathname.startsWith('/api/') && req.method !== 'GET' && req.headers['x-app'] !== 'KCC') return send(403, { error: 'Forbidden' });

    const m = url.pathname.match(/^(\/api\/[a-z]+)(?:\/(\d+))?$/);
    const key = m && `${req.method} ${m[1]}${m[2] ? '/:id' : ''}`;
    const fn = key && routes[key];
    if (!fn) return send(404, { error: 'Not found' });
    const ctx = { token: str(req.headers['x-token'], 100) };
    if (!OPEN.has(key) && !tokenOk(ctx.token)) return send(401, { error: 'LOCKED' });
    const body = req.method === 'GET' ? {} : await readBody(req);
    const out = await fn(body, m[2] ? Number(m[2]) : undefined, ctx);
    if (!NO_SAVE.has(key) && key !== 'POST /api/setpass') store.changed();
    send(200, out);
  } catch (e) {
    if (!(e instanceof Bad)) log('ERROR', req.method, req.url, e);
    send(e instanceof Bad ? e.code : 500, { error: e.message || 'Error' });
  }
});

let shuttingDown = false;
async function shutdown(why) {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    await store.saveExcel();
    store.backup(why);
    log('Saved, backup made, closing.');
  } catch (e) {
    log('Save error', e);
  }
  process.exit(0);
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => shutdown('closed'));

async function alreadyRunning() {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/ping`, { signal: AbortSignal.timeout(1500) });
    return (await r.json()).app === APP_ID;
  } catch { return false; }
}

async function main() {
  const url = `http://localhost:${PORT}/`;
  if (await alreadyRunning()) {
    log('Already running, opening window.');
    openWindow(url);
    setTimeout(() => process.exit(0), 3000);
    return;
  }
  try {
    store = new Store(baseDir);
  } catch (e) {
    popup('Data file khul nahi payi. KCC-Vehicles-Data\\Backup se purana backup wapas laayein.\n\n' + e.message);
    setTimeout(() => process.exit(1), 3000);
    return;
  }
  // Forgot password? Put an empty file named RESET-PASSWORD.txt in KCC-Vehicles-Data and start the app.
  const reset = path.join(baseDir, 'RESET-PASSWORD.txt');
  if (fs.existsSync(reset)) {
    delete store.data.settings.passHash; delete store.data.settings.passSalt;
    store.changed();
    fs.rmSync(reset, { force: true });
    log('Password removed via RESET-PASSWORD.txt');
  }
  store.backup('start');
  await store.saveExcel();
  server.on('error', (e) => {
    popup(e.code === 'EADDRINUSE' ? `Port ${PORT} kisi aur program ne le rakha hai. PC restart karke dobara kholein.` : e.message);
    setTimeout(() => process.exit(1), 5000);
  });
  server.listen(PORT, '127.0.0.1', () => {
    log(`KCC Vehicles started: ${url}  data: ${store.dir}`);
    openWindow(url);
  });
}

main();
