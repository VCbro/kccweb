import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Two backends: Supabase Storage (production, private bucket) or local disk (dev).
const SB_URL = process.env.SUPABASE_URL?.replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = process.env.SUPABASE_BUCKET || 'buildstock';
const LOCAL_DIR = path.resolve(process.env.UPLOAD_DIR || 'uploads');
export const usingSupabase = Boolean(SB_URL && SB_KEY);

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

/** Check real file signature (magic bytes), not just the client-sent mime type. */
export function sniffMime(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.slice(0, 5).toString() === '%PDF-') return 'application/pdf';
  return null;
}

export async function putFile(buf, mime) {
  const now = new Date();
  const key = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${EXT[mime]}`;
  if (usingSupabase) {
    const r = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${key}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${SB_KEY}`, apikey: SB_KEY, 'Content-Type': mime, 'x-upsert': 'false' },
      body: buf,
    });
    if (!r.ok) throw new Error(`Storage upload failed: ${r.status} ${await r.text()}`);
  } else {
    const full = path.join(LOCAL_DIR, key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buf);
  }
  return key;
}

export async function getFile(key) {
  if (usingSupabase) {
    const r = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${key}`, {
      headers: { Authorization: `Bearer ${SB_KEY}`, apikey: SB_KEY },
    });
    if (!r.ok) return null;
    return Buffer.from(await r.arrayBuffer());
  }
  const full = path.join(LOCAL_DIR, key);
  if (!full.startsWith(LOCAL_DIR + path.sep)) return null;
  return fs.readFile(full).catch(() => null);
}

export async function deleteFile(key) {
  if (usingSupabase) {
    await fetch(`${SB_URL}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${SB_KEY}`, apikey: SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [key] }),
    }).catch(() => {});
  } else {
    await fs.unlink(path.join(LOCAL_DIR, key)).catch(() => {});
  }
}

/** Create the private bucket on first start (no-op if it exists). */
export async function ensureBucket() {
  if (!usingSupabase) return;
  const r = await fetch(`${SB_URL}/storage/v1/bucket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${SB_KEY}`, apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: 10 * 1024 * 1024 }),
  });
  if (!r.ok && r.status !== 409 && !(await r.text()).includes('already exists')) {
    console.warn('Could not create storage bucket', BUCKET, r.status);
  }
}
