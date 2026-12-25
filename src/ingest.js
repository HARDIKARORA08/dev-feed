import { CATALOG, adapters, topicSources } from './sources.js';
import { classify, depthOf, terms, TOPIC } from './topics.js';
import { isEnglish } from './language.js';
import { discoverFeed, parseFeed, safeUrl } from './feedparse.js';
import { get as webGet } from './fetcher.js';

const EVERY = 30 * 6e4, DAY = 864e5;
const AGGREGATORS = new Set(['hn', 'hnsearch', 'hnclassic']);

export function canonical(url) {
  const u = new URL(url);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|source$|mc_)/i.test(k)) u.searchParams.delete(k);
  if (/^(www\.|m\.)?youtube\.com$/.test(u.hostname) && u.pathname === '/watch') return `https://www.youtube.com/watch?v=${u.searchParams.get('v')}`;
  return u.href.replace(/\/$/, '');
}

export function makeIngest(db, { get = webGet, log = console.log } = {}) {
  const addShared = (s) => {
    db.run('INSERT INTO sources(type, ref, title, depth, hints) VALUES(?,?,?,?,?) ON CONFLICT(type, ref) WHERE owner IS NULL DO UPDATE SET title = excluded.title, depth = excluded.depth, hints = excluded.hints', s.type, s.ref, s.title, s.depth, JSON.stringify(s.hints));
    return db.get('SELECT * FROM sources WHERE type = ? AND ref = ? AND owner IS NULL', s.type, s.ref);
  };
  db.tx(() => CATALOG.forEach(addShared));

  function store(source, items) {
    const now = Date.now(), hints = JSON.parse(source.hints);
    let added = 0;
    db.tx(() => {
      for (const raw of items) {
        const i = raw.videoId ? { ...raw, title: raw.title.replace(/(\s+#[\p{L}\p{N}_]+)+\s*$/u, '') } : raw;
        if (!i.url || !i.title || !isEnglish(i.title, i.summary)) continue;
        const url = canonical(i.url);
        const published = Math.min(i.published || now, now);
        if (source.type !== 'hnclassic' && now - published > 400 * DAY) continue;
        const videoId = /^[\w-]{11}$/.test(i.videoId || '') ? i.videoId : url.match(/^https:\/\/(?:www\.youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})/)?.[1] || null;
        const kind = i.kind || (videoId ? 'video' : 'article');
        // General link sites carry non-tech stories. Keep only what matches a tech topic.
        // Video descriptions soon turn into links and sponsors, so only the opening counts.
        const about = videoId ? (i.summary || '').slice(0, 200) : i.summary;
        const own = classify(i.title, about, i.tags), linkSite = AGGREGATORS.has(source.type);
        if (linkSite && !Object.keys(own).length) continue;
        // A search can return near misses, so its topic only counts when the story itself mentions it.
        const topics = classify(i.title, about, i.tags, linkSite ? hints.filter((t) => t in own) : hints);
        const minutes = i.minutes || (i.words > 250 ? Math.round(i.words / 220) : 0);
        const depth = depthOf({ kind, title: i.title, summary: about, minutes, sourceDepth: source.depth });
        const old = db.get('SELECT id FROM items WHERE url = ?', url);
        let id = old?.id;
        if (old) db.run('UPDATE items SET points = max(points, ?), discuss = CASE WHEN discuss = ? THEN ? ELSE discuss END, minutes = max(minutes, ?) WHERE id = ?', i.points || 0, '', i.discuss || '', minutes, id);
        else {
          const image = videoId ? `https://i.ytimg.com/vi/${videoId}/${kind === 'reel' ? 'hqdefault' : 'mqdefault'}.jpg` : i.image || '';
          id = Number(db.run('INSERT INTO items(url, kind, title, summary, author, image, video_id, published, minutes, points, discuss, depth, topics, terms) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            url, kind, i.title.slice(0, 300), i.summary || '', i.author || '', image, videoId, published, minutes, i.points || 0, i.discuss || '', depth, JSON.stringify(topics), JSON.stringify(terms(i.title))).lastInsertRowid);
          added++;
        }
        db.run('INSERT OR IGNORE INTO item_sources VALUES(?,?)', id, source.id);
      }
    });
    return added;
  }

  async function refreshSource(s) {
    try {
      const { items } = await adapters[s.type](s, get);
      const n = store(s, items);
      db.run('UPDATE sources SET fetched = ?, error = NULL WHERE id = ?', Date.now(), s.id);
      return n;
    } catch (e) {
      db.run('UPDATE sources SET fetched = ?, error = ? WHERE id = ?', Date.now(), String(e.message).slice(0, 200), s.id);
      return 0;
    }
  }

  let running = null;
  /** Refreshes the sources that are due. Runs one refresh at a time. */
  function refresh(force = false) {
    return (running ||= (async () => {
      const due = db.all("SELECT * FROM sources WHERE type <> 'hnclassic' AND fetched < ?", Date.now() - (force ? 6e4 : EVERY));
      let added = 0;
      const queue = [...due];
      // arXiv and DEV limit how fast one client may ask, so each gets a slow lane of its own.
      const only = (t) => queue.filter((s) => s.type === t), quick = queue.filter((s) => !['arxiv', 'devto'].includes(s.type));
      const lane = async (q, wait) => { for (let s; (s = q.shift());) { added += await refreshSource(s); if (wait && q.length) await new Promise((r) => setTimeout(r, wait)); } };
      await Promise.all([lane(only('arxiv'), 3000), lane(only('devto'), 1500), ...Array.from({ length: 5 }, () => lane(quick, 0))]);
      prune();
      if (due.length) log(`Refreshed ${due.length} sources, ${added} new items.`);
      return { sources: due.length, added };
    })().finally(() => { running = null; }));
  }

  // Old items nobody touched are dropped, so the database stays small.
  function prune() {
    db.run(`DELETE FROM items WHERE published < ? AND id NOT IN (SELECT item_id FROM saved) AND id NOT IN (SELECT item_id FROM events) AND id NOT IN (SELECT item_id FROM notes WHERE item_id IS NOT NULL)
      AND id NOT IN (SELECT item_id FROM item_sources JOIN sources ON sources.id = source_id WHERE type = 'hnclassic')`, Date.now() - 400 * DAY);
    db.run('DELETE FROM notes WHERE deleted > 0 AND deleted < ?', Date.now() - 30 * DAY);
    db.run('DELETE FROM seen WHERE at < ?', Date.now() - 90 * DAY);
  }

  return {
    refresh,
    refreshing: () => !!running,
    /** Adds the sources for the topics someone picked. */
    addTopics(ids) { db.tx(() => ids.flatMap(topicSources).forEach(addShared)); },
    /** Loads the all-time favourites for a topic, at most once a week. */
    async classics(topicId) {
      const t = TOPIC.get(topicId);
      const s = addShared({ type: 'hnclassic', ref: t.hn, title: `Classics: ${t.name}`, depth: 0.65, hints: [topicId] });
      if (Date.now() - s.fetched > (s.error ? 6e4 : 7 * DAY)) await refreshSource(s);
      return db.get('SELECT error FROM sources WHERE id = ?', s.id).error;
    },
    /** Adds a feed that one person asked for. Accepts a feed, a page that links to one, or a YouTube channel address. */
    async addCustom(userId, input) {
      let url = safeUrl(/^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`);
      if (!url) throw new Error('Enter a web address, such as https://example.com/feed.');
      let type = 'rss', ref = url, title = '';
      const u = new URL(url);
      if (/(^|\.)youtube\.com$/.test(u.hostname)) {
        let id = u.pathname.match(/^\/channel\/(UC[\w-]{22})/)?.[1] || u.searchParams.get('channel_id');
        if (!id) {
          const html = await get(url);
          id = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1] || html.match(/"externalId":"(UC[\w-]{22})"/)?.[1];
        }
        if (!/^UC[\w-]{22}$/.test(id || '')) throw new Error('Could not find a channel at that address. Use the address of the channel page.');
        type = 'youtube'; ref = id;
        title = (await adapters.youtube({ ref }, get)).title;
      } else {
        let text = await get(url);
        if (!/<(rss|feed|rdf:RDF)\b/i.test(text.slice(0, 4000))) {
          ref = discoverFeed(text, url);
          if (!ref) throw new Error('No feed found at that address.');
          text = await get(ref);
        }
        title = parseFeed(text, ref).title;
      }
      const have = db.get('SELECT * FROM sources WHERE type = ? AND ref = ? AND (owner IS NULL OR owner = ?)', type, ref, userId);
      if (have) { db.run('DELETE FROM muted WHERE user_id = ? AND source_id = ?', userId, have.id); return have; }
      const id = db.run('INSERT INTO sources(type, ref, title, depth, owner) VALUES(?,?,?,?,?)', type, ref, title || u.hostname, 0.55, userId).lastInsertRowid;
      const s = db.get('SELECT * FROM sources WHERE id = ?', id);
      await refreshSource(s);
      return s;
    },
    store,
  };
}
