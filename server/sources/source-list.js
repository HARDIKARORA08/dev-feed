// The built-in sources, and the extra ones that each topic brings.
import { TOPIC } from '../recommendations/topics.js';
import { NEWS_SOURCES } from './news-source-list.js';

const rss = (ref, title, depth, ...hints) => ({ type: 'rss', ref, title, depth, hints });
const yt = (ref, title, depth, ...hints) => ({ type: 'youtube', ref, title, depth, hints });

export const BUILT_IN_SOURCES = [
  ...NEWS_SOURCES,
  { type: 'collection', ref: 'hacker-news-favourites', title: 'Hacker News favourites', depth: 0.7, hints: [] },
  { type: 'hn', ref: 'front', title: 'Hacker News', depth: 0.5, hints: [] },
  { type: 'hnbest', ref: 'month', title: 'Hacker News: best of the month', depth: 0.6, hints: [] },
  { type: 'hnvideos', ref: 'year', title: 'Hacker News: videos of the year', depth: 0.65, hints: [] },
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
const REEL_CHANNELS = ['UCZgt6AzoyjslHTC9dz0UoTw', 'UC_ML5xP23TOWKUcc-oAE_Eg', 'UCsBjURrPoezykLs9EqgamOA', 'UCmRtPmgnQ04CMUpSUqPfhxQ', 'UCs_tLP3AiwYKwdUHpltJPuA', 'UCdngmbVKX1Tgre699-XLlUA', 'UC7yfnfvEUlXUIfm8rGLwZdA'];
for (const id of REEL_CHANNELS) {
  const c = BUILT_IN_SOURCES.find((s) => s.type === 'youtube' && s.ref === id);
  BUILT_IN_SOURCES.push({ type: 'shorts', ref: id, title: `${c.title} (Shorts)`, depth: 0.25, hints: c.hints });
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
