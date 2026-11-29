import jwt from 'jsonwebtoken';
import { one, many } from './db.js';
import { HttpError, forbidden, notFound } from './errors.js';

const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  console.error('JWT_SECRET must be set and at least 32 characters long.');
  process.exit(1);
}
export const COOKIE = 'bs_session';
const IDLE_HOURS = Number(process.env.SESSION_HOURS || 12);

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id, v: user.token_version }, SECRET, {
    expiresIn: `${IDLE_HOURS}h`,
    algorithm: 'HS256',
  });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: IDLE_HOURS * 3600 * 1000,
    path: '/',
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: '/', sameSite: 'strict', secure: process.env.NODE_ENV === 'production', httpOnly: true });
}

/** Authenticate every /api request (except login). Sliding session: refresh the cookie when half-used. */
export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE];
    if (!token) throw new HttpError(401, 'Login karein / Please log in', 'unauthenticated');
    let payload;
    try {
      payload = jwt.verify(token, SECRET, { algorithms: ['HS256'] });
    } catch {
      clearSession(res);
      throw new HttpError(401, 'Session khatam, dobara login karein / Session expired', 'unauthenticated');
    }
    const user = await one(
      'SELECT id, name, username, phone, role, active, must_change_password, token_version FROM users WHERE id=$1',
      [payload.sub]
    );
    if (!user || !user.active || user.token_version !== payload.v) {
      clearSession(res);
      throw new HttpError(401, 'Session band ho gaya / Session revoked', 'unauthenticated');
    }
    if (user.role === 'site_incharge') {
      user.siteIds = (await many('SELECT location_id FROM site_assignments WHERE user_id=$1', [user.id])).map((r) => r.location_id);
    }
    req.user = user;
    const halfLife = (IDLE_HOURS * 3600) / 2;
    if (payload.exp - Date.now() / 1000 < halfLife) issueSession(res, user);
    next();
  } catch (e) {
    next(e);
  }
}

/** Block everything except password change until a forced change is done. */
export function requirePasswordFresh(req, res, next) {
  if (req.user?.must_change_password) {
    return next(new HttpError(403, 'Pehle apna password badlein / Change your password first', 'must_change_password'));
  }
  next();
}

export const isAdmin = (u) => u.role === 'admin' || u.role === 'super_admin';
export const isSuper = (u) => u.role === 'super_admin';

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : next(forbidden());

export const requireAdmin = requireRole('admin', 'super_admin');
export const requireSuper = requireRole('super_admin');

/** Can this user see/act on this location? Admins: all. Incharge: only assigned. */
export function canAccessLocation(user, locationId) {
  if (isAdmin(user)) return true;
  return user.siteIds?.includes(Number(locationId));
}

export function assertLocation(user, locationId) {
  if (!canAccessLocation(user, locationId)) throw notFound();
}

/** SQL fragment restricting a location column for site incharge. Returns [sql, params]. */
export function locationScope(user, column, params) {
  if (isAdmin(user)) return '';
  params.push(user.siteIds || []);
  return ` AND ${column} = ANY($${params.length}::int[]) `;
}
