// Looks beyond what the app has collected: all years of Hacker News for articles and videos, and arXiv for papers.
import { HN, hnItem, paperItem } from '../sources/source-readers.js';
import { parseFeed } from '../sources/parse-rss.js';

const REMEMBER = 60 * 6e4, MOST_REMEMBERED = 500;
const ARXIV_PAUSE = 3000; // arXiv asks for this much time between two requests.
const askHackerNews = async (download, { query, fields, points, count }) => JSON.parse(await download(
  `${HN}search?query=${encodeURIComponent(query)}&tags=story&restrictSearchableAttributes=${fields}&typoTolerance=false&attributesToHighlight=&hitsPerPage=${count}&numericFilters=${encodeURIComponent(`points>${points}`)}`,
)).hits.map(hnItem).filter((i) => i.url);

const SITES = [
  { name: 'Hacker News', find: (words, download) => askHackerNews(download, { query: words.join(' '), fields: 'title', points: 20, count: 50 }) },
  // The author on Hacker News only shared the video, so their name would be misleading here.
  { name: 'Hacker News videos', find: async (words, download) => (await askHackerNews(download, { query: `${words.join(' ')} youtube.com`, fields: 'title,url', points: 3, count: 30 })).map((i) => ({ ...i, author: '' })) },
  { name: 'arXiv', pause: ARXIV_PAUSE, find: async (words, download) => {
    const search = [...words.map((w) => `all:${encodeURIComponent(w)}`), '(cat:cs.*+OR+cat:stat.ML)'].join('+AND+');
    return parseFeed(await download(`https://export.arxiv.org/api/query?search_query=${search}&sortBy=relevance&max_results=30`), 'https://arxiv.org').items.map(paperItem);
  } },
];

/** `store(items)` keeps what was found and returns the ids. */
export function createLiveSearch({ download, store, sites = SITES }) {
  const remembered = new Map(), turns = new Map();
  const keyOf = (query) => query.words.map((w) => w.text).join(' ');

  function inTurn(site, work) {
    if (!site.pause) return work();
    const result = (turns.get(site) || Promise.resolve()).then(work);
    turns.set(site, result.catch(() => {}).then(() => new Promise((done) => { setTimeout(done, site.pause).unref(); })));
    return result;
  }
  async function look(query) {
    const words = query.words.map((w) => w.typed.replace(/[^\p{L}\p{N}]+$/u, '')), failed = [];
    const ids = await Promise.all(sites.map(async (site) => {
      try { return await store(await inTurn(site, () => site.find(words, download))); } catch { failed.push(site.name.replace(' videos', '')); return []; }
    }));
    return { at: Date.now(), ids: ids.flat(), failed: [...new Set(failed)] };
  }

  return {
    /** The ids that an earlier search for the same words returned. */
    foundFor: (query) => new Set(remembered.get(keyOf(query))?.ids),
    /** Searches the sites, at most once an hour for the same words. Returns the names of the sites that didn't answer. */
    async search(query) {
      const key = keyOf(query), earlier = remembered.get(key);
      if (earlier?.running) return (await earlier.running).failed;
      if (earlier && !earlier.failed.length && Date.now() - earlier.at < REMEMBER) return [];
      const running = look(query);
      if (remembered.size >= MOST_REMEMBERED) remembered.delete(remembered.keys().next().value);
      remembered.set(key, { ids: earlier?.ids || [], failed: [], running });
      const result = await running;
      remembered.set(key, { ...result, ids: [...new Set([...(earlier?.ids || []), ...result.ids])] });
      return result.failed;
    },
  };
}
