import test from 'node:test';
import assert from 'node:assert/strict';
import { TOPICS } from '../server/recommendations/topics.js';
import { detectTopics, estimateDepth, distinctiveWords } from '../server/recommendations/detect-topics.js';
import { parseFeed, findFeedLink, findCoverImage, stripHtml } from '../server/sources/parse-rss.js';
import { isEnglish } from '../server/sources/detect-english.js';
import { buildProfile, rankItems, scoreItem } from '../server/recommendations/rank-items.js';
import { estimateQuality, MIN_QUALITY } from '../server/recommendations/estimate-quality.js';
import { sourceReaders } from '../server/sources/source-readers.js';
import { cleanUrl, prepareItem } from '../server/sources/refresh-sources.js';
import { isPrivate } from '../server/sources/download-page.js';

const now = Date.now(), DAY = 864e5;
let n = 0;
const item = (title, o = {}) => ({ id: ++n, kind: 'article', title, published: now - DAY, points: 100, depth: 0.7, quality: 0.6, sources: [n], topics: detectTopics(title), words: distinctiveWords(title), ...o });

test('titles are matched to the right topics', () => {
  const has = (t, id) => assert.ok(id in detectTopics(t), `${t} should be ${id}, got ${JSON.stringify(detectTopics(t))}`);
  has('Virtual threads in Java 21: what the JVM really does', 'java');
  has('How C++20 coroutines work', 'cpp');
  has('Next.js and React Server Components', 'react');
  has('Tuning Postgres autovacuum', 'postgres');
  has('Go 1.25 release notes', 'go');
  assert.ok(!('java' in detectTopics('Why JavaScript arrays are strange')));
  assert.ok(!('rust' in detectTopics('How trust works online')));
  assert.deepEqual(detectTopics('My favourite soup recipe'), {});
});

test('related topics all exist', () => { for (const t of TOPICS) for (const r of t.related) assert.ok(TOPICS.some((x) => x.id === r), `${t.id} -> ${r}`); });

test('depth separates write-ups from listicles', () => {
  const deep = estimateDepth({ kind: 'article', title: 'Postgres internals: how MVCC works under the hood', minutes: 25, sourceDepth: 0.6 });
  const shallow = estimateDepth({ kind: 'article', title: '10 best VS Code tips for beginners', minutes: 2, sourceDepth: 0.4 });
  assert.ok(deep > 0.85 && shallow < 0.2, `${deep} ${shallow}`);
});

test('RSS and Atom are both read', () => {
  const rss = parseFeed(`<?xml version="1.0"?><rss><channel><title>A &amp; B</title><item><title><![CDATA[Tags <b>and</b> R&D]]></title><link>https://a.dev/1?utm_source=x</link><pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate><category>java</category><description>&lt;p&gt;Hello &amp;amp; bye&lt;/p&gt;</description></item><item><title>Bad link</title><link>javascript:alert(1)</link></item></channel></rss>`, 'https://a.dev');
  assert.equal(rss.title, 'A & B');
  assert.equal(rss.items.length, 1);
  assert.equal(rss.items[0].title, 'Tags and R&D');
  assert.equal(rss.items[0].summary, 'Hello & bye');
  assert.deepEqual(rss.items[0].tags, ['java']);
  const atom = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><title>YT</title><entry><id>yt:video:abcdefghijk</id><yt:videoId>abcdefghijk</yt:videoId><title>Talk</title><link rel="alternate" href="https://www.youtube.com/watch?v=abcdefghijk"/><published>2026-12-01T00:00:00+00:00</published><media:group><media:description>About</media:description><media:community><media:statistics views="4200"/></media:community></media:group></entry></feed>`, 'https://www.youtube.com');
  assert.equal(atom.items[0].videoId, 'abcdefghijk');
  assert.equal(atom.items[0].points, 4200);
  assert.equal(atom.items[0].summary, 'About');
  assert.throws(() => parseFeed('<html></html>', 'https://a.dev'), /not an RSS/);
  assert.equal(findFeedLink('<link rel="alternate" type="application/rss+xml" href="/feed.xml">', 'https://a.dev/blog'), 'https://a.dev/feed.xml');
  assert.equal(findCoverImage('<meta content="/cover.png" property="og:image">', 'https://a.dev/post'), 'https://a.dev/cover.png');
  assert.equal(findCoverImage('<p>none</p>', 'https://a.dev'), '');
  assert.equal(stripHtml('<script>x</script>a<br>b'), 'a b');
});

test('only English passes', () => {
  for (const t of ['How Postgres stores rows', 'Kafka vs RabbitMQ', 'Die hard: retries in distributed systems', 'React 20']) assert.ok(isEnglish(t), t);
  for (const t of ['Cómo crear una API con Node para principiantes', 'Rustで作るデータベース', 'Как работает сборщик мусора', 'Construindo uma API para seu projeto com Java']) assert.ok(!isEnglish(t), t);
});

test('the same link is recognised in its different forms', () => {
  assert.equal(cleanUrl('https://a.dev/post/?utm_source=hn#top'), 'https://a.dev/post');
  assert.equal(cleanUrl('https://www.youtube.com/watch?v=abcdefghijk&t=30'), 'https://www.youtube.com/watch?v=abcdefghijk');
});

test('private addresses are recognised', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.ok(isPrivate(ip), ip);
  for (const ip of ['1.1.1.1', '2606:4700::1111']) assert.ok(!isPrivate(ip), ip);
});

test('your background decides the order at first', () => {
  const p = buildProfile({ know: ['java'], learn: ['distributed'], depth: 0.8 }, []);
  const out = rankItems([item('Styling with CSS grid'), item('Inside the JVM garbage collector'), item('Raft consensus explained')], p, { now });
  assert.equal(out.at(-1).item.title, 'Styling with CSS grid');
  assert.match(out.find((r) => r.best === 'distributed').why, /want to learn/);
});

test('beginner pieces lose in a topic you know, and less so in one you are learning', () => {
  const intro = item('Java news', { depth: 0.2 }), deep = item('Java news', { depth: 0.8, id: intro.id });
  const know = buildProfile({ know: ['java'], learn: [], depth: 0.8 }, []);
  assert.ok(scoreItem(deep, know, { now }).score > scoreItem(intro, know, { now }).score + 0.08);
});

test('feedback moves the ranking, and fades with time', () => {
  const rust = item('Rust async runtimes'), css = item('CSS container queries');
  const ev = (type, i, at = now) => ({ type, at, topics: i.topics, words: i.words, sources: i.sources });
  const s = (events, i) => scoreItem(i, buildProfile({ know: ['java'], learn: [] }, events), { now }).score;
  assert.ok(s([ev('more', rust)], rust) > s([], rust) + 0.05);
  assert.ok(s([ev('less', css)], css) < s([], css) - 0.05);
  assert.ok(s([ev('more', rust, now - 200 * DAY)], rust) < s([ev('more', rust)], rust));
});

test('one source cannot fill the top of the feed', () => {
  const p = buildProfile({ know: ['java'], learn: [] }, []);
  const same = Array.from({ length: 10 }, (_, i) => item(`Java piece ${i}`, { sources: [999], points: 900 }));
  const other = Array.from({ length: 10 }, (_, i) => item(`JVM story ${i}`, { sources: [2000 + i], points: 300 }));
  const top = rankItems([...same, ...other], p, { now }).slice(0, 8);
  assert.ok(top.filter((r) => r.item.sources[0] === 999).length <= 4);
});

test('quality is judged by who vouches for an item', () => {
  const dev = { type: 'devto', depth: 0.35 }, hn = { type: 'hnsearch', depth: 0.6 }, blog = { type: 'rss', depth: 0.85 };
  assert.ok(estimateQuality(dev, 3) < MIN_QUALITY && estimateQuality(dev, 300) > MIN_QUALITY);
  assert.ok(estimateQuality(hn, 30) < MIN_QUALITY && estimateQuality(hn, 600) > 0.7);
  assert.ok(estimateQuality(blog) > 0.65);
  assert.ok(estimateQuality({ ...blog, owner: 1 }) > estimateQuality(blog));
});

test('unproven items stay out, and timeless ones beat average news', () => {
  const p = buildProfile({ know: ['java'], learn: [] }, []);
  const weak = item('Java loops', { quality: 0.2 }), news = item('Java 27 ships'), classic = item('How the JVM really works', { published: now - 2000 * DAY, quality: 0.95, proof: 'Shared by 40 people' });
  const out = rankItems([weak, news, classic], p, { now }).map((r) => r.item);
  assert.deepEqual(out, [classic, news]);
  assert.equal(rankItems([weak], p, { now, minQuality: 0 }).length, 1);
});

test('the collection is well formed', async () => {
  const { items } = await sourceReaders.collection();
  const ready = items.map((i) => prepareItem(i, { type: 'collection', depth: 0.7, hints: '[]' }));
  assert.ok(ready.every((i) => i && i.proof && i.quality >= 0.5 && i.quality <= 1 && Object.keys(i.topics).length && Object.keys(i.topics).every((t) => TOPICS.some((x) => x.id === t))));
  assert.equal(new Set(ready.map((i) => i.url)).size, ready.length);
});

test('items shown many times without a click sink', () => {
  const p = buildProfile({ know: ['java'], learn: [] }, []), i = item('Java records');
  assert.ok(scoreItem(i, p, { now, seen: 4 }).score < scoreItem(i, p, { now }).score * 0.65);
});
