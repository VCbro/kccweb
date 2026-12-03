// Builds KCC-Vehicles.exe (Windows, single file, no install needed).
//   node build.mjs            -> dist/KCC-Vehicles/KCC-Vehicles.exe + dist/KCC-Vehicles-Windows.zip
//   node build.mjs --linux    -> also dist/kcc-vehicles-linux (used to test the same build here)
// Uses Node's "single executable application" feature: our bundled code is injected into an official node.exe.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');
const cache = path.join(root, '.cache');
const outDir = path.join(dist, 'KCC-Vehicles');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(cache, { recursive: true });

// 1. One JS file with everything (UI html included as text)
await esbuild.build({
  entryPoints: [path.join(root, 'src', 'main.js')],
  bundle: true, platform: 'node', format: 'cjs', target: 'node22',
  loader: { '.html': 'text' }, outfile: path.join(dist, 'app.cjs'), legalComments: 'none', logLevel: 'warning',
});
console.log('bundle ok');

// 2. SEA blob (same Node version as the node.exe we download)
const seaConfig = path.join(dist, 'sea-config.json');
fs.writeFileSync(seaConfig, JSON.stringify({ main: path.join(dist, 'app.cjs'), output: path.join(dist, 'sea.blob'), disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false }));
execFileSync(process.execPath, ['--experimental-sea-config', seaConfig], { stdio: 'inherit' });
const postject = path.join(root, 'node_modules', 'postject', 'dist', 'cli.js');

// 3. Windows exe
const nodeExe = path.join(cache, `node-${process.version}-win-x64.exe`);
if (!fs.existsSync(nodeExe)) {
  console.log(`downloading node.exe ${process.version} ...`);
  const r = await fetch(`https://nodejs.org/dist/${process.version}/win-x64/node.exe`);
  if (!r.ok) throw new Error('download failed ' + r.status);
  fs.writeFileSync(nodeExe + '.part', Buffer.from(await r.arrayBuffer()));
  fs.renameSync(nodeExe + '.part', nodeExe);
}
// Own icon + name, written IN PLACE (file layout untouched), and Node's signature removed
// (it would be invalid after our change anyway) - same as "signtool remove /s".
const winBuf = patchPe(Buffer.from(fs.readFileSync(nodeExe)), fs.readFileSync(path.join(root, 'assets', 'icon.ico')));
const winOut = path.join(outDir, 'KCC-Vehicles.exe');
fs.writeFileSync(winOut, winBuf);
execFileSync(process.execPath, [postject, winOut, 'NODE_SEA_BLOB', path.join(dist, 'sea.blob'), '--sentinel-fuse', FUSE], { stdio: 'inherit' });
console.log('exe ok', (fs.statSync(winOut).size / 1e6).toFixed(1), 'MB');

fs.writeFileSync(path.join(outDir, 'PEHLE PADHEIN - Read Me.txt'), [
  'KCC Vehicles',
  '============',
  '',
  '1. KCC-Vehicles.exe par double-click karein. App ki apni window khul jayegi.',
  '   (Windows "protected your PC" dikhaye to: More info -> Run anyway)',
  '2. Pehli baar "Badlav / Setting" button se MALIK ka password banayein.',
  '   Bina password ke koi sirf dekh sakta hai, kuch badal nahi sakta.',
  '3. App window band karte hi sab Excel me save hokar app band ho jati hai.',
  '',
  'NAYA VERSION LAGANA: sirf KCC-Vehicles.exe badlein. KCC-Vehicles-Data folder ko na chhedein.',
  'Password bhool gaye: KCC-Vehicles-Data me RESET-PASSWORD.txt naam ki khali file banakar app kholein.',
  '',
  'Data isi folder me banta hai:  KCC-Vehicles-Data\\',
  '   Vehicles.xlsx  -> poora data Excel me (har site ki alag sheet)',
  '   vehicles.json  -> app ka main data (isko na chhedein)',
  '   Backup\\        -> har baar kholne/band karne par tareekh wali copy',
  '',
  'Pura "KCC-Vehicles" folder pendrive / Google Drive me copy kar lein = poora backup.',
  'Naye PC par: wahi folder copy karke exe chalayein, sab data mil jayega.',
  '',
].join('\r\n'));

// 4. Zip for download
const zip = path.join(dist, 'KCC-Vehicles-Windows.zip');
if (process.platform === 'win32') execFileSync('tar', ['-a', '-c', '-f', zip, 'KCC-Vehicles'], { cwd: dist }); // Windows 10/11 built-in tar makes .zip
else execFileSync('zip', ['-qr9', zip, 'KCC-Vehicles'], { cwd: dist });
console.log('zip ok', (fs.statSync(zip).size / 1e6).toFixed(1), 'MB');

// 5. Optional Linux build of the very same blob, to test here
if (process.argv.includes('--linux')) {
  const lin = path.join(dist, 'kcc-vehicles-linux');
  fs.copyFileSync(process.execPath, lin);
  fs.chmodSync(lin, 0o755);
  execFileSync(process.execPath, [postject, lin, 'NODE_SEA_BLOB', path.join(dist, 'sea.blob'), '--sentinel-fuse', FUSE], { stdio: 'inherit' });
  console.log('linux ok');
}

/* ---------- minimal PE patcher: icon + description in place, drop signature ---------- */
function patchPe(buf, ico) {
  const pe = buf.readUInt32LE(0x3c);
  if (buf.readUInt32LE(pe) !== 0x4550) throw new Error('not a PE file');
  const nSec = buf.readUInt16LE(pe + 6);
  const opt = pe + 24;
  if (buf.readUInt16LE(opt) !== 0x20b) throw new Error('expected 64-bit exe');
  const dir = (i) => opt + 112 + i * 8;
  const secs = [];
  for (let i = 0; i < nSec; i++) {
    const o = opt + buf.readUInt16LE(pe + 20) + i * 40;
    secs.push({ va: buf.readUInt32LE(o + 12), vs: buf.readUInt32LE(o + 8), raw: buf.readUInt32LE(o + 20), rs: buf.readUInt32LE(o + 16) });
  }
  const off = (rva) => { const s = secs.find((x) => rva >= x.va && rva < x.va + Math.max(x.vs, x.rs)); if (!s) throw new Error('bad rva'); return rva - s.va + s.raw; };

  // signature: zero the directory entry and cut the certificate off the end of the file
  const certOff = buf.readUInt32LE(dir(4)); const certSize = buf.readUInt32LE(dir(4) + 4);
  buf.writeUInt32LE(0, dir(4)); buf.writeUInt32LE(0, dir(4) + 4);
  if (certOff && certOff + certSize >= buf.length - 8) buf = buf.subarray(0, certOff);

  // Windows GUI program: no black console window (use --console to keep it for debugging)
  if (!process.argv.includes('--console')) buf.writeUInt16LE(2, opt + 68);

  // resources
  const rsrc = off(buf.readUInt32LE(dir(2)));
  const entries = (d) => {
    const n = buf.readUInt16LE(d + 12) + buf.readUInt16LE(d + 14);
    return Array.from({ length: n }, (_, i) => ({ id: buf.readUInt32LE(d + 16 + i * 8), ptr: buf.readUInt32LE(d + 20 + i * 8) }));
  };
  const leaves = (typeId) => {
    const ty = entries(rsrc).find((e) => e.id === typeId);
    if (!ty) return [];
    return entries(rsrc + (ty.ptr & 0x7fffffff)).flatMap((n) => entries(rsrc + (n.ptr & 0x7fffffff)).map((l) => {
      const de = rsrc + l.ptr; return { id: n.id, de, rva: buf.readUInt32LE(de), size: buf.readUInt32LE(de + 4) };
    }));
  };
  const slots = leaves(3).sort((a, b) => a.size - b.size);
  const [group] = leaves(14);
  const count = ico.readUInt16LE(4);
  let imgs = Array.from({ length: count }, (_, i) => {
    const e = 6 + i * 16;
    return { w: ico[e], h: ico[e + 1], data: ico.subarray(ico.readUInt32LE(e + 12), ico.readUInt32LE(e + 12) + ico.readUInt32LE(e + 8)) };
  }).sort((a, b) => a.data.length - b.data.length);
  // keep the most useful sizes if node has fewer icon slots than we have images
  const want = [16, 32, 48, 256, 64, 128, 24];
  imgs = imgs.filter((im) => want.slice(0, slots.length).includes(im.w || 256)).sort((a, b) => a.data.length - b.data.length);
  if (!group || imgs.length > slots.length || group.size < 6 + imgs.length * 14) throw new Error('icon slots do not fit');
  const used = [];
  imgs.forEach((im, i) => {
    const slot = slots[i];
    if (im.data.length > slot.size) throw new Error('icon image too big for slot');
    im.data.copy(buf, off(slot.rva));
    buf.writeUInt32LE(im.data.length, slot.de + 4);
    used.push({ ...im, id: slot.id });
  });
  const g = off(group.rva);
  buf.fill(0, g, g + group.size);
  buf.writeUInt16LE(0, g); buf.writeUInt16LE(1, g + 2); buf.writeUInt16LE(used.length, g + 4);
  used.forEach((im, i) => {
    const e = g + 6 + i * 14;
    buf[e] = im.w; buf[e + 1] = im.h; buf[e + 2] = 0; buf[e + 3] = 0;
    buf.writeUInt16LE(1, e + 4); buf.writeUInt16LE(32, e + 6); buf.writeUInt32LE(im.data.length, e + 8); buf.writeUInt16LE(im.id, e + 12);
  });
  buf.writeUInt32LE(6 + used.length * 14, group.de + 4);

  // "Node.js JavaScript Runtime" -> "KCC Vehicles" (same length, padded) so Task Manager shows our name
  const [ver] = leaves(16);
  if (ver) {
    const from = Buffer.from('Node.js JavaScript Runtime', 'utf16le');
    const to = Buffer.from('KCC Vehicles'.padEnd(26, ' '), 'utf16le');
    const vs = off(ver.rva); const area = buf.subarray(vs, vs + ver.size);
    let i; while ((i = area.indexOf(from)) >= 0) to.copy(area, i);
  }
  return buf;
}
