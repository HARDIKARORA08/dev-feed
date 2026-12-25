export const anyUserExists = async (db) => !!(await db.one('SELECT id FROM users LIMIT 1'));
export const findUser = (db, id) => db.one('SELECT * FROM users WHERE id = ?', id);
export const findUserByName = (db, name) => db.one('SELECT * FROM users WHERE lower(username) = lower(?)', name);
/** Returns the new user's id, or undefined if the name is taken. */
export const createUser = async (db, name, passwordHash) => (await db.one('INSERT INTO users(username, pass, created) VALUES(?,?,?) ON CONFLICT DO NOTHING RETURNING id', name, passwordHash, Date.now()))?.id;
export const savePreferences = (db, userId, preferences) => db.run('UPDATE users SET prefs = ? WHERE id = ?', JSON.stringify(preferences), userId);

export async function createSession(db, tokenHash, userId, expires) {
  await db.run('DELETE FROM sessions WHERE expires < ?', Date.now());
  await db.run('INSERT INTO sessions(token, user_id, expires) VALUES(?,?,?)', tokenHash, userId, expires);
}
export const deleteSession = (db, tokenHash) => db.run('DELETE FROM sessions WHERE token = ?', tokenHash);
export const findSessionUser = (db, tokenHash) => db.one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?', tokenHash, Date.now());
