/** Adds a source that everyone gets, or updates its details. */
export async function addSharedSource(db, { type, ref, title, depth, hints }) {
  return db.one(`INSERT INTO sources(type, ref, title, depth, hints) VALUES(?,?,?,?,?)
    ON CONFLICT(type, ref) WHERE owner IS NULL DO UPDATE SET title = excluded.title, depth = excluded.depth, hints = excluded.hints RETURNING *`, type, ref, title, depth, JSON.stringify(hints));
}
export const addPersonalSource = (db, userId, { type, ref, title, depth }) => db.one('INSERT INTO sources(type, ref, title, depth, owner) VALUES(?,?,?,?,?) RETURNING *', type, ref, title, depth, userId);
export const findSource = (db, id) => db.one('SELECT * FROM sources WHERE id = ?', id);
export const findSourceFor = (db, userId, type, ref) => db.one('SELECT * FROM sources WHERE type = ? AND ref = ? AND (owner IS NULL OR owner = ?)', type, ref, userId);
// These are read when someone asks for them, not on a schedule.
const ON_REQUEST = `('hnclassic', 'search')`;
export const findSourcesReadBefore = (db, time) => db.many(`SELECT * FROM sources WHERE type NOT IN ${ON_REQUEST} AND fetched < ?`, time);
export const recordSourceRead = (db, id, error = null) => db.run('UPDATE sources SET fetched = ?, error = ? WHERE id = ?', Date.now(), error, id);
export const findSourceNames = async (db) => new Map((await db.many('SELECT id, title, type FROM sources')).map((s) => [s.id, s]));
export const listSources = (db, userId) => db.many(`SELECT s.id, s.title, s.type, s.fetched, s.error, s.owner, m.user_id AS muted_by, (SELECT count(*) FROM item_sources WHERE source_id = s.id) AS n
  FROM sources s LEFT JOIN muted m ON m.source_id = s.id AND m.user_id = ? WHERE s.type NOT IN ${ON_REQUEST} AND (s.owner IS NULL OR s.owner = ?) ORDER BY CASE WHEN s.owner IS NULL THEN 1 ELSE 0 END, lower(s.title)`, userId, userId);
export const canSeeSource = async (db, userId, id) => !!(await db.one('SELECT id FROM sources WHERE id = ? AND (owner IS NULL OR owner = ?)', id, userId));
export const deletePersonalSource = (db, userId, id) => db.run('DELETE FROM sources WHERE id = ? AND owner = ?', id, userId);
export const muteSource = (db, userId, id) => db.run('INSERT INTO muted(user_id, source_id) VALUES(?,?) ON CONFLICT DO NOTHING', userId, id);
export const unmuteSource = (db, userId, id) => db.run('DELETE FROM muted WHERE user_id = ? AND source_id = ?', userId, id);
