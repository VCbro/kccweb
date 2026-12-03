import { many, q } from './db.js';

/** Section switches. Stock is hidden by default; Main Admin can turn it on in Settings. */
export const DEFAULTS = { stock: false };

export async function getSettings() {
  const rows = await many('SELECT key, value FROM app_settings');
  const s = { ...DEFAULTS };
  for (const r of rows) if (r.key in DEFAULTS) s[r.key] = r.value;
  return s;
}

export async function saveSettings(patch, userId) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULTS)) continue;
    await q(`INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
             ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`,
      [k, JSON.stringify(v), userId]);
  }
  return getSettings();
}
