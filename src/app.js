import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as auth from './auth.js';
import { TOPICS, TOPIC, PRESETS } from './topics.js';
import { buildProfile, rank, EVENT_WEIGHT } from './recommend.js';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const HEADERS = {
  // YouTube's player refuses to start without a referrer, so this sends the origin and nothing more.
  'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; img-src 'self' https: data:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
class Fail extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const need = (ok, message, status = 400) => { if (!ok) throw new Fail(status, message); };
const str = (v, max, name) => { need(typeof v === 'string' && v.length <= max, `${name} is missing or too long.`); return v; };
const topicList = (v) => { need(Array.isArray(v) && v.every((t) => TOPIC.has(t)), 'Unknown topic.'); return [...new Set(v)]; };

export function makeApp(db, ingest, { allowSignup = true, secure = false } = {}) {
  const rankings = new Map(); // One saved ranking per person, view and filter, so that paging stays stable.
  const attempts = new Map();
  const limited = (key) => {
    const now = Date.now(), a = (attempts.get(key) || []).filter((t) => now - t < 15 * 6e4);
    if (attempts.size > 5000) attempts.clear();
    attempts.set(key, a);
    return a;
  };
  const prefsOf = (u) => JSON.parse(u.prefs);
  const account = (u) => ({ username: u.username, prefs: prefsOf(u) });
  const VISIBLE = '(s.owner IS NULL OR s.owner = ?) AND s.id NOT IN (SELECT source_id FROM muted WHERE user_id = ?)';

  const hydrate = (r) => ({ id: r.id, url: r.url, kind: r.kind, title: r.title, summary: r.summary, author: r.author, image: r.image, videoId: r.video_id, published: r.published, minutes: r.minutes, points: r.points, discuss: r.discuss, depth: r.depth, topics: JSON.parse(r.topics), terms: JSON.parse(r.terms), sources: String(r.sids || '').split(',').filter(Boolean).map(Number) });
  const sourceNames = () => new Map(db.all('SELECT id, title, type FROM sources').map((s) => [s.id, s]));
  const present = (i, names, saved, extra = {}) => {
    const { terms, sources, ...rest } = i;
    const s = names.get(sources[0]);
    const host = new URL(i.url).hostname.replace(/^www\./, '');
    return { ...rest, summary: i.summary.slice(0, 280), topics: Object.keys(i.topics), source: !s ? host : s.type.startsWith('hn') ? host : s.title.replace(/ \(Shorts\)$/, ''), saved: saved.has(i.id), ...extra };
  };
  /** Drops later copies of the same story from another address. */
  const unique = (items) => { const had = new Set(); return items.filter((i) => { const k = i.title.toLowerCase().replace(/\(\d{4}\)|[^\p{L}\p{N}]/gu, ''); return !had.has(k) && had.add(k); }); };
  const savedSet = (u) => new Set(db.all('SELECT item_id FROM saved WHERE user_id = ?', u.id).map((r) => r.item_id));
  const itemsById = (u, ids) => {
    if (!ids.length) return [];
    const rows = db.all(`SELECT i.*, (SELECT group_concat(source_id) FROM item_sources WHERE item_id = i.id) sids FROM items i WHERE i.id IN (SELECT value FROM json_each(?))`, JSON.stringify(ids));
    const by = new Map(rows.map((r) => [r.id, hydrate(r)]));
    return ids.map((id) => by.get(id)).filter(Boolean);
  };
  const canSee = (u, id) => db.get(`SELECT 1 FROM item_sources x JOIN sources s ON s.id = x.source_id WHERE x.item_id = ? AND (s.owner IS NULL OR s.owner = ?)`, id, u.id);

  function profileOf(u) {
    const ev = db.all(`SELECT e.type, e.at, i.topics, i.terms, (SELECT group_concat(source_id) FROM item_sources WHERE item_id = i.id) sids FROM events e JOIN items i ON i.id = e.item_id WHERE e.user_id = ? ORDER BY e.at DESC LIMIT 1500`, u.id)
      .map((e) => ({ type: e.type, at: e.at, topics: JSON.parse(e.topics), terms: JSON.parse(e.terms), sources: String(e.sids || '').split(',').filter(Boolean).map(Number) }));
    return buildProfile(prefsOf(u), ev);
  }
  function ranked(u, { kind, topic }) {
    const where = kind === 'reel' ? "i.kind = 'reel'" : kind ? 'i.kind = ?' : "i.kind <> 'reel'";
    const args = kind && kind !== 'reel' ? [kind] : [];
    let items = db.all(`SELECT i.*, group_concat(s.id) sids FROM items i JOIN item_sources x ON x.item_id = i.id JOIN sources s ON s.id = x.source_id
      WHERE ${where} AND i.published > ? AND s.type <> 'hnclassic' AND ${VISIBLE}
        AND i.id NOT IN (SELECT item_id FROM events WHERE user_id = ? AND type IN ('open','read','hide','less'))
      GROUP BY i.id ORDER BY i.published DESC LIMIT 4000`, ...args, Date.now() - (kind ? 365 : 180) * 864e5, u.id, u.id, u.id).map(hydrate);
    if (topic) items = items.filter((i) => i.topics[topic]);
    const seen = new Map(db.all('SELECT item_id, n FROM seen WHERE user_id = ?', u.id).map((r) => [r.item_id, r.n]));
    return rank(unique(items), profileOf(u), { seen });
  }

  const noteOut = (n) => ({ id: n.id, title: n.title, body: n.body, pinned: !!n.pinned, deleted: !!n.deleted, rev: n.rev, updated: n.updated, item: n.item_id ? { id: n.item_id, title: n.item_title, url: n.item_url } : null });
  const NOTE = 'SELECT n.*, i.title item_title, i.url item_url FROM notes n LEFT JOIN items i ON i.id = n.item_id WHERE n.user_id = ?';
  const noteOf = (u, id) => { const n = db.get(`${NOTE} AND n.id = ?`, u.id, id); need(n, 'That note no longer exists.', 404); return n; };
  const record = (u, id, type) => db.run('INSERT INTO events(user_id, item_id, type, at) VALUES(?,?,?,?)', u.id, id, type, Date.now());

  const routes = {
    'POST /api/signup': async ({ body, res, ip }) => {
      need(allowSignup || !db.get('SELECT 1 FROM users'), 'New accounts are turned off on this server.', 403);
      const name = str(body.username, 40, 'Username').trim();
      need(/^[\p{L}\p{N}_.-]{2,40}$/u.test(name), 'Use 2 to 40 letters, numbers, dots, dashes or underscores for the username.');
      need(str(body.password, 200, 'Password').length >= 8, 'Use at least 8 characters for the password.');
      const tries = limited(`signup ${ip}`);
      need(tries.length < 20, 'Too many attempts. Try again in 15 minutes.', 429);
      tries.push(Date.now());
      const pass = await auth.hashPassword(body.password);
      need(!db.get('SELECT 1 FROM users WHERE username = ?', name), 'That username is taken.', 409);
      const id = Number(db.run('INSERT INTO users(username, pass, created) VALUES(?,?,?)', name, pass, Date.now()).lastInsertRowid);
      res.setHeader('set-cookie', auth.cookie(auth.startSession(db, id), secure));
      return account(db.get('SELECT * FROM users WHERE id = ?', id));
    },
    'POST /api/login': async ({ body, res, ip }) => {
      const name = str(body.username, 40, 'Username').trim(), password = str(body.password, 200, 'Password');
      const tries = limited(`login ${ip} ${name.toLowerCase()}`);
      need(tries.length < 10, 'Too many attempts. Try again in 15 minutes.', 429);
      tries.push(Date.now());
      const u = db.get('SELECT * FROM users WHERE username = ?', name);
      need(await auth.checkPassword(password, u?.pass), 'The username or password is wrong.', 401);
      tries.length = 0;
      res.setHeader('set-cookie', auth.cookie(auth.startSession(db, u.id), secure));
      return account(u);
    },
    'POST /api/logout': ({ res, token }) => { auth.endSession(db, token); res.setHeader('set-cookie', auth.cookie('', secure)); return {}; },
    'GET /api/meta': () => ({ topics: TOPICS.map(({ id, name, group }) => ({ id, name, group })), presets: PRESETS, signup: allowSignup || !db.get('SELECT 1 FROM users') }),
    'GET /api/me': ({ user }) => account(user),
    'PUT /api/prefs': ({ user, body }) => {
      const know = topicList(body.know), learn = topicList(body.learn).filter((t) => !know.includes(t));
      need(know.length + learn.length > 0, 'Pick at least one topic.');
      need(typeof body.depth === 'number' && body.depth >= 0 && body.depth <= 1, 'Depth must be between 0 and 1.');
      const prefs = { know, learn, depth: body.depth };
      db.run('UPDATE users SET prefs = ? WHERE id = ?', JSON.stringify(prefs), user.id);
      ingest.addTopics([...know, ...learn]);
      ingest.refresh();
      return { username: user.username, prefs };
    },
    'GET /api/feed': ({ user, query }) => {
      const kind = ['article', 'video', 'reel', 'paper'].includes(query.get('kind')) ? query.get('kind') : '';
      const topic = TOPIC.has(query.get('topic')) ? query.get('topic') : '';
      const key = `${user.id}|${kind}|${topic}`, [stamp, off] = (query.get('cursor') || '').split(':').map(Number);
      let snap = rankings.get(key), at = off || 0;
      if (!snap || !stamp || snap.stamp !== stamp) {
        if (rankings.size > 500) rankings.clear();
        snap = { stamp: Date.now(), list: ranked(user, { kind, topic }).map(({ item, why }) => ({ id: item.id, why })) };
        rankings.set(key, snap);
        at = 0; // The page drops anything it already shows.
      }
      const page = snap.list.slice(at, at + 24), names = sourceNames(), saved = savedSet(user), why = new Map(page.map((p) => [p.id, p.why]));
      return { items: itemsById(user, page.map((p) => p.id)).map((i) => present(i, names, saved, { why: why.get(i.id) })), cursor: at + 24 < snap.list.length ? `${snap.stamp}:${at + 24}` : null, refreshing: ingest.refreshing() };
    },
    'GET /api/deep': async ({ user, query }) => {
      const topic = query.get('topic');
      need(TOPIC.has(topic), 'Unknown topic.');
      const error = await ingest.classics(topic);
      const rows = db.all(`SELECT i.*, group_concat(s.id) sids FROM items i JOIN item_sources x ON x.item_id = i.id JOIN sources s ON s.id = x.source_id WHERE i.kind <> 'reel' AND ${VISIBLE} GROUP BY i.id`, user.id, user.id).map(hydrate).filter((i) => i.topics[topic] >= 0.5);
      const worth = (i) => 0.45 * Math.min(1, Math.log1p(i.points) / Math.log(i.videoId ? 3e6 : 1500)) + 0.3 * i.topics[topic] + 0.25 * i.depth;
      const opened = new Set(db.all("SELECT DISTINCT item_id FROM events WHERE user_id = ? AND type IN ('open','read')", user.id).map((r) => r.item_id));
      const hidden = new Set(db.all("SELECT DISTINCT item_id FROM events WHERE user_id = ? AND type IN ('hide','less')", user.id).map((r) => r.item_id));
      const best = unique(rows.filter((i) => !hidden.has(i.id)).sort((a, b) => worth(b) - worth(a)));
      const names = sourceNames(), saved = savedSet(user);
      const stage = (lo, hi, n) => {
        const count = {};
        return best.filter((i) => i.depth >= lo && i.depth < hi)
          .filter((i) => { const h = i.videoId ? `v${i.sources[0]}` : new URL(i.url).hostname; count[h] = (count[h] || 0) + 1; return count[h] <= 2; })
          .slice(0, n).map((i) => present(i, names, saved, { opened: opened.has(i.id) }));
      };
      return { topic, error, stages: [
        { name: 'Get the idea', items: stage(0, 0.6, 5) },
        { name: 'Work through it', items: stage(0.6, 0.8, 8) },
        { name: 'Go all the way down', items: stage(0.8, 1.01, 8) },
      ] };
    },
    'POST /api/refresh': async ({ }) => ingest.refresh(true),
    'POST /api/seen': ({ user, body }) => {
      need(Array.isArray(body.ids) && body.ids.length <= 200 && body.ids.every(Number.isInteger), 'Bad list.');
      db.tx(() => { for (const id of body.ids) if (canSee(user, id)) db.run('INSERT INTO seen VALUES(?,?,1,?) ON CONFLICT DO UPDATE SET n = n + 1, at = excluded.at', user.id, id, Date.now()); });
      return {};
    },
    'POST /api/items/:id/event': ({ user, body, id }) => {
      need(['open', 'read', 'bounce', 'more', 'less', 'hide'].includes(body.type) && body.type in EVENT_WEIGHT, 'Unknown event.');
      need(canSee(user, id), 'That item no longer exists.', 404);
      const last = db.get('SELECT at FROM events WHERE user_id = ? AND item_id = ? AND type = ? ORDER BY at DESC', user.id, id, body.type);
      if (!last || Date.now() - last.at > 864e5) record(user, id, body.type);
      return {};
    },
    // Undoes the last "less like this" or "more like this" on an item.
    'DELETE /api/items/:id/event': ({ user, id }) => { db.run("DELETE FROM events WHERE user_id = ? AND item_id = ? AND type IN ('less','hide','more')", user.id, id); return {}; },
    'PUT /api/items/:id/saved': ({ user, body, id }) => {
      need(canSee(user, id), 'That item no longer exists.', 404);
      db.run("DELETE FROM events WHERE user_id = ? AND item_id = ? AND type IN ('save','unsave')", user.id, id);
      if (body.saved) { db.run('INSERT OR IGNORE INTO saved VALUES(?,?,?)', user.id, id, Date.now()); record(user, id, 'save'); } else db.run('DELETE FROM saved WHERE user_id = ? AND item_id = ?', user.id, id);
      return {};
    },
    'GET /api/saved': ({ user }) => {
      const ids = db.all('SELECT item_id FROM saved WHERE user_id = ? ORDER BY at DESC LIMIT 500', user.id).map((r) => r.item_id), names = sourceNames(), saved = new Set(ids);
      return { items: itemsById(user, ids).map((i) => present(i, names, saved)) };
    },
    'GET /api/profile': ({ user }) => {
      const p = profileOf(user);
      const top = Object.entries(p.topics).map(([id, v]) => ({ id, name: TOPIC.get(id)?.name, v: Math.tanh(v / 12) })).filter((t) => t.name && Math.abs(t.v) > 0.03).sort((a, b) => b.v - a.v);
      return { topics: top, words: Object.entries(p.terms).filter(([, v]) => v > 0.8).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([w]) => w), events: db.get('SELECT count(*) n FROM events WHERE user_id = ?', user.id).n };
    },
    'DELETE /api/profile': ({ user }) => { db.run('DELETE FROM events WHERE user_id = ?', user.id); db.run('DELETE FROM seen WHERE user_id = ?', user.id); return {}; },
    'GET /api/sources': ({ user }) => ({ sources: db.all(`SELECT s.id, s.title, s.type, s.fetched, s.error, s.owner IS NOT NULL mine, s.id IN (SELECT source_id FROM muted WHERE user_id = ?) muted, (SELECT count(*) FROM item_sources WHERE source_id = s.id) n
      FROM sources s WHERE s.type <> 'hnclassic' AND (s.owner IS NULL OR s.owner = ?) ORDER BY mine DESC, s.title COLLATE NOCASE`, user.id, user.id) }),
    'POST /api/sources': async ({ user, body }) => {
      try { const s = await ingest.addCustom(user.id, str(body.url, 500, 'Address').trim()); return { id: s.id, title: s.title }; } catch (e) { throw new Fail(400, e.message); }
    },
    'PUT /api/sources/:id': ({ user, body, id }) => {
      need(db.get('SELECT 1 FROM sources WHERE id = ? AND (owner IS NULL OR owner = ?)', id, user.id), 'That source no longer exists.', 404);
      db.run(body.muted ? 'INSERT OR IGNORE INTO muted VALUES(?,?)' : 'DELETE FROM muted WHERE user_id = ? AND source_id = ?', user.id, id);
      return {};
    },
    'DELETE /api/sources/:id': ({ user, id }) => { db.run('DELETE FROM sources WHERE id = ? AND owner = ?', id, user.id); return {}; },

    'GET /api/notes': ({ user }) => ({ notes: db.all(`${NOTE} AND n.deleted = 0 ORDER BY n.pinned DESC, n.updated DESC`, user.id).map(noteOut) }),
    'POST /api/notes': ({ user, body }) => {
      const itemId = body.itemId ?? null;
      if (itemId !== null) {
        need(Number.isInteger(itemId) && canSee(user, itemId), 'That item no longer exists.', 404);
        const have = db.get(`${NOTE} AND n.deleted = 0 AND n.item_id = ?`, user.id, itemId);
        if (have) return noteOut(have);
        record(user, itemId, 'note');
      }
      const now = Date.now();
      const id = db.run('INSERT INTO notes(user_id, item_id, title, body, created, updated) VALUES(?,?,?,?,?,?)', user.id, itemId, str(body.title ?? '', 300, 'Title'), str(body.body ?? '', 200000, 'Note'), now, now).lastInsertRowid;
      return noteOut(noteOf(user, id));
    },
    'PUT /api/notes/:id': ({ user, body, id }) => {
      const n = noteOf(user, id);
      if (body.rev !== n.rev) throw new Fail(409, 'This note was changed somewhere else.', { current: noteOut(n) });
      db.run('UPDATE notes SET title = ?, body = ?, pinned = ?, rev = rev + 1, updated = ? WHERE id = ?', str(body.title ?? n.title, 300, 'Title'), str(body.body ?? n.body, 200000, 'Note'), body.pinned === undefined ? n.pinned : Number(!!body.pinned), 'title' in body || 'body' in body ? Date.now() : n.updated, id);
      return noteOut(noteOf(user, id));
    },
    'DELETE /api/notes/:id': ({ user, id }) => { noteOf(user, id); db.run('UPDATE notes SET deleted = ? WHERE id = ?', Date.now(), id); return {}; },
    'POST /api/notes/:id/restore': ({ user, id }) => { noteOf(user, id); db.run('UPDATE notes SET deleted = 0 WHERE id = ?', id); return noteOut(noteOf(user, id)); },
    'GET /api/scratch': ({ user }) => db.get('SELECT body, rev, updated FROM scratch WHERE user_id = ?', user.id) || { body: '', rev: 0, updated: 0 },
    'PUT /api/scratch': ({ user, body }) => {
      const s = db.get('SELECT body, rev FROM scratch WHERE user_id = ?', user.id) || { body: '', rev: 0 };
      if (body.rev !== s.rev) throw new Fail(409, 'The scratchpad was changed somewhere else.', { current: s });
      db.run('INSERT INTO scratch VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET body = excluded.body, rev = excluded.rev, updated = excluded.updated', user.id, str(body.body, 200000, 'Scratchpad'), s.rev + 1, Date.now());
      return { rev: s.rev + 1 };
    },
  };
  const OPEN = new Set(['POST /api/signup', 'POST /api/login', 'GET /api/meta']);

  async function readBody(req) {
    let size = 0;
    const parts = [];
    for await (const c of req) { size += c.length; need(size <= 1e6, 'That is too large.', 413); parts.push(c); }
    if (!size) return {};
    try { const b = JSON.parse(Buffer.concat(parts)); if (b && typeof b === 'object') return b; } catch { /* handled below */ }
    throw new Fail(400, 'Bad request.');
  }
  async function serveFile(path, res) {
    const rel = normalize(decodeURIComponent(path)).replace(/^([/\\]|\.\.)+/, '');
    const file = join(PUBLIC, rel || 'index.html');
    need(file.startsWith(PUBLIC), 'Not found.', 404);
    const data = await readFile(file).catch(() => { throw new Fail(404, 'Not found.'); });
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': extname(file) === '.woff2' ? 'max-age=31536000' : 'no-cache' }).end(data);
  }

  return createServer(async (req, res) => {
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    try {
      const url = new URL(req.url, 'http://x');
      if (!url.pathname.startsWith('/api/')) { need(req.method === 'GET' || req.method === 'HEAD', 'Not found.', 404); return await serveFile(url.pathname, res); }
      const id = url.pathname.match(/\/(\d+)(?=\/|$)/)?.[1], key = `${req.method} ${url.pathname.replace(/\/\d+(?=\/|$)/, '/:id')}`;
      need(Object.hasOwn(routes, key), 'Not found.', 404);
      // Browsers can't send this content type across sites without asking first, which stops forged requests.
      if (req.method !== 'GET') need((req.headers['content-type'] || '').startsWith('application/json'), 'Send JSON.', 415);
      const token = auth.readCookie(req.headers.cookie), user = auth.sessionUser(db, token);
      need(user || OPEN.has(key), 'Sign in first.', 401);
      const out = await routes[key]({ req, res, user, token, id: id && Number(id), query: url.searchParams, body: req.method === 'GET' ? {} : await readBody(req), ip: req.socket.remoteAddress });
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(out));
    } catch (e) {
      if (!e.status && !(e instanceof URIError)) console.error(e);
      if (!res.headersSent) res.writeHead(e.status || 500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: e.status ? e.message : 'Something went wrong on the server.', ...e.extra }));
    }
  });
}
