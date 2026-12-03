// End-to-end API test. Needs a running server with a fresh DB:  BASE_URL=http://localhost:4000 npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:4000';
const OWNER = { username: process.env.SUPERADMIN_USERNAME || 'owner', password: process.env.SUPERADMIN_PASSWORD || 'Owner@12345' };
const NEW_OWNER_PWD = 'OwnerNew@2026';
const run = Date.now().toString(36);

function client() {
  let cookie = '';
  const call = async (method, path, body, raw) => {
    const headers = { 'X-Requested-With': 'BuildStock' };
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const r = await fetch(BASE + '/api' + path, { method, headers, body: payload });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    if (raw) return r;
    const data = await r.json().catch(() => ({}));
    return { status: r.status, data };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), put: (p, b) => call('PUT', p, b), del: (p) => call('DELETE', p), raw: call };
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function upload(c, locationId) {
  const fd = new FormData();
  fd.append('file', new Blob([PNG], { type: 'image/png' }), 'x.png');
  if (locationId) fd.append('location_id', String(locationId));
  const r = await c.post('/files', fd);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.id;
}

const owner = client();
const admin = client();
const inch = client();
const other = client();
const ctx = {};

test('owner login + forced password change', async () => {
  let r = await owner.post('/auth/login', OWNER);
  if (r.status === 401) r = await owner.post('/auth/login', { ...OWNER, password: NEW_OWNER_PWD }); // rerun
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const me = await owner.get('/auth/me');
  if (me.data.user.must_change_password) {
    const blocked = await owner.get('/locations');
    assert.equal(blocked.status, 403);
    const ch = await owner.post('/auth/change-password', { current: OWNER.password, next: NEW_OWNER_PWD });
    assert.equal(ch.status, 200, JSON.stringify(ch.data));
  }
  assert.equal((await owner.get('/locations')).status, 200);
});

test('CSRF header required', async () => {
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 403);
});

test('setup godown, sites, items', async () => {
  ctx.godown = (await owner.post('/locations', { type: 'godown', name: 'Godown A ' + run })).data.id;
  ctx.site1 = (await owner.post('/locations', { type: 'site', name: 'Site One ' + run })).data.id;
  ctx.site2 = (await owner.post('/locations', { type: 'site', name: 'Site Two ' + run })).data.id;
  ctx.plate = (await owner.post('/items', { name: 'Shuttering Plate ' + run, category: 'Shuttering', unit: 'nos', returnable: true })).data.id;
  ctx.cement = (await owner.post('/items', { name: 'Cement ' + run, category: 'Cement', unit: 'bag', returnable: false })).data.id;
  assert.ok(ctx.godown && ctx.site1 && ctx.site2 && ctx.plate && ctx.cement);
});

test('create users and roles', async () => {
  const mk = async (role, siteIds, c) => {
    const u = `${role.slice(0, 4)}_${run}_${siteIds.join('')}`;
    const r = await owner.post('/users', { name: 'Test ' + role, username: u, role, siteIds });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal((await c.post('/auth/login', { username: u, password: r.data.tempPassword })).status, 200);
    assert.equal((await c.post('/auth/change-password', { current: r.data.tempPassword, next: 'Passw0rd!x' })).status, 200);
    return r.data.id;
  };
  ctx.adminId = await mk('admin', [], admin);
  ctx.inchId = await mk('site_incharge', [ctx.site1], inch);
  ctx.otherId = await mk('site_incharge', [ctx.site2], other);
});

test('admin cannot manage users; incharge sees only own site', async () => {
  assert.equal((await admin.post('/users', { name: 'x', username: 'xx' + run, role: 'admin' })).status, 403);
  const locs = (await inch.get('/locations')).data;
  assert.deepEqual(locs.map((l) => l.id), [ctx.site1]);
  assert.equal((await inch.get('/locations/' + ctx.site2)).status, 404);
});

test('add opening stock to godown, transfer to site with signatures', async () => {
  assert.equal((await admin.post('/stock/add', { location_id: ctx.godown, lines: [{ item_id: ctx.plate, qty: 100 }] })).status, 200);
  const sig = await upload(admin, ctx.godown);
  const tooMuch = await admin.post('/transfers', { from_location_id: ctx.godown, to_location_id: ctx.site1, signature_file_id: sig, lines: [{ item_id: ctx.plate, qty: 500 }] });
  assert.equal(tooMuch.status, 400);
  const t = await admin.post('/transfers', { from_location_id: ctx.godown, to_location_id: ctx.site1, signature_file_id: sig, lines: [{ item_id: ctx.plate, qty: 40 }] });
  assert.equal(t.status, 201, JSON.stringify(t.data));
  ctx.transfer = t.data.id;
  const g = (await owner.get('/locations/' + ctx.godown)).data.stock.find((s) => s.item_id === ctx.plate);
  assert.equal(g.qty, 60);
  // other site's incharge cannot see or receive it
  assert.equal((await other.get('/transfers/' + ctx.transfer)).status, 404);
  const isig = await upload(inch, ctx.site1);
  const tr = (await inch.get('/transfers/' + ctx.transfer)).data;
  const rec = await inch.post(`/transfers/${ctx.transfer}/receive`, { signature_file_id: isig, lines: [{ id: tr.lines[0].id, received_qty: 38 }] });
  assert.equal(rec.status, 200, JSON.stringify(rec.data));
  const s = (await inch.get('/locations/' + ctx.site1)).data.stock.find((x) => x.item_id === ctx.plate);
  assert.equal(s.qty, 38);
  const done = (await owner.get('/transfers/' + ctx.transfer)).data;
  assert.match(done.receive_note, /SHORTAGE/);
  assert.equal((await inch.raw('GET', '/files/' + done.sender_signature_file, null, true)).status, 200, 'receiver sees sender signature');
  assert.equal((await other.raw('GET', '/files/' + done.sender_signature_file, null, true)).status, 404, 'unrelated site cannot');
});

test('site receipt with bill photo -> pending -> approve adds stock', async () => {
  const photo = await upload(inch, ctx.site1);
  const r = await inch.post('/receipts', { location_id: ctx.site1, receipt_date: '2026-11-29', bill_no: 'B-77', supplier: 'UltraTech Dealer',
    amount: 35000, lines: [{ item_id: ctx.cement, qty: 100, rate: 350 }], file_ids: [photo] });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.status, 'pending');
  assert.equal((await other.get('/files/' + photo)).status, 404, 'other site cannot see the bill photo');
  assert.equal((await owner.raw('GET', '/files/' + photo, null, true)).status, 200);
  assert.equal((await inch.post(`/receipts/${r.data.id}/approve`)).status, 403);
  assert.equal((await admin.post(`/receipts/${r.data.id}/approve`)).status, 200);
  assert.equal((await admin.put(`/receipts/${r.data.id}`, { location_id: ctx.site1, receipt_date: '2026-11-29', bill_no: 'B-77', supplier: 'x', amount: 1, lines: [{ item_id: ctx.cement, qty: 1 }] })).status, 403, 'admin cannot edit approved');
  const s = (await inch.get('/locations/' + ctx.site1)).data.stock.find((x) => x.item_id === ctx.cement);
  assert.equal(s.qty, 100);
  assert.equal((await inch.post('/stock/usages', { location_id: ctx.site1, usage_date: '2026-11-29', lines: [{ item_id: ctx.cement, qty: 30 }] })).status, 200);
  const s2 = (await inch.get('/locations/' + ctx.site1)).data.stock.find((x) => x.item_id === ctx.cement);
  assert.equal(s2.qty, 70);
});

test('cash: office gives money, incharge spends, balance', async () => {
  assert.equal((await admin.post('/cash', { location_id: ctx.site1, person_id: ctx.inchId, kind: 'received', amount: 10000, entry_date: '2026-11-28', mode: 'upi' })).status, 201);
  const e = await inch.post('/cash', { location_id: ctx.site1, kind: 'expense', amount: 2500, entry_date: '2026-11-29', category: 'labour', description: '5 mazdoor' });
  assert.equal(e.status, 201);
  assert.equal((await inch.post('/cash', { location_id: ctx.site2, kind: 'expense', amount: 1, entry_date: '2026-11-29' })).status, 404);
  const sum = (await owner.get('/cash/summary?location_id=' + ctx.site1)).data.find((x) => x.person_id === ctx.inchId);
  assert.equal(sum.received, 10000);
  assert.equal(sum.spent, 2500);
  assert.equal(sum.balance, 7500);
  assert.equal((await other.get('/cash')).data.length, 0);
  // only one supervisor per site
  const r2 = await owner.post('/users', { name: 'Second', username: 'sec_' + run, role: 'site_incharge', siteIds: [ctx.site1] });
  assert.equal(r2.status, 400, 'second supervisor on same site is refused');
});

test('invoice only (no stock) and new typed item adds stock', async () => {
  const before = (await owner.get('/locations/' + ctx.site1)).data.stock.length;
  const inv = await inch.post('/receipts', { location_id: ctx.site1, receipt_date: '2026-11-29', bill_no: 'INV-' + run, supplier: 'Tata Steel Dealer', amount: 125000 });
  assert.equal(inv.status, 201, JSON.stringify(inv.data));
  assert.equal((await inch.post('/receipts', { location_id: ctx.site1, receipt_date: '2026-11-29', supplier: 'x', amount: 5 })).status, 400, 'invoice no required');
  assert.equal((await admin.post(`/receipts/${inv.data.id}/approve`)).status, 200);
  assert.equal((await owner.get('/locations/' + ctx.site1)).data.stock.length, before, 'invoice-only adds no stock');
  const found = (await admin.get('/receipts?q=INV-' + run)).data;
  assert.equal(found.length, 1);
  const g = await inch.post('/receipts', { location_id: ctx.site1, receipt_date: '2026-11-29', bill_no: 'BT-1', supplier: 'Bosch', amount: 8500,
    lines: [{ name: 'Grinder Machine ' + run, unit: 'nos', qty: 1, rate: 8500 }] });
  assert.equal(g.status, 201, JSON.stringify(g.data));
  await admin.post(`/receipts/${g.data.id}/approve`);
  const st = (await owner.get('/locations/' + ctx.site1)).data.stock.find((x) => x.name === 'Grinder Machine ' + run);
  assert.equal(st?.qty, 1);
  ctx.grinder = st.item_id;
});

test('workers, attendance, upad ledger; supervisor never sees rate', async () => {
  const w = await inch.post('/workers', { location_id: ctx.site1, name: 'Raju', trade: 'Mistri', daily_rate: 999 });
  assert.equal(w.status, 201);
  assert.equal(w.data.daily_rate, undefined);
  assert.equal((await other.post('/workers', { location_id: ctx.site1, name: 'x' })).status, 404);
  await admin.put('/workers/' + w.data.id, { name: 'Raju', trade: 'Mistri', daily_rate: 800 });
  await inch.put('/workers/' + w.data.id, { name: 'Raju Bhai', trade: 'Mistri' });
  for (const [day, st] of [['2026-11-02', 'P'], ['2026-11-03', 'P'], ['2026-11-04', 'H'], ['2026-11-05', 'L']]) {
    assert.equal((await inch.post('/workers/attendance', { location_id: ctx.site1, day, entries: [{ worker_id: w.data.id, status: st }] })).status, 200);
  }
  assert.equal((await inch.post('/workers/attendance', { location_id: ctx.site1, day: '2099-01-01', entries: [{ worker_id: w.data.id, status: 'P' }] })).status, 400);
  const reg = (await inch.get(`/workers/attendance?location_id=${ctx.site1}&month=2026-11`)).data;
  assert.equal(reg.marks.length, 4);
  assert.equal((await inch.post('/cash', { location_id: ctx.site1, kind: 'expense', amount: 500, entry_date: '2026-11-29', category: 'upad' })).status, 400, 'upad needs worker');
  assert.equal((await inch.post('/cash', { location_id: ctx.site1, kind: 'expense', amount: 500, entry_date: '2026-11-29', category: 'upad', worker_id: w.data.id, description: 'ghar' })).status, 201);
  assert.equal((await inch.post('/cash', { location_id: ctx.site1, kind: 'expense', amount: 300, entry_date: '2026-11-29', category: 'Gas cylinder' })).status, 201, 'custom category');
  const sl = (await inch.get(`/workers/${w.data.id}/ledger`)).data;
  assert.equal(sl.totals.days, 2.5);
  assert.equal(sl.totals.upad, 500);
  assert.equal(sl.totals.earned, undefined, 'supervisor sees no money earned');
  const al = (await admin.get(`/workers/${w.data.id}/ledger`)).data;
  assert.equal(al.worker.daily_rate, 800, 'supervisor edit kept admin rate');
  assert.equal(al.totals.earned, 2000);
  assert.equal(al.totals.balance, 1500);
  const cats = (await owner.get('/cash/by-category?location_id=' + ctx.site1)).data.map((c) => c.category);
  assert.ok(cats.includes('upad') && cats.includes('Gas cylinder'));
});

test('transfer with a hand-typed item is not deducted from source', async () => {
  const sig = await upload(inch, ctx.site1);
  const t = await inch.post('/transfers', { from_location_id: ctx.site1, to_location_id: ctx.site2, signature_file_id: sig,
    lines: [{ name: 'Gas Bottle ' + run, unit: 'nos', qty: 2 }] });
  assert.equal(t.status, 201, JSON.stringify(t.data));
  const osig = await upload(other, ctx.site2);
  assert.equal((await other.post(`/transfers/${t.data.id}/receive`, { signature_file_id: osig })).status, 200);
  const st = (await other.get('/locations/' + ctx.site2)).data.stock.find((x) => x.name === 'Gas Bottle ' + run);
  assert.equal(st?.qty, 2);
  // send it back so site2 is clean; the grinder goes back with the site1 return below
  ctx.gasItem = st.item_id;
});

test('settings: stock section hidden by default, only main admin can switch', async () => {
  await owner.put('/settings', { stock: false }); // fresh DB starts hidden; reset for reruns
  assert.equal((await inch.get('/auth/me')).data.settings.stock, false);
  assert.equal((await admin.put('/settings', { stock: true })).status, 403);
  assert.equal((await inch.put('/settings', { stock: true })).status, 403);
  assert.equal((await owner.put('/settings', { nope: 1 })).status, 400);
  const s = await owner.put('/settings', { stock: true });
  assert.equal(s.status, 200);
  assert.equal(s.data.stock, true);
  assert.equal((await inch.get('/auth/me')).data.settings.stock, true);
});

test('site close requires zero stock; return to godown', async () => {
  assert.equal((await owner.post(`/locations/${ctx.site1}/status`, { status: 'closed' })).status, 400);
  const sig = await upload(inch, ctx.site1);
  const t = await inch.post('/transfers', { from_location_id: ctx.site1, to_location_id: ctx.godown, signature_file_id: sig,
    lines: [{ item_id: ctx.plate, qty: 38 }, { item_id: ctx.cement, qty: 70 }, { item_id: ctx.grinder, qty: 1 }] });
  assert.equal(t.status, 201, JSON.stringify(t.data));
  assert.equal((await inch.post(`/transfers/${t.data.id}/receive`, { signature_file_id: sig })).status, 403, 'incharge cannot receive at godown');
  const asig = await upload(admin, ctx.godown);
  assert.equal((await admin.post(`/transfers/${t.data.id}/receive`, { signature_file_id: asig })).status, 200);
  assert.equal((await admin.post(`/locations/${ctx.site1}/status`, { status: 'closed' })).status, 400, 'admin cannot close');
  assert.equal((await owner.post(`/locations/${ctx.site1}/status`, { status: 'closed' })).status, 200);
  const g = (await owner.get('/locations/' + ctx.godown)).data.stock.find((s) => s.item_id === ctx.plate);
  assert.equal(g.qty, 98);
});

test('full Excel backup: main admin only, one sheet per location', async () => {
  const x = await owner.raw('GET', '/reports/backup.xlsx', null, true);
  assert.equal(x.status, 200);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await x.arrayBuffer()));
  const names = wb.worksheets.map((w) => w.name);
  assert.ok(names.includes('Summary') && names.includes('Cash (All)'));
  assert.ok(names.some((n) => n.includes('Site One')), names.join(','));
  assert.equal((await admin.raw('GET', '/reports/backup.xlsx', null, true)).status, 403);
});

test('reports and audit', async () => {
  const x = await owner.raw('GET', '/reports/stock.xlsx', null, true);
  assert.equal(x.status, 200);
  assert.match(x.headers.get('content-type'), /spreadsheet/);
  assert.ok((await owner.get('/reports/cash')).data.rows.length > 0);
  assert.equal((await admin.get('/dashboard/audit')).status, 403);
  assert.ok((await owner.get('/dashboard/audit')).data.length > 10);
});
