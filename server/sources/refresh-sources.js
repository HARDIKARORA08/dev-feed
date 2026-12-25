// Reads the sources on a schedule and stores what they return.
import { BUILT_IN_SOURCES, topicSources } from './source-list.js';
import { sourceReaders } from './source-readers.js';
import { detectTopics, estimateDepth, distinctiveWords } from '../recommendations/detect-topics.js';
import { estimateQuality } from '../recommendations/estimate-quality.js';
import { TOPIC } from '../recommendations/topics.js';
import { isAboutTech, isNotNews } from '../news/is-tech-news.js';
import { isEnglish } from './detect-english.js';
import { findCoverImage, findFeedLink, parseFeed, safeUrl } from './parse-rss.js';
import { downloadPage } from './download-page.js';
import { createLiveSearch } from '../search/live-search.js';
import * as sources from '../database/source-queries.js';
import * as items from '../database/item-queries.js';
import { purgeDeletedNotes } from '../database/note-queries.js';

const HALF_HOUR = 30 * 6e4, DAY = 864e5;
const LINK_SITES = new Set(['hn', 'hnbest', 'hnvideos', 'hnsearch', 'hnclassic']);
// Searches bring back the best of all years.
const ANY_AGE = new Set(['hnclassic', 'search']);
const NEWS_TYPES = new Set(['news', 'generalnews', 'hnnews', 'newprojects']);
// These also carry stories that have nothing to do with tech.
const MIXED_NEWS = new Set(['generalnews', 'hnnews']);
// The collection only changes with the app, and the month before last month hardly changes at all.
const readsOnceADay = (s) => s.type === 'collection' || (s.type === 'hnnews' && s.ref === 'before');
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Gives every form of the same address one spelling. */
export function cleanUrl(url) {
  const u = new URL(url);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|source$|mc_)/i.test(k)) u.searchParams.delete(k);
  if (/^(www\.|m\.)?youtube\.com$/.test(u.hostname) && u.pathname === '/watch') return `https://www.youtube.com/watch?v=${u.searchParams.get('v')}`;
  return u.href.replace(/\/$/, '');
}

/** Turns what a reader returned into an item to store, or null if it doesn't belong in the feed. */
export function prepareItem(raw, source, now = Date.now()) {
  if (!raw.url || !raw.title) return null;
  const title = raw.videoId ? raw.title.replace(/(\s+#[\p{L}\p{N}_]+)+\s*$/u, '') : raw.title;
  if (!raw.topics && !isEnglish(title, raw.summary)) return null;
  const published = Math.min(raw.published || now, now);
  if (!raw.topics && !ANY_AGE.has(source.type) && now - published > 400 * DAY) return null;
  const url = cleanUrl(raw.url);
  const videoId = /^[\w-]{11}$/.test(raw.videoId || '') ? raw.videoId : url.match(/^https:\/\/(?:www\.youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})/)?.[1] || null;
  const kind = raw.kind || (videoId ? 'video' : 'article');
  // Video descriptions soon turn into links and sponsors, so only the opening counts.
  const summary = raw.summary || '', opening = videoId ? summary.slice(0, 200) : summary;
  const mentioned = raw.topics ? {} : detectTopics(title, opening, raw.tags), fromLinkSite = LINK_SITES.has(source.type);
  if (NEWS_TYPES.has(source.type) && isNotNews(title, now)) return null;
  if (MIXED_NEWS.has(source.type) && !isAboutTech(title, summary, raw.tags)) return null;
  // General link sites carry stories that aren't about tech.
  if (fromLinkSite && !Object.keys(mentioned).length) return null;
  // An outage notice is only worth something on the day itself.
  if (/^status\.|status\.(com|io)$/.test(new URL(url).hostname)) return null;
  // A search can return near misses, so its topic only counts when the story itself mentions it.
  const hints = JSON.parse(source.hints).filter((t) => !fromLinkSite || t in mentioned);
  const minutes = raw.minutes || (raw.words > 250 ? Math.round(raw.words / 220) : 0);
  return {
    url, kind, videoId, published, minutes, summary, title: title.slice(0, 300), author: raw.author || '', points: raw.points || 0, discuss: raw.discuss || '',
    image: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : raw.image || '',
    // Items from the collection come with topics that were checked by hand.
    topics: raw.topics ? Object.fromEntries(raw.topics.map((t, i) => [t, i ? 0.8 : 1])) : detectTopics(title, opening, raw.tags, hints),
    quality: raw.quality ?? estimateQuality(source, raw.points), proof: raw.proof || '', quote: raw.quote || '',
    depth: estimateDepth({ kind, title, summary: opening, minutes, sourceDepth: source.depth }),
    words: distinctiveWords(title),
  };
}

export async function createSourceRefresher(db, { download = downloadPage, log = console.log, builtIn = BUILT_IN_SOURCES } = {}) {
  await db.transaction(async (t) => { for (const s of builtIn) await sources.addSharedSource(t, s); });

  // Storing runs one source at a time, because two sources often carry the same item.
  let storing = Promise.resolve();
  function store(source, rawItems) {
    const work = storing.then(() => db.transaction(async (t) => {
      const stored = [];
      for (const raw of rawItems) {
        const item = prepareItem(raw, source);
        if (item) stored.push(await items.storeItem(t, item, source.id));
      }
      return stored;
    }));
    storing = work.catch(() => {});
    return work;
  }

  async function readSource(source) {
    try {
      const result = await sourceReaders[source.type](source, download);
      const added = (await store(source, result.items)).filter((i) => i.added).length;
      await sources.recordSourceRead(db, source.id);
      return added;
    } catch (e) {
      await sources.recordSourceRead(db, source.id, String(e.message).slice(0, 200));
      return 0;
    }
  }

  /** Looks up the cover image of articles whose source didn't give one. Each page is tried once. */
  async function findMissingImages() {
    const queue = await items.findItemsWithoutImage(db, 80);
    const lane = async () => {
      for (let item; (item = queue.shift());) {
        const html = await download(item.url, { upTo: 200_000 }).catch(() => '');
        await items.saveItemImage(db, item.id, findCoverImage(html, item.url));
      }
    };
    await Promise.all([lane(), lane(), lane(), lane()]);
  }

  let running = null;
  async function refreshDue(force) {
    const due = (await sources.findSourcesReadBefore(db, Date.now() - (force ? 6e4 : HALF_HOUR))).filter((s) => !readsOnceADay(s) || s.error || Date.now() - s.fetched > DAY);
    let added = 0;
    const lane = async (queue, wait = 0) => { for (let s; (s = queue.shift());) { const found = await readSource(s); added += found; if (wait && queue.length) await pause(wait); } };
    // arXiv and DEV limit how fast one client may ask, so each gets a slow lane of its own.
    const only = (type) => due.filter((s) => s.type === type), quick = due.filter((s) => !['arxiv', 'devto'].includes(s.type));
    await Promise.all([lane(only('arxiv'), 3000), lane(only('devto'), 1500), ...Array.from({ length: 5 }, () => lane(quick))]);
    await items.deleteOldItems(db);
    await purgeDeletedNotes(db);
    if (due.length) log(`Read ${due.length} sources, ${added} new items.`);
    return { sources: due.length, added };
  }

  // Everything that searches bring in belongs to one source, which the feed leaves out.
  const searchSource = await sources.addSharedSource(db, { type: 'search', ref: 'live', title: 'Search', depth: 0.6, hints: [] });
  const liveSearch = createLiveSearch({ download, store: async (rawItems) => {
    const ids = (await store(searchSource, rawItems)).map((i) => i.id);
    await items.markFound(db, ids);
    return ids;
  } });

  let findingImages = null;
  const refresher = {
    liveSearch,
    /** Reads the sources that are due. Runs one refresh at a time. */
    refresh(force = false) {
      return (running ||= refreshDue(force).finally(() => {
        running = null;
        // Runs after the refresh, so that new items don't wait for their pictures.
        findingImages ||= findMissingImages().catch((e) => log(`Could not look up images: ${e.message}`)).finally(() => { findingImages = null; });
      }));
    },
    isRefreshing: () => !!running,
    imagesDone: () => findingImages,
    /** Adds the sources for the topics someone picked. */
    addTopics: (ids) => db.transaction(async (t) => { for (const s of ids.flatMap(topicSources)) await sources.addSharedSource(t, s); }),
    /** Loads the all-time favourites for a topic, at most once a week. Returns an error message or null. */
    async loadClassics(topicId) {
      const topic = TOPIC.get(topicId);
      const source = await sources.addSharedSource(db, { type: 'hnclassic', ref: topic.hn, title: `Classics: ${topic.name}`, depth: 0.65, hints: [topicId] });
      if (Date.now() - source.fetched > (source.error ? 6e4 : 7 * DAY)) await readSource(source);
      return (await sources.findSource(db, source.id)).error;
    },
    /** Adds a source for one person. Accepts a feed, a page that links to one, or a YouTube channel address. */
    async addPersonalSource(userId, input) {
      const found = await identifySource(input, download);
      const existing = await sources.findSourceFor(db, userId, found.type, found.ref);
      if (existing) { await sources.unmuteSource(db, userId, existing.id); return existing; }
      const source = await sources.addPersonalSource(db, userId, { ...found, depth: 0.55 });
      await readSource(source);
      return source;
    },
  };
  return refresher;
}

async function identifySource(input, download) {
  const url = safeUrl(/^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`);
  if (!url) throw new Error('Enter a web address, such as https://example.com/feed.');
  const u = new URL(url);
  if (/(^|\.)youtube\.com$/.test(u.hostname)) {
    let id = u.pathname.match(/^\/channel\/(UC[\w-]{22})/)?.[1] || u.searchParams.get('channel_id');
    if (!id) {
      const html = await download(url);
      id = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1] || html.match(/"externalId":"(UC[\w-]{22})"/)?.[1];
    }
    if (!/^UC[\w-]{22}$/.test(id || '')) throw new Error('Could not find a channel at that address. Use the address of the channel page.');
    return { type: 'youtube', ref: id, title: (await sourceReaders.youtube({ ref: id }, download)).title || 'YouTube channel' };
  }
  let ref = url, text = await download(url);
  if (!/<(rss|feed|rdf:RDF)\b/i.test(text.slice(0, 4000))) {
    ref = findFeedLink(text, url);
    if (!ref) throw new Error('No feed found at that address.');
    text = await download(ref);
  }
  return { type: 'rss', ref, title: parseFeed(text, ref).title || u.hostname };
}
