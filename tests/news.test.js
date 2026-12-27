import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/database/open-database.js';
import { findFeedItems, findNews } from '../server/database/item-queries.js';
import { findBuzz } from '../server/news/find-buzz.js';
import { groupStories } from '../server/news/group-stories.js';
import { isAboutTech, isNotNews } from '../server/news/is-tech-news.js';
import { rankStories } from '../server/news/rank-stories.js';
import { buildProfile } from '../server/recommendations/match-profile.js';
import { detectTopics, distinctiveWords } from '../server/recommendations/detect-topics.js';
import { createSourceRefresher } from '../server/sources/refresh-sources.js';
import { createHttpServer } from '../server/http-server.js';

const now = Date.now(), HOUR = 36e5, DAY = 24 * HOUR;
let n = 0;
const article = (title, o = {}) => ({ id: ++n, url: `https://site${n}.dev/${n}`, kind: 'article', title, published: now - 5 * HOUR, points: 0, depth: 0.5, quality: 0.5, sources: [1], topics: detectTopics(title), words: distinctiveWords(title), ...o });
// Unrelated headlines, so that word counts look like a real day.
const SUBJECTS = ['Postgres', 'Kafka', 'Rust', 'Firefox', 'Redis', 'Docker', 'Python', 'Kotlin', 'Erlang', 'Nginx', 'Haskell', 'Grafana', 'Terraform', 'Zig', 'Swift', 'SQLite', 'Istio', 'Vulkan', 'Tokio', 'Elixir'];
const filler = () => SUBJECTS.map((s, i) => article(`${s} fix${i} lands in parser${i} after debate${i}`));

test('general news passes only when it is about tech', () => {
  for (const t of ['Judge bans Meta glasses in the Netherlands', 'Quantum computer passes a new milestone', 'Hackers steal records from hospital chain', 'Kimi K3.2 Flash']) assert.ok(isAboutTech(t), t);
  for (const t of ['Tell HN: Merry Christmas', 'Clint Eastwood has died', 'US ambassador threatens country', 'The best soup recipes']) assert.ok(!isAboutTech(t), t);
  assert.ok(isAboutTech('What happened on Tuesday', '', ['AI', 'Robotics']));
});

test('shopping, old articles and test versions are not news', () => {
  for (const t of ['The best laptop deals this weekend', 'Grab the new laptop at $300 off', 'An ode to header files (2019)', 'Node.js 27.0.0-alpha.0 (Alpha)']) assert.ok(isNotNews(t), t);
  for (const t of ['Rust 1.101', 'OpenAI signs chip supply agreement', 'Postgres 19 released']) assert.ok(!isNotNews(t), t);
});

test('articles about one event become one story, and separate events stay apart', () => {
  const stories = groupStories([...filler(),
    article('Judge bans Meta glasses in the Netherlands', { points: 900 }), article('Sale of Meta glasses banned in the Netherlands'), article('Meta glasses get a longer battery'),
    article('Judge bans Meta glasses in the Netherlands again', { published: now - 6 * DAY })]);
  const banned = stories.find((s) => s.points === 900);
  assert.equal(banned.items.length, 2);
  assert.equal(banned.sites.length, 2);
  assert.equal(banned.lead.title, 'Judge bans Meta glasses in the Netherlands');
  assert.equal(stories.length, SUBJECTS.length + 3);
});

test('news is ordered by your topics, but a very big story gets through', () => {
  const profile = buildProfile({ know: ['java'], learn: [] }, []);
  const stories = groupStories([article('Small gadget maker shows drone'), article('OpenJDK changes how the JVM starts', { points: 60 }), article('Chip factory halts all production', { points: 3000 })]);
  const ranked = rankStories(stories, profile, 'week', { now });
  assert.equal(ranked.at(-1).story.lead.title, 'Small gadget maker shows drone');
  assert.match(ranked.find((r) => /OpenJDK/.test(r.story.lead.title)).why, /Java/);
  assert.match(ranked.find((r) => /Chip/.test(r.story.lead.title)).why, /biggest/);
});

test('buzz finds a name that suddenly appears, and ignores what is always there', () => {
  const always = (i) => `Why Kubernetes needs part${i} for platform${i}`;
  const before = Array.from({ length: 60 }, (_, i) => (i % 4 ? `Engineers rebuild service${i} with tool${i}` : always(i)));
  const stories = groupStories([...filler(), article(always(100)), article(always(101)), article(always(102)), article(always(103)),
    article('Early users praise Zorblax for speed', { points: 300 }), article('Inside the compiler behind Zorblax', { points: 200 }), article('Three bugs found in Zorblax parser', { points: 90 })]);
  const buzz = findBuzz(stories, before, { period: 'week' });
  assert.deepEqual(buzz.map((b) => b.name), ['Zorblax']);
  assert.equal(buzz[0].stories.length, 3);
  assert.ok(buzz[0].isNew);
  // One site that keeps writing about its own product is not buzz.
  const own = Array.from({ length: 6 }, (_, i) => article(`Notes${i} on running Quuxify at scale${i}`, { url: `https://quuxify.dev/${i}` }));
  assert.ok(!findBuzz(groupStories([...filler(), ...own]), before, { period: 'week' }).some((b) => /Quuxify/.test(b.name)));
});

test('the News page: period choice, coverage, and news stays out of the main feed', async (t) => {
  const db = await openDatabase({ url: '', path: ':memory:' });
  const feed = (rows) => `<rss><channel><title>x</title>${rows.map(([title, url, age]) => `<item><title>${title}</title><link>${url}</link><pubDate>${new Date(now - age).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
  const pages = {
    'https://a.test/feed': feed([['Hospital hackers leak patient records online', 'https://a.test/1', 2 * HOUR], ['Garden show opens', 'https://a.test/2', HOUR], ['Robot vacuum learns to climb stairs', 'https://a.test/3', 5 * DAY], ['Quantum chip sets record', 'https://a.test/4', 20 * DAY]]),
    'https://b.test/feed': feed([['Hackers leak hospital patient records', 'https://b.test/1', 3 * HOUR]]),
  };
  const refresher = await createSourceRefresher(db, { log() {}, download: async (url) => { if (pages[url]) return pages[url]; throw new Error('offline'); },
    builtIn: [{ type: 'generalnews', ref: 'https://a.test/feed', title: 'A', depth: 0.4, hints: [] }, { type: 'news', ref: 'https://b.test/feed', title: 'B', depth: 0.5, hints: [] }] });
  await refresher.refresh(); await refresher.imagesDone();
  const server = createHttpServer({ db, refresher });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.close(); server.closeAllConnections(); await refresher.refresh(); await refresher.imagesDone(); await db.close(); });
  let cookie = '';
  const call = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
    return { status: r.status, ...(await r.json()) };
  };
  await call('POST', 'signup', { username: 'ana', password: 'correct horse' });

  const day = await call('GET', 'news?period=day');
  assert.equal(day.stories.length, 1);
  assert.equal(day.stories[0].alsoOn.length, 1);
  assert.equal((await call('GET', 'news?period=week')).stories.length, 2);
  assert.equal((await call('GET', 'news?period=month')).stories.length, 3);
  assert.equal((await call('PUT', 'prefs/news-period', { period: 'year' })).status, 400);
  assert.equal((await call('PUT', 'prefs/news-period', { period: 'day' })).status, 200);
  assert.equal((await call('GET', 'news')).period, 'day');
  assert.equal((await call('GET', 'feed')).items.length, 0);
  assert.equal((await findFeedItems(db, 1, '')).length, 0);

  await call('POST', `items/${day.stories[0].id}/event`, { type: 'open' });
  assert.equal((await call('GET', 'news')).stories[0].opened, true);
  const { sources } = await call('GET', 'sources');
  await call('PUT', `sources/${sources.find((s) => s.title === 'A').id}`, { muted: true });
  assert.equal((await findNews(db, 1, now - 30 * DAY, now)).length, 1);
});
