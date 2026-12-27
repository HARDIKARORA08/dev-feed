// Compares what someone typed with the items, and puts the best matches first.
import { TOPICS } from '../recommendations/topics.js';
import { matchProfile } from '../recommendations/match-profile.js';

const DAY = 864e5, MOST_WORDS = 8;
const LONGEST_ENDING = 3; // "postgres" finds "postgresql", but "java" doesn't find "javascript".
const TOPIC_COUNTS = 0.5; // An item has to be about the topic, not only mention it.
const IN = { title: 1, source: 0.6, topic: 0.6, summary: 0.35, elsewhere: 0.3 };
const FILLER = new Set('a an and the of in on for to with about how is are what'.split(' '));
// Sources whose name says what their items are about.
const NAMED_SOURCES = new Set(['rss', 'youtube', 'shorts', 'news', 'generalnews']);

const wordsOf = (text) => text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#]*/gu) || [];
const withoutPlural = (word) => (word.length > 5 && word.endsWith('ies') ? word.slice(0, -3) : word.length > 5 && /(x|ch|sh|ss)es$/.test(word) ? word.slice(0, -2) : word.length > 3 && /[^su]s$/.test(word) ? word.slice(0, -1) : word);

// The ways to name a topic: "Kafka and data pipelines" is also "Kafka", and "data pipelines".
const topicNames = new Map();
for (const { id, name } of TOPICS) for (const alias of [id, name, ...name.split(' and ')]) topicNames.set(wordsOf(alias).map(withoutPlural).join(' '), id);

/** Returns {words: [{typed, text, topic}], topic, phrase}. `text` is the word without its plural ending. `topic` is the id of the topic that the words name, if any. */
export function parseQuery(query) {
  const all = wordsOf(query), useful = all.filter((w) => !FILLER.has(w));
  const words = [...new Map((useful.length ? useful : all).map((typed) => [withoutPlural(typed), typed]))].slice(0, MOST_WORDS);
  return { words: words.map(([text, typed]) => ({ typed, text, topic: topicNames.get(text) })), topic: topicNames.get(all.map(withoutPlural).join(' ')), phrase: all.join(' ') };
}

// "Go" and "C" are also ordinary words and letters, so the item has to be about the language.
const isAmbiguous = ({ text, topic }) => !!topic && text.length < 3;

function matchWord(word, candidates, isUnfinished) {
  let best = 0;
  for (const c of candidates) {
    if (c === word || withoutPlural(c) === word) return 1;
    if (word.length < 3 && !isUnfinished) continue;
    if (c.startsWith(word)) best = Math.max(best, c.length - word.length <= LONGEST_ENDING ? 0.8 : isUnfinished ? 0.5 : 0);
  }
  return best;
}

/** How well an item fits the query, or 0 when a word is missing. With `unfinished`, the last word may be half typed. */
export function matchText(item, query, { sourceName = '', unfinished = false } = {}) {
  const title = wordsOf(item.title), summary = wordsOf(item.summary), source = wordsOf(`${sourceName} ${item.author}`);
  const aboutTopic = (id) => (item.topics[id] >= TOPIC_COUNTS ? IN.topic * item.topics[id] : 0);
  let sum = 0;
  for (const [i, word] of query.words.entries()) {
    const { text, topic } = word;
    if (isAmbiguous(word) && !item.topics[topic]) return 0;
    const half = unfinished && i === query.words.length - 1;
    const best = Math.max(IN.title * matchWord(text, title, half), IN.source * matchWord(text, source, half), aboutTopic(topic), IN.summary * matchWord(text, summary, half));
    if (!best) { sum = 0; break; }
    sum += best;
  }
  const phrase = query.words.length > 1 && sum && title.join(' ').includes(query.phrase) ? 0.15 : 0;
  return Math.max(query.words.length ? sum / query.words.length + phrase : 0, aboutTopic(query.topic));
}

/** `found` holds the ids that a live search returned. It looks at more text than is stored here, so its papers always count. */
export function rankMatches(items, query, { profile, sources, found = new Set(), sort = 'best', unfinished = false, now = Date.now() }) {
  const matches = [], trustsLiveSearch = !query.words.some(isAmbiguous);
  for (const item of items) {
    const sourceName = item.sources.map((id) => sources.get(id)).filter((s) => s && NAMED_SOURCES.has(s.type)).map((s) => s.title).join(' ');
    const text = matchText(item, query, { sourceName, unfinished }) || (trustsLiveSearch && item.kind === 'paper' && found.has(item.id) ? IN.elsewhere : 0);
    if (!text) continue;
    const fresh = Math.exp(-Math.max(0, now - item.published) / (365 * DAY));
    matches.push({ item, score: text + 0.35 * item.quality + 0.1 * matchProfile(item, profile).relevance + 0.08 * fresh });
  }
  matches.sort(sort === 'newest' ? (a, b) => b.item.published - a.item.published : (a, b) => b.score - a.score || b.item.published - a.item.published);
  return matches.map((m) => m.item);
}
