import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import * as users from '../database/user-queries.js';

const deriveKey = promisify(scrypt);
const THIRTY_DAYS = 30 * 864e5;
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await deriveKey(password, salt, 64)).toString('hex')}`;
}
// Checked when the username doesn't exist, so that both cases take the same time.
const NO_PASSWORD = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
export async function checkPassword(password, stored) {
  const [salt, key] = (stored || NO_PASSWORD).split(':').map((h) => Buffer.from(h, 'hex'));
  return timingSafeEqual(await deriveKey(password, salt, 64), key) && !!stored;
}

export async function startSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  await users.createSession(db, hashToken(token), userId, Date.now() + THIRTY_DAYS);
  return token;
}
export const endSession = (db, token) => users.deleteSession(db, hashToken(token));
export const findSignedInUser = async (db, token) => (token ? users.findSessionUser(db, hashToken(token)) : undefined);

export const readSessionCookie = (header = '') => header.split(/;\s*/).find((c) => c.startsWith('dd='))?.slice(3) || '';
export const sessionCookie = (token, secure) => `dd=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? THIRTY_DAYS / 1000 : 0}${secure ? '; Secure' : ''}`;
