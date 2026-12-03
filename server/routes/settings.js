import { Router } from 'express';
import { z } from 'zod';
import { ah, parse } from '../lib/errors.js';
import { requireSuper } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { getSettings, saveSettings } from '../lib/settings.js';

const r = Router();

r.get('/', ah(async (req, res) => res.json(await getSettings())));

r.put('/', requireSuper, ah(async (req, res) => {
  const body = parse(z.object({ stock: z.boolean().optional() }).strict(), req.body);
  const s = await saveSettings(body, req.user.id);
  await audit(req, 'settings', 'settings', null, body);
  res.json(s);
}));

export default r;
