// Puts articles about the same event together, so that a story shows once with everyone who covered it.
import { titleWords } from './title-words.js';

const DAY = 864e5;
const SAME_EVENT = 0.5; // How much of two titles has to match, from 0 to 1. Rare words count for more.
const MOST_APART = 3 * DAY;

const siteOf = (item) => new URL(item.url).hostname.replace(/^www\./, '');

/** Returns [{lead, items, sites, points, topics, words, published}]. */
export function groupStories(items) {
  const wordsOf = new Map(items.map((i) => [i, titleWords(i.title)])), spread = new Map();
  for (const words of wordsOf.values()) for (const w of words) spread.set(w, (spread.get(w) || 0) + 1);
  const worth = (w) => Math.log(1 + items.length / spread.get(w));
  const weigh = (words) => words.reduce((sum, w) => sum + worth(w), 0);

  // Words that are everywhere say nothing about one event, and looking them up would be slow.
  const tooCommon = Math.max(12, items.length / 25);
  const groups = [], groupsWithWord = new Map();
  // The most voted article starts the group, so later ones are compared with the clearest title.
  for (const item of [...items].sort((a, b) => b.points - a.points || a.published - b.published)) {
    const words = wordsOf.get(item), size = weigh(words), shared = new Map();
    for (const w of words) if (spread.get(w) <= tooCommon) for (const g of groupsWithWord.get(w) || []) shared.set(g, [...(shared.get(g) || []), w]);
    let best = null, bestMatch = SAME_EVENT;
    for (const [g, common] of shared) {
      if (common.length < 2 || Math.abs(g.lead.published - item.published) > MOST_APART) continue;
      // Compared with the first title only. Otherwise a chain of half matches would join separate events.
      const match = (2 * weigh(common)) / (size + g.size);
      if (match > bestMatch) { best = g; bestMatch = match; }
    }
    if (best) { best.items.push(item); continue; }
    const group = { lead: item, items: [item], size };
    groups.push(group);
    for (const w of words) groupsWithWord.set(w, [...(groupsWithWord.get(w) || []), group]);
  }
  return groups.map(({ items: all }) => {
    const topics = {};
    for (const i of all) for (const [t, v] of Object.entries(i.topics)) topics[t] = Math.max(topics[t] || 0, v);
    // A newsroom or blog explains more than a post on a social network, so it leads when there is a choice.
    const lead = all.find((i) => !/(^|\.)(twitter|x|reddit)\.com$|^news\.ycombinator\.com$/.test(new URL(i.url).hostname)) || all[0];
    return {
      lead, items: all, topics, sites: [...new Set(all.map(siteOf))], points: Math.max(...all.map((i) => i.points)),
      words: [...new Set(all.flatMap((i) => i.words))], sources: [...new Set(all.flatMap((i) => i.sources))], published: Math.max(...all.map((i) => i.published)),
    };
  });
}
