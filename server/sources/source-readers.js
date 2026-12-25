// One reader for each kind of source. Every reader returns {title?, items: [{url, title, summary, published, ...}]}.
import { readFile } from 'node:fs/promises';
import { parseFeed, safeUrl, stripHtml, decode } from './parse-rss.js';
import { isUnwantedProject } from '../news/is-tech-news.js';

export const hnItem = (h) => ({
  url: safeUrl(h.url || `https://news.ycombinator.com/item?id=${h.objectID}`),
  title: decode(h.title || ''), summary: stripHtml(h.story_text || '').slice(0, 600), author: h.author || '',
  published: h.created_at_i * 1000, points: h.points || 0, discuss: `https://news.ycombinator.com/item?id=${h.objectID}`,
});
export const HN = 'https://hn.algolia.com/api/v1/';
export const paperItem = (i) => ({ ...i, url: i.url.replace(/^http:/, 'https:'), kind: 'paper', tags: [], words: 0, image: '' });
const COLLECTION = new URL('../collection/', import.meta.url);
const days = (n) => Math.floor(Date.now() / 1000) - n * 86400;
// Which stories the News page takes from Hacker News, by age in days and lowest number of points.
const HN_NEWS = { day: { from: 1, points: 20 }, week: { from: 7, points: 60 }, month: { from: 30, points: 120 }, before: { from: 60, to: 30, points: 120 } };

// Stars are given, and faked, far more easily than votes.
const STARS_PER_VOTE = 6;
const projectTitle = ({ name, description }) => {
  const text = description.toLowerCase().startsWith(name.toLowerCase()) ? description : `${name}: ${description}`;
  return text.length > 140 ? `${text.slice(0, 139).replace(/\s+\S*$/, '')}…` : text;
};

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
  async hnnews(source, download) {
    const { from, to = 0, points } = HN_NEWS[source.ref];
    const filters = encodeURIComponent(`created_at_i>${days(from)},created_at_i<${days(to)},points>${points}`);
    return { items: JSON.parse(await download(`${HN}search?tags=story&hitsPerPage=1000&attributesToHighlight=&numericFilters=${filters}`)).hits.map(hnItem) };
  },
  async news(source, download) { return parseFeed(await download(source.ref), source.ref); },
  async generalnews(source, download) { return parseFeed(await download(source.ref), source.ref); },
  // Projects that were started this week and already have many stars.
  async newprojects(source, download) {
    const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const found = JSON.parse(await download(`https://api.github.com/search/repositories?q=${encodeURIComponent(`created:>=${since} stars:>=300`)}&sort=stars&per_page=40`));
    return { items: found.items.filter((r) => r.description && !isUnwantedProject(`${r.name} ${r.description}`)).map((r) => ({
      url: safeUrl(r.html_url), title: projectTitle(r), summary: r.description.length > 140 ? r.description.slice(0, 600) : '', author: r.owner?.login || '', published: Date.parse(r.created_at), points: Math.round(r.stargazers_count / STARS_PER_VOTE), tags: r.topics || [],
    })) };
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
    return { items: f.items.map(paperItem) };
  },
};
