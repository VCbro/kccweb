// KCC Vehicles — runs on this PC only (127.0.0.1). Opens its own window; closing the window saves everything and exits.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Store, STATUSES, today } from './store.js';
import UI from './ui.html';

const PORT = Number(process.env.PORT || 4620);
const APP_ID = 'kcc-vehicles-1';

function isPackaged() {
  try { return require('node:sea').isSea(); } catch { return false; } // eslint-disable-line no-undef
}
// Data folder sits next to the .exe, so the whole folder can be copied to a pendrive as backup.
const baseDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR)
  : isPackaged() ? path.join(path.dirname(process.execPath), 'KCC-Vehicles-Data')
  : path.resolve('KCC-Vehicles-Data');

/* ------------------------------ helpers ------------------------------ */
const str = (v, max = 120) => (v == null ? '' : String(v).trim().slice(0, max));
const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
class Bad extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const must = (cond, msg) => { if (!cond) throw new Bad(msg); };

function open(target) {
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', target], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [target], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

/** Open as an app window (Edge/Chrome --app), else the normal browser. */
function openWindow(url) {
  if (process.env.NO_BROWSER) return;
  if (process.platform === 'win32') {
    const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    const candidates = pf.flatMap((p) => [path.join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(p, 'Google', 'Chrome', 'Application', 'chrome.exe')]);
    const exe = candidates.find((c) => fs.existsSync(c));
    if (exe) {
      spawn(exe, [`--app=${url}`, '--window-size=1280,820'], { detached: true, stdio: 'ignore' }).on('error', () => open(url)).unref();
      return;
    }
  }
  open(url);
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

const routes = {
  'GET /api/ping': () => ({ app: APP_ID }),
  'GET /api/data': () => ({
    ...store.data,
    meta: { dataDir: store.dir, excelPath: store.excelPath, excelError: store.excelError, lastSaved: store.lastSaved, today: today(), win: process.platform === 'win32' },
  }),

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

  'POST /api/places': (b) => {
    const name = str(b.name, 60);
    must(name, 'Naam likhein / Enter name');
    must(!store.data.places.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'Ye naam pehle se hai / Already exists');
    const p = { id: store.newId(), name, kind: ['site', 'godown', 'office', 'workshop', 'other'].includes(b.kind) ? b.kind : 'site', active: true };
    store.data.places.push(p);
    return p;
  },
  'PUT /api/places/:id': (b, id) => {
    const p = store.data.places.find((x) => x.id === id);
    must(p, 'Not found');
    const name = str(b.name, 60);
    must(name, 'Naam likhein / Enter name');
    must(!store.data.places.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()), 'Ye naam pehle se hai / Already exists');
    Object.assign(p, { name, kind: ['site', 'godown', 'office', 'workshop', 'other'].includes(b.kind) ? b.kind : p.kind, active: b.active !== false });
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
    const t = { id: store.newId(), name, icon: str(b.icon, 8) || '🚗' };
    store.data.types.push(t);
    return t;
  },
  'PUT /api/types/:id': (b, id) => {
    const t = store.data.types.find((x) => x.id === id);
    must(t, 'Not found');
    const name = str(b.name, 40);
    must(name, 'Naam likhein / Enter name');
    must(!store.data.types.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()), 'Ye type pehle se hai / Already exists');
    Object.assign(t, { name, icon: str(b.icon, 8) || t.icon });
    return t;
  },
  'DELETE /api/types/:id': (b, id) => {
    must(!store.data.vehicles.some((v) => v.typeId === id), 'Is type ki gaadi hai, delete nahi ho sakta / Vehicles use this type');
    store.data.types = store.data.types.filter((t) => t.id !== id);
    return { ok: true };
  },

  'GET /api/backups': () => store.listBackups(),
  'POST /api/backup': async () => { await store.saveExcel(); return { name: store.backup('manual') }; },
  'POST /api/restore': (b) => { store.restore(str(b.name, 120)); return { ok: true }; },
  'POST /api/open': (b) => {
    const target = b.what === 'excel' ? store.excelPath : b.what === 'backup' ? store.backupDir : store.dir;
    open(target);
    return { ok: true };
  },
  'POST /api/excel': async () => ({ ok: await store.saveExcel(), excelError: store.excelError }),
  'POST /api/quit': () => { setTimeout(() => shutdown('closed'), 100); return { ok: true }; },
};
const READ_ONLY = new Set(['GET /api/ping', 'GET /api/data', 'GET /api/backups', 'POST /api/backup', 'POST /api/open', 'POST /api/excel', 'POST /api/quit']);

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
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 1_000_000) { reject(new Bad('Too large', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Bad('Bad JSON')); } });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json; charset=utf-8') => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
    res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
  };
  try {
    // Only this PC: refuse other host names (blocks DNS-rebinding tricks from websites).
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1'].includes(host)) return send(403, { error: 'Forbidden' });
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
      return send(200, UI, 'text/html; charset=utf-8');
    }
    // Window hello/bye come from sendBeacon (no custom header possible); they only carry a random window id.
    if (req.method === 'POST' && (url.pathname === '/api/hello' || url.pathname === '/api/bye')) {
      const id = str((await readBody(req).catch(() => ({}))).id, 40);
      if (id) {
        if (url.pathname === '/api/hello') { windows.set(id, Date.now()); everSeen = true; } else if (windows.delete(id)) lastBye = Date.now();
      }
      return send(200, { ok: true });
    }
    if (url.pathname.startsWith('/api/') && req.method !== 'GET' && req.headers['x-app'] !== 'KCC') return send(403, { error: 'Forbidden' });

    const m = url.pathname.match(/^(\/api\/[a-z]+)(?:\/(\d+))?$/);
    const key = m && `${req.method} ${m[1]}${m[2] ? '/:id' : ''}`;
    const fn = key && routes[key];
    if (!fn) return send(404, { error: 'Not found' });
    const body = req.method === 'GET' ? {} : await readBody(req);
    const out = await fn(body, m[2] ? Number(m[2]) : undefined);
    if (!READ_ONLY.has(key)) store.changed();
    send(200, out);
  } catch (e) {
    send(e.code && Number.isInteger(e.code) ? e.code : 500, { error: e.message || 'Error' });
  }
});

let shuttingDown = false;
async function shutdown(why) {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    await store.saveExcel();
    store.backup(why);
    console.log('\n  Sab save ho gaya. Backup bana. App band ho rahi hai...');
  } catch (e) {
    console.error('Save error:', e.message);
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
    console.log('App pehle se chalu hai — window khol rahe hain.');
    openWindow(url);
    setTimeout(() => process.exit(0), 1500);
    return;
  }
  store = new Store(baseDir);
  store.backup('start');
  await store.saveExcel();
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} kisi aur program ne le rakha hai.` : e.message);
    setTimeout(() => process.exit(1), 15_000);
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`
  =====================================================
    KCC Vehicles chalu hai:  ${url}
    Data + Excel:  ${store.dir}
    App window band karte hi sab save hokar ye bhi band ho jayegi.
    (Ye kaali window band karne se bhi sab save hota hai.)
  =====================================================
`);
    openWindow(url);
  });
}

main();
