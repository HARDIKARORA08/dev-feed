// The built-in sources, and one adapter for each kind of source.
// Every adapter returns {title?, items: [{url, title, summary, published, ...}]}.
import { parseFeed, safeUrl, stripHtml, decode } from './feedparse.js';
import { TOPIC } from './topics.js';

const rss = (ref, title, depth, ...hints) => ({ type: 'rss', ref, title, depth, hints });
const yt = (ref, title, depth, ...hints) => ({ type: 'youtube', ref, title, depth, hints });

export const CATALOG = [
  { type: 'hn', ref: 'front', title: 'Hacker News', depth: 0.5, hints: [] },
  { type: 'rss', ref: 'https://lobste.rs/rss', title: 'Lobsters', depth: 0.6, hints: [] },
  rss('https://blog.cloudflare.com/rss/', 'Cloudflare Blog', 0.65, 'networking'),
  rss('https://netflixtechblog.com/feed', 'Netflix TechBlog', 0.75, 'distributed'),
  rss('https://github.blog/engineering/feed/', 'GitHub Engineering', 0.65),
  rss('https://martinfowler.com/feed.atom', 'Martin Fowler', 0.7, 'architecture'),
  rss('https://spring.io/blog.atom', 'Spring Blog', 0.45, 'spring'),
  rss('https://inside.java/feed.xml', 'Inside Java', 0.65, 'java'),
  rss('https://www.baeldung.com/feed', 'Baeldung', 0.5, 'java'),
  rss('https://vladmihalcea.com/feed/', 'Vlad Mihalcea', 0.7, 'databases'),
  rss('https://react.dev/rss.xml', 'React Blog', 0.6, 'react'),
  rss('https://overreacted.io/rss.xml', 'Overreacted', 0.75, 'react'),
  rss('https://v8.dev/blog.atom', 'V8 Blog', 0.8, 'javascript', 'compilers'),
  rss('https://planetpostgresql.org/rss20.xml', 'Planet PostgreSQL', 0.6, 'postgres'),
  rss('https://www.allthingsdistributed.com/atom.xml', 'All Things Distributed', 0.7, 'distributed'),
  rss('https://jvns.ca/atom.xml', 'Julia Evans', 0.65, 'systems'),
  rss('https://danluu.com/atom.xml', 'Dan Luu', 0.85, 'performance'),
  rss('https://brooker.co.za/blog/rss.xml', 'Marc Brooker', 0.85, 'distributed'),
  rss('https://simonwillison.net/atom/entries/', 'Simon Willison', 0.55, 'llm'),
  rss('https://blog.bytebytego.com/feed', 'ByteByteGo Newsletter', 0.6, 'architecture'),
  rss('https://feed.infoq.com/', 'InfoQ', 0.6),
  yt('UC_ML5xP23TOWKUcc-oAE_Eg', 'Hussein Nasser', 0.65),
  yt('UCZgt6AzoyjslHTC9dz0UoTw', 'ByteByteGo', 0.5, 'architecture'),
  yt('UCs_tLP3AiwYKwdUHpltJPuA', 'GOTO Conferences', 0.75),
  yt('UCmRtPmgnQ04CMUpSUqPfhxQ', 'Java', 0.65, 'java'),
  yt('UC7yfnfvEUlXUIfm8rGLwZdA', 'Spring Developer', 0.6, 'spring'),
  yt('UCsBjURrPoezykLs9EqgamOA', 'Fireship', 0.35),
  yt('UC9-y-6csu5WGm29I7JiwpnA', 'Computerphile', 0.65),
  yt('UCHnBsf2rH-K7pn09rb3qvkA', 'CMU Database Group', 0.95, 'databases'),
  yt('UCXUPKJO5MZQN11PqgIvyuvQ', 'Andrej Karpathy', 0.9, 'llm', 'ml'),
  yt('UCdngmbVKX1Tgre699-XLlUA', 'TechWorld with Nana', 0.45, 'devops', 'kubernetes'),
];
// Channels whose Shorts fill the Reels view.
export const REEL_CHANNELS = ['UCZgt6AzoyjslHTC9dz0UoTw', 'UC_ML5xP23TOWKUcc-oAE_Eg', 'UCsBjURrPoezykLs9EqgamOA', 'UCmRtPmgnQ04CMUpSUqPfhxQ', 'UCs_tLP3AiwYKwdUHpltJPuA', 'UCdngmbVKX1Tgre699-XLlUA', 'UC7yfnfvEUlXUIfm8rGLwZdA'];
for (const id of REEL_CHANNELS) {
  const c = CATALOG.find((s) => s.type === 'youtube' && s.ref === id);
  CATALOG.push({ type: 'shorts', ref: id, title: `${c.title} (Shorts)`, depth: 0.25, hints: c.hints });
}

/** The extra sources that a topic brings when someone picks it. */
export function topicSources(id) {
  const t = TOPIC.get(id), out = [];
  if (!t) return out;
  out.push({ type: 'hnsearch', ref: t.hn, title: `Hacker News: ${t.name}`, depth: 0.6, hints: [id] });
  if (t.devto) out.push({ type: 'devto', ref: t.devto, title: `DEV: ${t.name}`, depth: 0.35, hints: [id] });
  if (t.arxiv) out.push({ type: 'arxiv', ref: t.arxiv, title: `arXiv: ${t.name}`, depth: 0.95, hints: [id] });
  return out;
}

const hnItem = (h) => ({
  url: safeUrl(h.url || `https://news.ycombinator.com/item?id=${h.objectID}`),
  title: decode(h.title || ''), summary: stripHtml(h.story_text || '').slice(0, 600), author: h.author || '',
  published: h.created_at_i * 1000, points: h.points || 0, discuss: `https://news.ycombinator.com/item?id=${h.objectID}`,
});
const HN = 'https://hn.algolia.com/api/v1/';
const days = (n) => Math.floor(Date.now() / 1000) - n * 86400;

export const adapters = {
  async rss(s, get) { return parseFeed(await get(s.ref), s.ref); },
  async youtube(s, get) {
    const f = parseFeed(await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(s.ref)}`), 'https://www.youtube.com');
    return { title: f.title, items: f.items.map((i) => ({ ...i, kind: /\/shorts\//.test(i.url) ? 'reel' : 'video' })) };
  },
  // YouTube keeps an automatic playlist of each channel's Shorts: the channel id with UUSH in place of UC.
  async shorts(s, get) {
    const f = parseFeed(await get(`https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH${encodeURIComponent(s.ref.slice(2))}`), 'https://www.youtube.com');
    return { items: f.items.map((i) => ({ ...i, url: `https://www.youtube.com/shorts/${i.videoId}`, kind: 'reel' })) };
  },
  async hn(s, get) { return { items: JSON.parse(await get(`${HN}search?tags=front_page&hitsPerPage=60`)).hits.map(hnItem) }; },
  async hnsearch(s, get) {
    const q = `query=${encodeURIComponent(s.ref)}&tags=story&restrictSearchableAttributes=title&typoTolerance=false&hitsPerPage=50`;
    return { items: JSON.parse(await get(`${HN}search?${q}&numericFilters=${encodeURIComponent(`created_at_i>${days(180)},points>15`)}`)).hits.map(hnItem) };
  },
  // All-time favourites, for the deep dives.
  async hnclassic(s, get) {
    const q = `query=${encodeURIComponent(s.ref)}&tags=story&restrictSearchableAttributes=title&typoTolerance=false&hitsPerPage=80`;
    return { items: JSON.parse(await get(`${HN}search?${q}&numericFilters=${encodeURIComponent('points>150')}`)).hits.map(hnItem) };
  },
  async devto(s, get) {
    const rows = JSON.parse(await get(`https://dev.to/api/articles?tag=${encodeURIComponent(s.ref)}&top=14&per_page=30`));
    return { items: rows.map((a) => ({
      url: safeUrl(a.url), title: a.title, summary: a.description || '', author: a.user?.name || '', published: Date.parse(a.published_at), minutes: a.reading_time_minutes,
      points: a.public_reactions_count || 0, image: safeUrl(a.cover_image || ''), tags: a.tag_list || [], discuss: safeUrl(a.url),
    })) };
  },
  async arxiv(s, get) {
    const f = parseFeed(await get(`https://export.arxiv.org/api/query?search_query=cat:${encodeURIComponent(s.ref)}&sortBy=submittedDate&sortOrder=descending&max_results=25`), 'https://arxiv.org');
    return { items: f.items.map((i) => ({ ...i, url: i.url.replace(/^http:/, 'https:'), kind: 'paper', tags: [], words: 0, image: '' })) };
  },
};
