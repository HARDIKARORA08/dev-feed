// One reader for each kind of source. Every reader returns {title?, items: [{url, title, summary, published, ...}]}.
import { readFile } from 'node:fs/promises';
import { parseFeed, safeUrl, stripHtml, decode } from './parse-rss.js';

const hnItem = (h) => ({
  url: safeUrl(h.url || `https://news.ycombinator.com/item?id=${h.objectID}`),
  title: decode(h.title || ''), summary: stripHtml(h.story_text || '').slice(0, 600), author: h.author || '',
  published: h.created_at_i * 1000, points: h.points || 0, discuss: `https://news.ycombinator.com/item?id=${h.objectID}`,
});
const HN = 'https://hn.algolia.com/api/v1/';
const COLLECTION = new URL('../collection/', import.meta.url);
const days = (n) => Math.floor(Date.now() / 1000) - n * 86400;

export const sourceReaders = {
  // Videos and articles that Hacker News keeps coming back to. They ship with the app: see server/collection/README.md.
  async collection() {
    const [videos, articles] = await Promise.all(['videos', 'articles'].map(async (name) => JSON.parse(await readFile(new URL(`recommended-${name}.json`, COLLECTION), 'utf8'))));
    return { items: [
      ...videos.map((v) => ({
        url: `https://www.youtube.com/watch?v=${v.video}`, videoId: v.video, title: v.title, author: v.channel, topics: v.topics, published: v.since * 1000, quality: v.quality,
        quote: v.quote, proof: `Shared by ${v.people} people on Hacker News since ${new Date(v.since * 1000).getUTCFullYear()}`, discuss: `https://news.ycombinator.com/item?id=${v.comment}`,
      })),
      ...articles.map((a) => ({
        url: safeUrl(a.url), title: a.title, topics: a.topics, published: a.since * 1000, quality: a.quality, points: a.points,
        proof: a.times > 1 ? `Came back to Hacker News ${a.times} times, ${a.points.toLocaleString('en')} points in all` : `${a.points.toLocaleString('en')} points on Hacker News`, discuss: `https://news.ycombinator.com/item?id=${a.story}`,
      })),
    ] };
  },
  async rss(source, download) { return parseFeed(await download(source.ref), source.ref); },
  async youtube(source, download) {
    const f = parseFeed(await download(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(source.ref)}`), 'https://www.youtube.com');
    return { title: f.title, items: f.items.map((i) => ({ ...i, kind: /\/shorts\//.test(i.url) ? 'reel' : 'video' })) };
  },
  // YouTube keeps an automatic playlist of each channel's Shorts: the channel id with UUSH in place of UC.
  async shorts(source, download) {
    const f = parseFeed(await download(`https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH${encodeURIComponent(source.ref.slice(2))}`), 'https://www.youtube.com');
    return { items: f.items.map((i) => ({ ...i, url: `https://www.youtube.com/shorts/${i.videoId}`, kind: 'reel' })) };
  },
  async hn(source, download) { return { items: JSON.parse(await download(`${HN}search?tags=front_page&hitsPerPage=60`)).hits.map(hnItem) }; },
  async hnbest(source, download) { return { items: JSON.parse(await download(`${HN}search?tags=story&hitsPerPage=200&numericFilters=${encodeURIComponent(`created_at_i>${days(30)},points>150`)}`)).hits.map(hnItem) }; },
  async hnvideos(source, download) {
    const q = 'query=youtube.com&restrictSearchableAttributes=url&tags=story&typoTolerance=false&hitsPerPage=300';
    return { items: JSON.parse(await download(`${HN}search?${q}&numericFilters=${encodeURIComponent(`created_at_i>${days(365)},points>40`)}`)).hits.map(hnItem) };
  },
  async hnsearch(source, download) {
    const q = `query=${encodeURIComponent(source.ref)}&tags=story&restrictSearchableAttributes=title&typoTolerance=false&hitsPerPage=50`;
    return { items: JSON.parse(await download(`${HN}search?${q}&numericFilters=${encodeURIComponent(`created_at_i>${days(180)},points>50`)}`)).hits.map(hnItem) };
  },
  // All-time favourites, for the deep dives.
  async hnclassic(source, download) {
    const q = `query=${encodeURIComponent(source.ref)}&tags=story&restrictSearchableAttributes=title&typoTolerance=false&hitsPerPage=80`;
    return { items: JSON.parse(await download(`${HN}search?${q}&numericFilters=${encodeURIComponent('points>150')}`)).hits.map(hnItem) };
  },
  async devto(source, download) {
    const rows = JSON.parse(await download(`https://dev.to/api/articles?tag=${encodeURIComponent(source.ref)}&top=14&per_page=30`));
    return { items: rows.map((a) => ({
      url: safeUrl(a.url), title: a.title, summary: a.description || '', author: a.user?.name || '', published: Date.parse(a.published_at), minutes: a.reading_time_minutes,
      points: a.public_reactions_count || 0, image: safeUrl(a.cover_image || ''), tags: a.tag_list || [], discuss: safeUrl(a.url),
    })) };
  },
  async arxiv(source, download) {
    const f = parseFeed(await download(`https://export.arxiv.org/api/query?search_query=cat:${encodeURIComponent(source.ref)}&sortBy=submittedDate&sortOrder=descending&max_results=25`), 'https://arxiv.org');
    return { items: f.items.map((i) => ({ ...i, url: i.url.replace(/^http:/, 'https:'), kind: 'paper', tags: [], words: 0, image: '' })) };
  },
};
