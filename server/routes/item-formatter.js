import { findSavedIds } from '../database/item-queries.js';
import { findSourceNames } from '../database/source-queries.js';

// For these, the site that published the item says more than the place where it was found.
const showsSite = (source) => !source || source.type.startsWith('hn') || ['collection', 'newprojects', 'search'].includes(source.type);

/** Loads what every item needs for display, then returns a function that formats one item. */
export async function itemFormatter(db, userId) {
  const names = await findSourceNames(db), saved = new Set(await findSavedIds(db, userId));
  return ({ words, sources, quality, ...item }, extra = {}) => {
    const source = names.get(sources[0]), site = new URL(item.url).hostname.replace(/^www\./, '');
    return { ...item, summary: item.summary.slice(0, 280), topics: Object.keys(item.topics), source: showsSite(source) ? (item.videoId && item.author) || site : source.title.replace(/ \(Shorts\)$/, ''), saved: saved.has(item.id), ...extra };
  };
}
