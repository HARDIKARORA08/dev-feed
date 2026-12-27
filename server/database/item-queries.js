const DAY = 864e5;
const places = (list) => list.map(() => '?').join(',');
const splitIds = (text) => String(text || '').split(',').filter(Boolean).map(Number);
// Sources whose items don't go stale, and may be older than anything else in the feed.
const NEWS = `('news', 'generalnews', 'hnnews', 'newprojects')`; // Only for the News page.
const TIMELESS = `('collection')`;
const SOURCE_IDS = `string_agg(CAST(s.id AS TEXT), ',') AS source_ids`;
// Shared sources and the person's own, without the ones they turned off. Takes the user id twice.
const VISIBLE = '(s.owner IS NULL OR s.owner = ?) AND s.id NOT IN (SELECT source_id FROM muted WHERE user_id = ?)';

const toItem = (row) => ({
  id: row.id, url: row.url, kind: row.kind, title: row.title, summary: row.summary, author: row.author, image: row.image, videoId: row.video_id, published: row.published,
  minutes: row.minutes, points: row.points, discuss: row.discuss, depth: row.depth, quality: row.quality, proof: row.proof, quote: row.quote, topics: JSON.parse(row.topics), words: JSON.parse(row.terms), sources: splitIds(row.source_ids),
});

/** Items for the feed: recent or timeless, visible to this person, and not yet opened or dismissed. */
export async function findFeedItems(db, userId, kind) {
  const ofKind = kind ? 'i.kind = ?' : `i.kind <> 'reel'`;
  const rows = await db.many(`SELECT i.*, ${SOURCE_IDS} FROM items i JOIN item_sources x ON x.item_id = i.id JOIN sources s ON s.id = x.source_id
    WHERE ${ofKind} AND (i.published > ? OR s.type IN ${TIMELESS}) AND s.type NOT IN ('hnclassic', 'search') AND s.type NOT IN ${NEWS} AND ${VISIBLE}
      AND i.id NOT IN (SELECT item_id FROM events WHERE user_id = ? AND type IN ('open','read','hide','less'))
    GROUP BY i.id ORDER BY i.quality DESC, i.published DESC LIMIT 6000`, ...(kind ? [kind] : []), Date.now() - (kind ? 365 : 180) * DAY, userId, userId, userId);
  return rows.map(toItem);
}
export async function findAllVisibleItems(db, userId) {
  const rows = await db.many(`SELECT i.*, ${SOURCE_IDS} FROM items i JOIN item_sources x ON x.item_id = i.id JOIN sources s ON s.id = x.source_id WHERE i.kind <> 'reel' AND s.type NOT IN ${NEWS} AND s.type <> 'search' AND ${VISIBLE} GROUP BY i.id`, userId, userId);
  return rows.map(toItem);
}
// What counts as news: news sites, link sites, and the blogs. DEV posts, papers and the collection don't.
const HAS_NEWS = `(s.type IN ${NEWS} OR s.type IN ('hn', 'hnbest', 'hnsearch', 'rss'))`;
/** Articles from a stretch of time, for the News page. */
export async function findNews(db, userId, from, to) {
  const rows = await db.many(`SELECT i.*, ${SOURCE_IDS} FROM items i JOIN item_sources x ON x.item_id = i.id JOIN sources s ON s.id = x.source_id
    WHERE i.kind = 'article' AND i.published > ? AND i.published <= ? AND ${HAS_NEWS} AND ${VISIBLE}
      AND i.id NOT IN (SELECT item_id FROM events WHERE user_id = ? AND type IN ('hide','less')) GROUP BY i.id`, from, to, userId, userId, userId);
  return rows.map(toItem);
}
/** The titles that link sites carried in a stretch of time. */
export const findVotedTitles = async (db, from, to) => (await db.many(`SELECT title FROM items i WHERE kind = 'article' AND published > ? AND published <= ?
  AND EXISTS (SELECT 1 FROM item_sources x JOIN sources s ON s.id = x.source_id WHERE x.item_id = i.id AND s.type = 'hnnews')`, from, to)).map((r) => r.title);
/** Items that might match a search: each word is somewhere in the text, or names a topic of the item. server/search/match-query.js decides which ones do. */
export async function findItemsWithWords(db, userId, { words, topic }) {
  const like = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`, topicLike = (id) => `%"${id}":%`;
  const values = [];
  const hasWord = words.map((w) => {
    values.push(...Array(4).fill(like(w.text)), ...(w.topic ? [topicLike(w.topic)] : []));
    return `(${['i.title', 'i.summary', 'i.author', 's.title'].map((column) => `lower(${column}) LIKE ? ESCAPE '\\'`).join(' OR ')}${w.topic ? ' OR i.topics LIKE ?' : ''})`;
  }).join(' AND ');
  if (topic) values.push(topicLike(topic));
  const rows = await db.many(`SELECT i.*, ${SOURCE_IDS} FROM items i JOIN item_sources x ON x.item_id = i.id JOIN sources s ON s.id = x.source_id
    WHERE (${hasWord}${topic ? ' OR i.topics LIKE ?' : ''}) AND ${VISIBLE} GROUP BY i.id`, ...values, userId, userId);
  return rows.map(toItem);
}
/** Returns the items in the order of the ids. */
export async function findItems(db, ids) {
  if (!ids.length) return [];
  const rows = await db.many(`SELECT i.*, ${SOURCE_IDS} FROM items i LEFT JOIN item_sources x ON x.item_id = i.id LEFT JOIN sources s ON s.id = x.source_id WHERE i.id IN (${places(ids)}) GROUP BY i.id`, ...ids);
  const byId = new Map(rows.map((row) => [row.id, toItem(row)]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}
export const canSeeItem = async (db, userId, itemId) => !!(await db.one('SELECT x.item_id FROM item_sources x JOIN sources s ON s.id = x.source_id WHERE x.item_id = ? AND (s.owner IS NULL OR s.owner = ?) LIMIT 1', itemId, userId));

/** Adds an item, or updates the one with the same address. Returns {id, added}. */
export async function storeItem(db, item, sourceId) {
  let id = (await db.one('SELECT id FROM items WHERE url = ?', item.url))?.id;
  const added = !id;
  if (added) {
    ({ id } = await db.one('INSERT INTO items(url, kind, title, summary, author, image, video_id, published, minutes, points, discuss, depth, topics, terms, quality, proof, quote) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id',
      item.url, item.kind, item.title, item.summary, item.author, item.image, item.videoId, item.published, item.minutes, item.points, item.discuss, item.depth, JSON.stringify(item.topics), JSON.stringify(item.words), item.quality, item.proof, item.quote));
  } else {
    await db.run(`UPDATE items SET points = ?, discuss = CASE WHEN discuss = '' THEN ? ELSE discuss END WHERE id = ? AND points < ?`, item.points, item.discuss, id, item.points);
    // Two sources can carry one item. The best estimate counts, and so do topics that were checked by hand.
    await db.run('UPDATE items SET quality = ? WHERE id = ? AND quality < ?', item.quality, id, item.quality);
    if (item.proof) await db.run('UPDATE items SET proof = ?, quote = ?, topics = ?, discuss = ? WHERE id = ?', item.proof, item.quote, JSON.stringify(item.topics), item.discuss, id);
  }
  await db.run('INSERT INTO item_sources(item_id, source_id) VALUES(?,?) ON CONFLICT DO NOTHING', id, sourceId);
  return { id, added };
}
/** Notes that a search just returned these items, which keeps them for a while. */
export const markFound = (db, ids) => db.transaction(async (t) => { for (const id of ids) await t.run('UPDATE items SET found = ? WHERE id = ?', Date.now(), id); });
export const findItemsWithoutImage = (db, limit) => db.many(`SELECT id, url FROM items WHERE image = '' AND image_checked = 0 AND kind = 'article' ORDER BY published DESC LIMIT ?`, limit);
export const saveItemImage = (db, id, image) => db.run('UPDATE items SET image = ?, image_checked = 1 WHERE id = ?', image, id);

/** Drops old items that nobody touched, so the database stays small. */
export async function deleteOldItems(db) {
  await db.run(`DELETE FROM items WHERE published < ? AND found < ? AND id NOT IN (SELECT item_id FROM saved) AND id NOT IN (SELECT item_id FROM events) AND id NOT IN (SELECT item_id FROM notes WHERE item_id IS NOT NULL)
    AND id NOT IN (SELECT x.item_id FROM item_sources x JOIN sources s ON s.id = x.source_id WHERE s.type = 'hnclassic' OR s.type IN ${TIMELESS})`, Date.now() - 400 * DAY, Date.now() - 30 * DAY);
  // The News page looks back two months at most.
  await db.run(`DELETE FROM items WHERE published < ? AND id NOT IN (SELECT item_id FROM saved) AND id NOT IN (SELECT item_id FROM events) AND id NOT IN (SELECT item_id FROM notes WHERE item_id IS NOT NULL)
    AND id NOT IN (SELECT x.item_id FROM item_sources x JOIN sources s ON s.id = x.source_id WHERE s.type NOT IN ${NEWS})`, Date.now() - 70 * DAY);
  await db.run('DELETE FROM seen WHERE at < ?', Date.now() - 90 * DAY);
}

// ----- what a person did with items -----
export const recordEvent = (db, userId, itemId, type) => db.run('INSERT INTO events(user_id, item_id, type, at) VALUES(?,?,?,?)', userId, itemId, type, Date.now());
export const lastEventTime = async (db, userId, itemId, type) => (await db.one('SELECT max(at) AS at FROM events WHERE user_id = ? AND item_id = ? AND type = ?', userId, itemId, type))?.at || 0;
export const deleteItemEvents = (db, userId, itemId, types) => db.run(`DELETE FROM events WHERE user_id = ? AND item_id = ? AND type IN (${places(types)})`, userId, itemId, ...types);
export const countEvents = async (db, userId) => (await db.one('SELECT count(*) AS n FROM events WHERE user_id = ?', userId)).n;
export async function deleteHistory(db, userId) {
  await db.run('DELETE FROM events WHERE user_id = ?', userId);
  await db.run('DELETE FROM seen WHERE user_id = ?', userId);
}
export async function findHistory(db, userId) {
  const rows = await db.many(`SELECT e.type, e.at, i.topics, i.terms, (SELECT string_agg(CAST(source_id AS TEXT), ',') FROM item_sources WHERE item_id = i.id) AS source_ids
    FROM events e JOIN items i ON i.id = e.item_id WHERE e.user_id = ? ORDER BY e.at DESC LIMIT 1500`, userId);
  return rows.map((e) => ({ type: e.type, at: e.at, topics: JSON.parse(e.topics), words: JSON.parse(e.terms), sources: splitIds(e.source_ids) }));
}
export const findItemIdsWithEvents = async (db, userId, types) => new Set((await db.many(`SELECT DISTINCT item_id FROM events WHERE user_id = ? AND type IN (${places(types)})`, userId, ...types)).map((r) => r.item_id));
export const findUrlsWithEvents = async (db, userId, types) => (await db.many(`SELECT url FROM items WHERE id IN (SELECT item_id FROM events WHERE user_id = ? AND type IN (${places(types)}))`, userId, ...types)).map((r) => r.url);

export const countSeen = async (db, userId) => new Map((await db.many('SELECT item_id, n FROM seen WHERE user_id = ?', userId)).map((r) => [r.item_id, r.n]));
export const markSeen = (db, userId, itemId) => db.run('INSERT INTO seen(user_id, item_id, n, at) VALUES(?,?,1,?) ON CONFLICT(user_id, item_id) DO UPDATE SET n = seen.n + 1, at = excluded.at', userId, itemId, Date.now());

export const findSavedIds = async (db, userId) => (await db.many('SELECT item_id FROM saved WHERE user_id = ? ORDER BY at DESC', userId)).map((r) => r.item_id);
export const saveItem = (db, userId, itemId) => db.run('INSERT INTO saved(user_id, item_id, at) VALUES(?,?,?) ON CONFLICT DO NOTHING', userId, itemId, Date.now());
export const unsaveItem = (db, userId, itemId) => db.run('DELETE FROM saved WHERE user_id = ? AND item_id = ?', userId, itemId);
