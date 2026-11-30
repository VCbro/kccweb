import { z } from 'zod';
import { bad } from './errors.js';

export const NEW_ITEM_CATEGORY = 'Naya / New';

/**
 * A line either points to an existing item (item_id) or names one typed by hand (name + unit).
 */
export const itemLine = (extra = {}) => z.object({
  item_id: z.number().int().optional().nullable(),
  name: z.string().trim().min(1).max(100).optional().nullable(),
  unit: z.string().trim().min(1).max(20).optional().nullable(),
  qty: z.number().positive().max(1e9),
  ...extra,
}).refine((l) => l.item_id || l.name, { message: 'Item chunein ya naam likhein / choose or type an item' });

/** Typed name -> existing item with the same name (any category), else a new returnable item. */
export async function resolveItem(client, line) {
  if (line.item_id) {
    const r = await client.query('SELECT id FROM items WHERE id=$1', [line.item_id]);
    if (!r.rowCount) throw bad('Galat item / Unknown item');
    return { id: line.item_id, created: false };
  }
  const name = line.name.trim().replace(/\s+/g, ' ');
  const found = await client.query('SELECT id FROM items WHERE lower(name)=lower($1) ORDER BY active DESC, id LIMIT 1', [name]);
  if (found.rowCount) return { id: found.rows[0].id, created: false };
  const ins = await client.query(
    `INSERT INTO items (name, category, unit, returnable) VALUES ($1,$2,$3,true)
     ON CONFLICT (name, category) DO UPDATE SET active=true RETURNING id`,
    [name, NEW_ITEM_CATEGORY, line.unit || 'nos']);
  return { id: ins.rows[0].id, created: true };
}
