import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { one } from '../lib/db.js';
import { ah, bad, notFound } from '../lib/errors.js';
import { canAccessLocation, isAdmin } from '../lib/auth.js';
import { putFile, getFile, sniffMime } from '../lib/storage.js';

const r = Router();
const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 8);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });
const uploadLimiter = rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: 'draft-7', legacyHeaders: false });

r.post('/', uploadLimiter, upload.single('file'), ah(async (req, res) => {
  if (!req.file) throw bad('File nahi mili / No file');
  const mime = sniffMime(req.file.buffer);
  if (!mime) throw bad('Sirf JPG, PNG, WEBP photo ya PDF / Only images or PDF allowed');
  const locationId = req.body.location_id ? Number(req.body.location_id) : null;
  if (locationId && !canAccessLocation(req.user, locationId)) throw notFound();
  const key = await putFile(req.file.buffer, mime);
  const row = await one('INSERT INTO files (storage_key, mime, size, location_id, uploaded_by) VALUES ($1,$2,$3,$4,$5) RETURNING id, mime',
    [key, mime, req.file.size, locationId, req.user.id]);
  res.status(201).json(row);
}));

/** Files are private: served only to admins or users of the file's site. */
r.get('/:id', ah(async (req, res) => {
  const f = await one('SELECT * FROM files WHERE id=$1', [Number(req.params.id)]);
  if (!f) throw notFound();
  let allowed = isAdmin(req.user) || f.uploaded_by === req.user.id || (f.location_id && canAccessLocation(req.user, f.location_id));
  if (!allowed) {
    // Challan signatures are visible to both ends of the transfer
    const t = await one('SELECT from_location_id, to_location_id FROM transfers WHERE sender_signature_file=$1 OR receiver_signature_file=$1', [f.id]);
    allowed = Boolean(t && (canAccessLocation(req.user, t.from_location_id) || canAccessLocation(req.user, t.to_location_id)));
  }
  if (!allowed) throw notFound();
  const buf = await getFile(f.storage_key);
  if (!buf) throw notFound();
  res.set({
    'Content-Type': f.mime,
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `inline; filename="file-${f.id}"`,
  });
  res.send(buf);
}));

export default r;

/** Make sure the given file ids were uploaded by this user (or user is admin) and attach a location. */
export async function claimFiles(client, user, fileIds, locationId) {
  for (const id of fileIds) {
    const f = (await client.query('SELECT uploaded_by FROM files WHERE id=$1', [id])).rows[0];
    if (!f || (f.uploaded_by !== user.id && !isAdmin(user))) throw bad('Galat file / Invalid file');
    await client.query('UPDATE files SET location_id=$2 WHERE id=$1', [id, locationId]);
  }
}
