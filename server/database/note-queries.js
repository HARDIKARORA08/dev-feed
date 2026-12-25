const NOTE = 'SELECT n.*, i.title AS item_title, i.url AS item_url FROM notes n LEFT JOIN items i ON i.id = n.item_id WHERE n.user_id = ?';
const toNote = (n) => n && { id: n.id, title: n.title, body: n.body, pinned: !!n.pinned, rev: n.rev, updated: n.updated, item: n.item_id ? { id: n.item_id, title: n.item_title, url: n.item_url } : null };

export const listNotes = async (db, userId) => (await db.many(`${NOTE} AND n.deleted = 0 ORDER BY n.pinned DESC, n.updated DESC`, userId)).map(toNote);
export const findNote = async (db, userId, id) => toNote(await db.one(`${NOTE} AND n.id = ?`, userId, id));
export const findNoteForItem = async (db, userId, itemId) => toNote(await db.one(`${NOTE} AND n.deleted = 0 AND n.item_id = ?`, userId, itemId));
export async function createNote(db, userId, { itemId, title, body }) {
  const now = Date.now();
  const { id } = await db.one('INSERT INTO notes(user_id, item_id, title, body, created, updated) VALUES(?,?,?,?,?,?) RETURNING id', userId, itemId, title, body, now, now);
  return findNote(db, userId, id);
}
/** Saves a note if it is still at the given revision. Returns undefined if someone changed it first. */
export async function updateNote(db, userId, id, rev, { title, body, pinned, updated }) {
  const saved = await db.one('UPDATE notes SET title = ?, body = ?, pinned = ?, updated = ?, rev = rev + 1 WHERE id = ? AND user_id = ? AND rev = ? RETURNING id', title, body, Number(pinned), updated, id, userId, rev);
  return saved && findNote(db, userId, id);
}
export const deleteNote = (db, userId, id) => db.run('UPDATE notes SET deleted = ? WHERE id = ? AND user_id = ?', Date.now(), id, userId);
export const restoreNote = (db, userId, id) => db.run('UPDATE notes SET deleted = 0 WHERE id = ? AND user_id = ?', id, userId);
export const purgeDeletedNotes = (db) => db.run('DELETE FROM notes WHERE deleted > 0 AND deleted < ?', Date.now() - 30 * 864e5);

export const readScratchpad = async (db, userId) => (await db.one('SELECT body, rev FROM scratch WHERE user_id = ?', userId)) || { body: '', rev: 0 };
/** Returns the new revision, or undefined if the scratchpad was changed first. */
export async function writeScratchpad(db, userId, rev, body) {
  const row = rev === 0
    ? await db.one('INSERT INTO scratch(user_id, body, rev, updated) VALUES(?,?,1,?) ON CONFLICT DO NOTHING RETURNING rev', userId, body, Date.now())
    : await db.one('UPDATE scratch SET body = ?, rev = rev + 1, updated = ? WHERE user_id = ? AND rev = ? RETURNING rev', body, Date.now(), userId, rev);
  return row?.rev;
}
