// Works out what an item is about and how deep it goes, from the words in its title, summary and tags.
import { TOPICS } from './topics.js';

const edge = (w) => `(?<![\\p{L}\\p{N}_+#])(?:${w})(?![\\p{L}\\p{N}_+#])`;
const plain = (w) => w.replace(/\./g, (m, i) => (w[i - 1] === '\\' || w[i + 1] === '\\' ? m : '\\.'));
const matchers = TOPICS.map((t) => ({
  id: t.id,
  strong: new RegExp(edge(t.strong.map(plain).join('|')), 'giu'),
  weak: t.weak.length ? new RegExp(edge(t.weak.map(plain).join('|')), 'giu') : null,
}));
const distinct = (text, re) => new Set((text.match(re) || []).map((s) => s.toLowerCase())).size;

/** Returns {topicId: weight}, with weights from 0 to 1. Title matches count far more than body matches. */
export function detectTopics(title, summary = '', tags = [], hints = []) {
  const tagText = tags.join(' , ');
  const out = {};
  for (const m of matchers) {
    let s = 0.7 * Math.min(2, distinct(title, m.strong)) + 0.5 * Math.min(1, distinct(tagText, m.strong)) + 0.3 * Math.min(2, distinct(summary, m.strong));
    if (m.weak) s += 0.15 * Math.min(2, distinct(title, m.weak)) + 0.05 * Math.min(2, distinct(summary, m.weak));
    // A hint means "this source is about X". Alone it is weaker than a title match.
    if (hints.includes(m.id)) s += 0.35;
    if (s >= 0.3) out[m.id] = Math.round(Math.min(1, s) * 100) / 100;
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 5));
}

const DEEP = /(?<![\p{L}])(internals?|deep[- ]dive|under the hood|how we (?:built|scaled|migrated|reduced|made|run|use)|from scratch|post-?mortem|root cause|implement(?:ing|ation)|architecture|benchmark(?:s|ing)?|formal(?:ly)?|verification|lessons (?:learned|from)|in[- ]depth|explained|anatomy|design of|building an?|trade-?offs?|debugging|reverse engineering|lecture|paper|proof|optimi[sz](?:ing|ation)|theory)(?![\p{L}])/giu;
const SHALLOW = /(?<![\p{L}])(top \d+|\d+ (?:best|tips|tools|ways|reasons|things|tricks|projects|websites)|beginners?|getting started|cheat ?sheet|in \d+ (?:minutes|seconds|min)|you should know|you need to know|must[- ]know|announc(?:ing|ement)|now available|sponsored|giveaway|hello world|roadmap|quick tip|disruption|degraded|roundup|weekly|changelog|podcast|office hours|release party)(?![\p{L}])/giu;

/** Estimates how deep an item goes, from 0 (a quick tip) to 1 (a paper or an internals write-up). */
export function estimateDepth({ kind, title, summary = '', minutes = 0, sourceDepth = 0.5 }) {
  let d = sourceDepth;
  d += 0.16 * Math.min(2, distinct(title, DEEP)) + 0.04 * Math.min(2, distinct(summary, DEEP));
  d -= 0.2 * Math.min(2, distinct(title, SHALLOW));
  if (minutes) d += minutes >= 15 ? 0.15 : minutes >= 8 ? 0.08 : minutes <= 3 ? -0.12 : 0;
  if (kind === 'reel') d = Math.min(d, 0.35);
  if (kind === 'paper') d = Math.max(d, 0.85);
  return Math.round(Math.max(0.05, Math.min(1, d)) * 100) / 100;
}

const STOP = new Set('a an and are as at be been but by can could did do does for from get had has have how i if in into is it its just like made make may more most my new no not now of on one or our out over own say should so some than that the their them then there these they this those to too up us use used using very via was we were what when where which who why will with would you your show ask hn video part guide tutorial introduction learn best first real way ways work works need want know every about without after before still being also here'.split(' '));
/** The distinctive words in a text, for the learned part of the profile. */
export function distinctiveWords(text) {
  const words = (text.toLowerCase().match(/[\p{L}][\p{L}\p{N}+#.-]{2,}/gu) || []).map((w) => w.replace(/[.-]+$/, '')).filter((w) => w.length > 2 && !STOP.has(w));
  return [...new Set(words)].slice(0, 24);
}
