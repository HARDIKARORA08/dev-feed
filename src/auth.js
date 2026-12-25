import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const kdf = promisify(scrypt);
const DAY = 864e5;
const hash = (t) => createHash('sha256').update(t).digest('hex');

export async function hashPassword(p) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await kdf(p, salt, 64)).toString('hex')}`;
}
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
export async function checkPassword(p, stored) {
  const [salt, key] = (stored || DUMMY).split(':').map((h) => Buffer.from(h, 'hex'));
  return timingSafeEqual(await kdf(p, salt, 64), key) && !!stored;
}
export function startSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  db.run('DELETE FROM sessions WHERE expires < ?', Date.now());
  db.run('INSERT INTO sessions VALUES(?,?,?)', hash(token), userId, Date.now() + 30 * DAY);
  return token;
}
export const endSession = (db, token) => db.run('DELETE FROM sessions WHERE token = ?', hash(token));
export const sessionUser = (db, token) => token && db.get('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?', hash(token), Date.now());
export const readCookie = (h = '') => h.split(/;\s*/).find((c) => c.startsWith('dd='))?.slice(3) || '';
export const cookie = (token, secure) => `dd=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? 30 * 86400 : 0}${secure ? '; Secure' : ''}`;
