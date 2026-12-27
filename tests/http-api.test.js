import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/database/open-database.js';
import { createSourceRefresher } from '../server/sources/refresh-sources.js';
import { BUILT_IN_SOURCES } from '../server/sources/source-list.js';
import { createHttpServer } from '../server/http-server.js';

// Runs on a fresh SQLite database. Set TEST_DATABASE_URL to run the same tests on PostgreSQL, which empties that database first.
async function emptyDatabase() {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const db = await openDatabase({ url });
    await db.run('DROP SCHEMA public CASCADE'); await db.run('CREATE SCHEMA public');
    await db.close();
  }
  return openDatabase(url ? { url } : { url: '', path: ':memory:' });
}

const FEED = (title, items) => `<rss><channel><title>${title}</title>${items.map(([t, u]) => `<item><title>${t}</title><link>${u}</link><pubDate>${new Date().toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
async function setup({ withCollection = false, ...opts } = {}) {
  const db = await emptyDatabase();
  const download = async (url) => {
    if (url === 'https://mine.dev/') return '<html><link rel="alternate" type="application/rss+xml" href="/feed"></html>';
    if (url === 'https://mine.dev/feed') return FEED('Mine', [['Private Java post', 'https://mine.dev/1']]);
    if (url === 'https://inside.java/1') return '<meta property="og:image" content="https://inside.java/cover.png">';
    if (url.includes('inside.java')) return FEED('Inside Java', [['JVM internals deep dive', 'https://inside.java/1'], ['Java records', 'https://inside.java/2']]);
    if (url.startsWith('https://export.arxiv.org/api/query?search_query=all:')) return `<feed><entry><title>Tracing collectors compared</title><id>http://arxiv.org/abs/1</id><published>2020-01-01T00:00:00Z</published><summary>On the jvm.</summary></entry></feed>`;
    if (url.includes('points%3E3') || url.includes('points%3E20')) return JSON.stringify({ hits: [
      { objectID: '8', title: 'Tuning the JVM', url: 'https://old.dev/tuning', points: 90, created_at_i: 1400000000 },
      { objectID: '9', title: 'JVM internals talk', url: 'https://www.youtube.com/watch?v=abcdefghijk', points: 90, created_at_i: 1400000000, author: 'someone' }] });
    if (url.includes('points%3E150')) return JSON.stringify({ hits: [{ objectID: '1', title: 'How the JVM works', url: 'https://old.dev/jvm', points: 900, created_at_i: 1500000000 }, { objectID: '2', title: 'My garden', url: 'https://old.dev/g', points: 900, created_at_i: 1500000000 }] });
    throw new Error('offline');
  };
  const refresher = await createSourceRefresher(db, { download, log() {}, builtIn: BUILT_IN_SOURCES.filter((s) => withCollection || s.type !== 'collection') });
  await refresher.refresh();
  await refresher.imagesDone();
  const server = createHttpServer({ db, refresher, ...opts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (method, path, body) => {
      const r = await fetch(base + path, { method, headers: { ...(method !== 'GET' && { 'content-type': 'application/json' }), cookie }, body: body && JSON.stringify(body) });
      if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      return { status: r.status, ...(await r.json()) };
    };
  };
  return { db, base, client, done: async () => { server.close(); server.closeAllConnections(); await refresher.refresh(); await refresher.imagesDone(); await db.close(); } };
}
const join = async (c, username) => { await c('POST', '/api/signup', { username, password: 'correct horse' }); await c('PUT', '/api/prefs', { know: ['java'], learn: [], depth: 0.75 }); };

test('accounts: sign up, sign out, sign in', async (t) => {
  const s = await setup(); t.after(s.done);
  const a = s.client();
  assert.equal((await a('GET', '/api/me')).status, 401);
  assert.equal((await a('POST', '/api/signup', { username: 'ana', password: 'short' })).status, 400);
  assert.equal((await a('POST', '/api/signup', { username: 'ana', password: 'correct horse' })).status, 200);
  assert.equal((await s.client()('POST', '/api/signup', { username: 'ANA', password: 'correct horse' })).status, 409);
  await a('POST', '/api/logout', {});
  assert.equal((await a('GET', '/api/me')).status, 401);
  assert.equal((await a('POST', '/api/login', { username: 'ana', password: 'wrong horse' })).status, 401);
  assert.equal((await a('POST', '/api/login', { username: 'ana', password: 'correct horse' })).username, 'ana');
});

test('feed: ranked, opened items leave, saved items stay in Saved', async (t) => {
  const s = await setup(); t.after(s.done);
  const a = s.client(); await join(a, 'ana');
  let f = await a('GET', '/api/feed');
  assert.equal(f.items.length, 2);
  assert.equal(f.items[0].title, 'JVM internals deep dive');
  assert.match(f.items[0].why, /Java/);
  assert.equal(f.items[0].image, 'https://inside.java/cover.png');
  const id = f.items[0].id;
  assert.equal((await a('PUT', `/api/items/${id}/saved`, { saved: true })).status, 200);
  assert.equal((await a('POST', `/api/items/${id}/event`, { type: 'open' })).status, 200);
  assert.equal((await a('GET', '/api/feed')).items.length, 1);
  assert.equal((await a('GET', '/api/saved')).items[0].id, id);
  assert.ok((await a('GET', '/api/profile')).topics.some((x) => x.id === 'java' && x.v > 0));
});

test('feed: favourites from the collection take turns with new items, and say why they are there', async (t) => {
  const s = await setup({ withCollection: true }); t.after(s.done);
  const a = s.client(); await join(a, 'ana');
  const { items } = await a('GET', '/api/feed');
  assert.equal(items.length, 24);
  assert.match(items[0].proof, /Hacker News/);
  assert.equal(items.slice(0, 6).filter((i) => !i.proof).length, 2);
  assert.ok(items.some((i) => i.kind === 'video') && items.some((i) => i.kind === 'article'));
  // Reading the collection again changes nothing.
  await s.db.run(`UPDATE sources SET fetched = 0 WHERE type = 'collection'`);
  const count = async () => Number((await s.db.one('SELECT count(*) AS n FROM items')).n), before = await count();
  await a('POST', '/api/refresh', {});
  assert.equal(await count(), before);
});

test('must-learn: a subject you opened is covered, and the list can be asked for by itself', async (t) => {
  const s = await setup({ withCollection: true }); t.after(s.done);
  const a = s.client(); await join(a, 'ana');
  const first = await a('GET', '/api/feed?only=must-learn');
  assert.ok(first.items.length === 24 && first.items.every((i) => i.why.startsWith('Must learn: ')));
  assert.equal(first.progress.covered, 0);
  await a('POST', `/api/items/${first.items[0].id}/event`, { type: 'open' });
  const second = await a('GET', '/api/feed?only=must-learn');
  assert.equal(second.progress.covered, 1);
  assert.equal(second.progress.total, first.progress.total);
  assert.ok(!second.items.some((i) => i.why === first.items[0].why));
  const fresh = await a('GET', '/api/feed?only=new');
  assert.ok(fresh.items.length && fresh.items.every((i) => !i.proof));
});

test('the layout choice is remembered and survives a change of topics', async (t) => {
  const s = await setup(); t.after(s.done);
  const a = s.client(); await join(a, 'ana');
  assert.equal((await a('PUT', '/api/prefs/layout', { layout: 'spiral' })).status, 400);
  assert.equal((await a('PUT', '/api/prefs/layout', { layout: 'tiles' })).prefs.layout, 'tiles');
  await a('PUT', '/api/prefs', { know: ['go'], learn: [], depth: 0.5 });
  const { prefs } = await a('GET', '/api/me');
  assert.deepEqual([prefs.layout, prefs.know], ['tiles', ['go']]);
});

test('deep dives add all-time classics on the topic and drop the rest', async (t) => {
  const s = await setup(); t.after(s.done);
  const a = s.client(); await join(a, 'ana');
  const titles = (await a('GET', '/api/deep?topic=java')).stages.flatMap((x) => x.items.map((i) => i.title));
  assert.ok(titles.includes('How the JVM works'));
  assert.ok(!titles.includes('My garden'));
});

test('search: stored items first, then live ones, which stay out of the feed', async (t) => {
  const s = await setup(); t.after(s.done);
  const a = s.client(), b = s.client(); await join(a, 'ana'); await join(b, 'ben');
  await a('POST', '/api/sources', { url: 'mine.dev' });
  const search = async (c, query) => { const r = await c('GET', `/api/search?${query}`); return { ...r, titles: r.items?.map((i) => i.title) }; };
  assert.deepEqual((await search(a, 'q=jvm')).titles, ['JVM internals deep dive']);
  assert.ok((await search(a, 'q=private+post')).titles.includes('Private Java post'));
  assert.deepEqual((await search(b, 'q=private+post')).titles, []);
  assert.deepEqual((await search(a, 'q=intern&typing=1')).titles, ['JVM internals deep dive']);
  assert.equal((await search(a, 'q=100%25_')).status, 200);
  assert.equal((await a('GET', '/api/search')).status, 400);
  assert.equal((await a('POST', '/api/search', { query: ' ?! ' })).status, 400);

  const feedBefore = (await b('GET', '/api/feed')).items.length;
  assert.deepEqual(await a('POST', '/api/search', { query: ' jvm ' }), { status: 200, failed: [], recentSearches: ['jvm'] });
  const all = await search(a, 'q=jvm');
  assert.deepEqual(all.counts, { article: 2, video: 1, paper: 1 });
  assert.equal(all.total, 4);
  assert.deepEqual((await search(a, 'q=jvm&kind=paper')).titles, ['Tracing collectors compared']);
  assert.deepEqual((await search(a, 'q=jvm&start=3')).items.length, 1);
  assert.equal((await b('GET', '/api/feed')).items.length, feedBefore);
  assert.ok(!(await a('GET', '/api/sources')).sources.some((x) => x.type === 'search'));

  // Results are years old, and still there after the next clean-up.
  await a('POST', '/api/refresh', {});
  const [video] = (await search(a, 'q=jvm&kind=video')).items;
  assert.equal((await a('PUT', `/api/items/${video.id}/saved`, { saved: true })).status, 200);

  await a('POST', '/api/search', { query: 'records' }); await a('POST', '/api/search', { query: 'JVM' });
  assert.deepEqual((await a('GET', '/api/me')).prefs.recentSearches, ['JVM', 'records']);
  assert.deepEqual((await b('GET', '/api/me')).prefs.recentSearches, undefined);
  assert.deepEqual((await a('DELETE', '/api/search/recent', {})).recentSearches, []);
});

test('a source one person adds stays private to them', async (t) => {
  const s = await setup(); t.after(s.done);
  const a = s.client(), b = s.client(); await join(a, 'ana'); await join(b, 'ben');
  const added = await a('POST', '/api/sources', { url: 'mine.dev' });
  assert.equal(added.title, 'Mine');
  const mine = (await a('GET', '/api/feed')).items.find((i) => i.title === 'Private Java post');
  assert.ok(mine);
  assert.ok(!(await b('GET', '/api/feed')).items.some((i) => i.title === 'Private Java post'));
  assert.equal((await b('POST', `/api/items/${mine.id}/event`, { type: 'open' })).status, 404);
  assert.ok(!(await b('GET', '/api/sources')).sources.some((x) => x.title === 'Mine'));
});

test('notes and scratchpad belong to one person and catch conflicting edits', async (t) => {
  const s = await setup(); t.after(s.done);
  const a = s.client(), b = s.client(); await join(a, 'ana'); await join(b, 'ben');
  const n = await a('POST', '/api/notes', { title: 'GC', body: 'ZGC is concurrent' });
  assert.equal((await b('GET', '/api/notes')).notes.length, 0);
  assert.equal((await b('PUT', `/api/notes/${n.id}`, { rev: 1, body: 'x' })).status, 404);
  assert.equal((await b('DELETE', `/api/notes/${n.id}`, {})).status, 404);
  assert.equal((await a('PUT', `/api/notes/${n.id}`, { rev: 1, body: 'two' })).rev, 2);
  const clash = await a('PUT', `/api/notes/${n.id}`, { rev: 1, body: 'stale' });
  assert.equal(clash.status, 409);
  assert.equal(clash.current.body, 'two');
  await a('DELETE', `/api/notes/${n.id}`, {});
  assert.equal((await a('GET', '/api/notes')).notes.length, 0);
  await a('POST', `/api/notes/${n.id}/restore`, {});
  assert.equal((await a('GET', '/api/notes')).notes.length, 1);
  assert.equal((await a('PUT', '/api/scratch', { rev: 0, body: 'todo' })).rev, 1);
  assert.equal((await a('PUT', '/api/scratch', { rev: 0, body: 'stale' })).status, 409);
  assert.equal((await b('GET', '/api/scratch')).body, '');
});

test('the server refuses forged requests, path tricks and closed sign-up', async (t) => {
  const s = await setup({ allowSignup: false }); t.after(s.done);
  assert.equal((await fetch(`${s.base}/api/login`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await fetch(`${s.base}/..%2fpackage.json`)).status, 404);
  assert.equal((await s.client()('POST', '/api/signup', { username: 'first', password: 'correct horse' })).status, 200);
  assert.equal((await s.client()('POST', '/api/signup', { username: 'second', password: 'correct horse' })).status, 403);
});
