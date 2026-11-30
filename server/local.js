// Run BuildStock on your own PC with zero setup:
//   npm run local            -> starts a private PostgreSQL inside ./.localdb, then the app
//   npm run local -- --demo  -> same, and fills demo data the first time
// No .env needed. Data stays in the .localdb folder (delete that folder to start fresh).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import 'dotenv/config';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, '.localdb');
const secretFile = path.join(dataDir, 'local-secret.txt');
const PG_PORT = Number(process.env.LOCAL_PG_PORT || 54329);

function portFree(port) {
  return new Promise((res) => {
    const s = net.createServer().once('error', () => res(false)).once('listening', () => s.close(() => res(true)));
    s.listen(port, '127.0.0.1');
  });
}

async function startDb() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const pgData = path.join(dataDir, 'pg');
  const fresh = !fs.existsSync(path.join(pgData, 'PG_VERSION'));
  const db = new EmbeddedPostgres({ databaseDir: pgData, user: 'buildstock', password: 'buildstock', port: PG_PORT, persistent: true, onLog: () => {} });
  if (fresh) {
    console.log('Pehli baar: local database ban raha hai (1-2 minute)...');
    fs.mkdirSync(dataDir, { recursive: true });
    await db.initialise();
  }
  if (!(await portFree(PG_PORT))) {
    console.log(`Database port ${PG_PORT} pehle se chalu hai, wahi use kar rahe hain.`);
  } else {
    await db.start();
  }
  if (fresh) await db.createDatabase('buildstock');
  const stop = async () => { try { await db.stop(); } catch { /* ignore */ } process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return fresh;
}

const usingOwnDb = Boolean(process.env.DATABASE_URL);
let fresh = false;
if (!usingOwnDb) {
  fresh = await startDb();
  process.env.DATABASE_URL = `postgres://buildstock:buildstock@localhost:${PG_PORT}/buildstock`;
}
if (!process.env.JWT_SECRET) {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(48).toString('base64url'));
  process.env.JWT_SECRET = fs.readFileSync(secretFile, 'utf8').trim();
}
process.env.NODE_ENV ||= 'development';
process.env.SUPERADMIN_USERNAME ||= 'owner';
process.env.SUPERADMIN_PASSWORD ||= 'Owner@12345';
process.env.UPLOAD_DIR ||= path.join(root, 'uploads');

if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) {
  console.log('Website build nahi mili. Pehle chalayein:  npm run build');
  process.exit(1);
}

if (process.argv.includes('--demo') && (fresh || usingOwnDb)) {
  await new Promise((res) => spawn(process.execPath, [path.join(root, 'server', 'seed-demo.js')], { stdio: 'inherit', env: process.env }).on('exit', res));
}

const port = process.env.PORT || 4000;
// Addresses a phone on the same WiFi can open
const lan = Object.values(os.networkInterfaces()).flat()
  .filter((n) => n && n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'))
  .map((n) => `http://${n.address}:${port}`);
console.log(`
============================================================
  PC par kholein:      http://localhost:${port}
  PHONE par (same WiFi):  ${lan.length ? lan.join('   ya   ') : '(WiFi/LAN nahi mila)'}
  Login:  ${process.env.SUPERADMIN_USERNAME} / ${process.env.SUPERADMIN_PASSWORD}  (pehli baar naya password banana hoga)
  Band karne ke liye:  Ctrl + C
============================================================
`);
await import('./index.js');
