import { bad, notFound } from './errors.js';

export async function assertOpen(client, locationId) {
  const l = (await client.query('SELECT name, status FROM locations WHERE id=$1', [locationId])).rows[0];
  if (!l) throw notFound('Jagah nahi mili / Location not found');
  if (l.status === 'closed') throw bad(`${l.name} band ho chuki hai / is closed`);
  return l;
}
