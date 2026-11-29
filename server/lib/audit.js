import { q } from './db.js';

export async function audit(req, action, entity, entityId, details, client) {
  const run = client ? client.query.bind(client) : q;
  try {
    await run(
      'INSERT INTO audit_logs (user_id, action, entity, entity_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6)',
      [req.user?.id ?? null, action, entity ?? null, entityId ?? null, details ? JSON.stringify(details) : null, req.ip]
    );
  } catch (e) {
    console.error('audit failed', e.message);
  }
}
