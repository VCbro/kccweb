// Fills an EMPTY database with realistic demo data so you can try the app.
// Usage: npm run seed:demo        (refuses to run if real data exists)
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool, tx, migrate, one } from './lib/db.js';
import { changeStock } from './lib/stock.js';

const DEMO_PASSWORD = 'Demo@1234';

await migrate();
const existing = await one('SELECT (SELECT count(*) FROM locations)::int AS l, (SELECT count(*) FROM users)::int AS u');
if (existing.l > 0 && !process.argv.includes('--force')) {
  console.log('Database already has locations. Demo seed skipped (use --force to add anyway).');
  process.exit(0);
}

const ITEMS = [
  ['TMT Steel 8mm', 'सरिया 8mm', 'Lokhand / Steel', 'kg', false],
  ['TMT Steel 12mm', 'सरिया 12mm', 'Lokhand / Steel', 'kg', false],
  ['Binding Wire', 'बाइंडिंग तार', 'Lokhand / Steel', 'kg', false],
  ['Shuttering Plate 3x2', 'शटरिंग प्लेट 3x2', 'Shuttering', 'nos', true],
  ['Steel Prop (Jack)', 'जैक / प्रॉप', 'Shuttering', 'nos', true],
  ['Shuttering Channel', 'चैनल', 'Shuttering', 'nos', true],
  ['Plywood Sheet 8x4', 'प्लाई 8x4', 'Shuttering', 'nos', true],
  ['Cement OPC 53', 'सीमेंट', 'Cement', 'bag', false],
  ['Sand', 'रेती', 'Sand & Aggregate', 'brass', false],
  ['Aggregate 20mm', 'गिट्टी 20mm', 'Sand & Aggregate', 'brass', false],
  ['Concrete Mixer', 'मिक्सर मशीन', 'Tools & Machines', 'nos', true],
  ['Cutter Machine', 'कटर मशीन', 'Tools & Machines', 'nos', true],
  ['Vibrator Needle', 'वाइब्रेटर', 'Tools & Machines', 'nos', true],
  ['Ceiling Fan', 'पंखा', 'Electrical', 'nos', true],
  ['Extension Board', 'एक्सटेंशन बोर्ड', 'Electrical', 'nos', true],
  ['Water Drum 200L', 'पानी का ड्रम', 'Drums & Containers', 'nos', true],
  ['Mattress (Gadda)', 'गद्दा', 'Camp (Gadde, Bedding)', 'nos', true],
  ['Blanket', 'कंबल', 'Camp (Gadde, Bedding)', 'nos', true],
  ['Safety Helmet', 'हेलमेट', 'Safety', 'nos', true],
];

const hash = await bcrypt.hash(DEMO_PASSWORD, 12);
await tx(async (c) => {
  const ins = async (sql, p) => (await c.query(sql, p)).rows[0];
  const owner = await ins("SELECT id FROM users WHERE role='super_admin' ORDER BY id LIMIT 1");
  const mkUser = (name, username, role, phone) =>
    ins(`INSERT INTO users (name, username, role, phone, password_hash, must_change_password) VALUES ($1,$2,$3,$4,$5,false)
         ON CONFLICT (username) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [name, username, role, phone, hash]);
  const a1 = await mkUser('Ramesh Patil', 'ramesh', 'admin', '9800000001');
  await mkUser('Sunita Joshi', 'sunita', 'admin', '9800000002');
  const inch = [
    await mkUser('Vijay Shinde', 'vijay', 'site_incharge', '9800000011'),
    await mkUser('Anil Yadav', 'anil', 'site_incharge', '9800000012'),
    await mkUser('Suresh Pawar', 'suresh', 'site_incharge', '9800000013'),
    await mkUser('Mahesh Gupta', 'mahesh', 'site_incharge', '9800000014'),
    await mkUser('Ganesh More', 'ganesh', 'site_incharge', '9800000015'),
  ];
  const by = owner?.id || a1.id;

  const loc = async (type, name, address) => (await ins('INSERT INTO locations (type,name,address,start_date) VALUES ($1,$2,$3,$4) RETURNING id', [type, name, address, '2026-06-01'])).id;
  const g = [await loc('godown', 'Main Godown - Hadapsar', 'Hadapsar, Pune'), await loc('godown', 'Godown 2 - Wagholi', 'Wagholi, Pune'), await loc('godown', 'Godown 3 - Chakan', 'Chakan MIDC')];
  const s = [
    await loc('site', 'Green Valley Tower', 'Kharadi, Pune'),
    await loc('site', 'Shiv Residency', 'Baner, Pune'),
    await loc('site', 'Sai Heights', 'Wakad, Pune'),
    await loc('site', 'Lake View Bungalows', 'Lonavala'),
    await loc('site', 'Royal Plaza', 'Hinjewadi, Pune'),
  ];
  const assign = [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]; // one supervisor per site
  for (const [u, si] of assign) await c.query('INSERT INTO site_assignments VALUES ($1,$2) ON CONFLICT DO NOTHING', [inch[u].id, s[si]]);

  const it = [];
  for (const [name, hi, cat, unit, ret] of ITEMS) {
    it.push((await ins(`INSERT INTO items (name,name_hi,category,unit,returnable) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (name, category) DO UPDATE SET name_hi=EXCLUDED.name_hi RETURNING id`, [name, hi, cat, unit, ret])).id);
  }
  const add = (l, i, q, reason = 'opening') => changeStock(c, { locationId: l, itemId: it[i], change: q, reason, userId: by, note: 'Demo opening stock' });

  // Godown stock
  const gStock = [[3, 900], [4, 1400], [5, 600], [6, 220], [10, 6], [11, 9], [12, 14], [13, 40], [14, 30], [15, 70], [16, 120], [17, 150], [18, 200], [0, 4000], [1, 6500], [2, 300]];
  for (const [i, q] of gStock) await add(g[0], i, q);
  for (const [i, q] of [[3, 400], [4, 500], [15, 30], [16, 60], [10, 2]]) await add(g[1], i, q);
  for (const [i, q] of [[3, 250], [5, 200], [11, 4], [13, 15]]) await add(g[2], i, q);

  // Send material from godown to sites (some received, one in transit)
  const send = async (from, to, lines, receiver, inTransit) => {
    const t = await ins(`INSERT INTO transfers (from_location_id,to_location_id,sent_by,vehicle_no,note,sent_at) VALUES ($1,$2,$3,'MH12 KT 4521','Demo challan', now() - interval '3 days') RETURNING id`, [from, to, by]);
    for (const [i, q] of lines) {
      await c.query('INSERT INTO transfer_items (transfer_id,item_id,qty,received_qty) VALUES ($1,$2,$3,$4)', [t.id, it[i], q, inTransit ? null : q]);
      await changeStock(c, { locationId: from, itemId: it[i], change: -q, reason: 'transfer_out', refType: 'transfer', refId: t.id, userId: by, note: `Challan #${t.id}` });
      if (!inTransit) await changeStock(c, { locationId: to, itemId: it[i], change: q, reason: 'transfer_in', refType: 'transfer', refId: t.id, userId: receiver, note: `Challan #${t.id}` });
    }
    if (!inTransit) await c.query("UPDATE transfers SET status='received', received_by=$2, received_at=now() - interval '2 days' WHERE id=$1", [t.id, receiver]);
  };
  await send(g[0], s[0], [[3, 250], [4, 400], [10, 1], [13, 6], [15, 10], [16, 25], [0, 1200], [1, 2000]], inch[0].id);
  await send(g[0], s[1], [[3, 180], [4, 260], [11, 2], [13, 4], [16, 15], [18, 30]], inch[1].id);
  await send(g[1], s[2], [[3, 150], [4, 200], [15, 8], [16, 12]], inch[2].id);
  await send(g[0], s[3], [[5, 120], [6, 40], [12, 3], [17, 20]], inch[3].id);
  await send(g[2], s[4], [[3, 100], [11, 1], [13, 5]], inch[4].id, true);

  // Material bought at site from suppliers
  const receipt = async (l, user, supplier, bill, lines, status, daysAgo, amount) => {
    const r = await ins(`INSERT INTO receipts (location_id,receipt_date,bill_no,supplier,vehicle_no,amount,status,created_by,approved_by,approved_at)
      VALUES ($1, CURRENT_DATE - $2::int, $3,$4,'MH14 GH 7788',$5,$6,$7,$8,$9) RETURNING id`,
      [l, daysAgo, bill, supplier, amount, status, user, status === 'approved' ? by : null, status === 'approved' ? new Date() : null]);
    for (const [i, q, rate] of lines) {
      await c.query('INSERT INTO receipt_items (receipt_id,item_id,qty,rate) VALUES ($1,$2,$3,$4)', [r.id, it[i], q, rate]);
      if (status === 'approved') await changeStock(c, { locationId: l, itemId: it[i], change: q, reason: 'receipt', refType: 'receipt', refId: r.id, userId: user, note: `Bill ${bill} / ${supplier}` });
    }
  };
  // Cement / steel bought at site: invoice only, no stock
  await receipt(s[0], inch[0].id, 'UltraTech Dealer - Shree Traders', 'ST-1182', [], 'approved', 5, 73000);
  await receipt(s[0], inch[0].id, 'Pune Sand Suppliers', 'PSS-77', [], 'approved', 4, 38600);
  await receipt(s[1], inch[1].id, 'Ambuja Cement Agency', 'AC-5531', [], 'approved', 3, 55500);
  await receipt(s[2], inch[2].id, 'Jai Hind Steel', 'JHS-901', [], 'pending', 1, 93000);
  // New machine bought at site -> goes into stock
  await receipt(s[3], inch[3].id, 'Bosch Tools Lonavala', 'BT-2207', [[12, 1, 8500]], 'pending', 0, 8500);
  // Cash: office -> incharge, then daily expenses
  const cash = async (l, person, kind, amount, daysAgo, category, desc, status = 'approved') =>
    c.query(`INSERT INTO cash_entries (location_id,person_id,kind,amount,entry_date,category,description,mode,status,created_by,approved_by,approved_at)
      VALUES ($1,$2,$3,$4,CURRENT_DATE - $5::int,$6,$7,$8,$9,$10,$11,$12)`,
      [l, person, kind, amount, daysAgo, category, desc, kind === 'received' ? 'upi' : 'cash', status,
        kind === 'received' ? by : person, status === 'approved' ? by : null, status === 'approved' ? new Date() : null]);
  const exp = [['side', 'Chai nashta', 450], ['transport', 'Tempo bhada', 1800], ['diesel', 'Mixer diesel 20L', 1900], ['side', 'Rassi, khile', 320], ['Gas cylinder', 'Labour camp gas', 1100]];
  const names = [['Raju', 'Mistri', 900], ['Shyam', 'Mazdoor', 600], ['Kishan', 'Helper', 550], ['Babulal', 'Carpenter', 850]];
  for (const [u, si] of assign) {
    await cash(s[si], inch[u].id, 'received', 25000, 7, null, 'Office se advance');
    await cash(s[si], inch[u].id, 'received', 15000, 2, null, 'Office se');
    for (let d = 6; d >= 0; d--) {
      const [cat, desc, amt] = exp[(d + u) % exp.length];
      await cash(s[si], inch[u].id, 'expense', amt + (u * 50), d, cat, desc, d === 0 ? 'pending' : 'approved');
    }
    // Workers, this month's attendance, and upad (advance)
    for (const [i, [nm, trade, rate]] of names.entries()) {
      const w = await ins('INSERT INTO workers (location_id,name,trade,daily_rate,created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id', [s[si], `${nm} ${'ABCDE'[si]}`, trade, rate, inch[u].id]);
      for (let d = 1; d < new Date().getDate(); d++) {
        const st = (d + i) % 9 === 0 ? 'L' : (d + i) % 7 === 0 ? 'O' : (d + i) % 11 === 0 ? 'H' : (d + i) % 13 === 0 ? 'A' : 'P';
        await c.query("INSERT INTO attendance (worker_id, day, status, marked_by) VALUES ($1, date_trunc('month', CURRENT_DATE)::date + ($2::int - 1), $3, $4)", [w.id, d, st, inch[u].id]);
      }
      if (i < 2) {
        await c.query(`INSERT INTO cash_entries (location_id,person_id,kind,amount,entry_date,category,description,mode,status,created_by,approved_by,approved_at,worker_id)
          VALUES ($1,$2,'expense',$3,CURRENT_DATE - 3,'upad','Ghar bhejne ke liye','cash','approved',$2,$4,now(),$5)`, [s[si], inch[u].id, 2000 + i * 500, by, w.id]);
      }
    }
  }
});

console.log(`Demo data added. Logins (password: ${DEMO_PASSWORD}):
  Admins:        ramesh, sunita
  Supervisors:   vijay, anil, suresh, mahesh, ganesh (one per site)`);
await pool.end();
