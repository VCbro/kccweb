import { bad } from './errors.js';

/**
 * Change stock of one item at one location inside a transaction, and write the ledger row.
 * A negative change fails if there is not enough stock (row is locked, so no race).
 */
export async function changeStock(client, { locationId, itemId, change, reason, refType, refId, note, userId }) {
  change = Number(change);
  if (!change) return null;
  let balance;
  if (change < 0) {
    const cur = await client.query('SELECT qty FROM stock WHERE location_id=$1 AND item_id=$2 FOR UPDATE', [locationId, itemId]);
    const have = cur.rows[0]?.qty ?? 0;
    if (have + change < -1e-9) {
      const it = (await client.query('SELECT name, unit FROM items WHERE id=$1', [itemId])).rows[0];
      const loc = (await client.query('SELECT name FROM locations WHERE id=$1', [locationId])).rows[0];
      throw bad(`Stock kam hai (${loc?.name}): ${it?.name} — available ${have} ${it?.unit}, chahiye ${-change}`, 'insufficient_stock');
    }
    balance = (await client.query(
      'UPDATE stock SET qty = qty + $3::numeric WHERE location_id=$1 AND item_id=$2 RETURNING qty',
      [locationId, itemId, change]
    )).rows[0].qty;
  } else {
    balance = (await client.query(
      `INSERT INTO stock (location_id, item_id, qty) VALUES ($1,$2,$3::numeric)
       ON CONFLICT (location_id, item_id) DO UPDATE SET qty = stock.qty + EXCLUDED.qty RETURNING qty`,
      [locationId, itemId, change]
    )).rows[0].qty;
  }
  await client.query(
    `INSERT INTO stock_movements (location_id, item_id, change, balance, reason, ref_type, ref_id, note, user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [locationId, itemId, change, balance, reason, refType ?? null, refId ?? null, note ?? null, userId ?? null]
  );
  return balance;
}
