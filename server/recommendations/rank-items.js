// The recommender. It is content-based and learns from what one person does, so it works with a single user.
//
//   score = relevance to your background + what your behaviour says + proven quality + depth fit + freshness + exploration
//
// The feed takes turns between three lists: what fits you best, base topics that everyone should learn
// (must-learn.js), and what is new. Each pick also makes room for other sources and topics.
import { MIN_QUALITY } from './estimate-quality.js';
import { dailyChance, matchProfile, wordRarity } from './match-profile.js';
import { findMustLearn } from './must-learn.js';
import { TOPIC } from './topics.js';

const DAY = 864e5;
const WEIGHT = { relevance: 0.28, behaviour: 0.24, quality: 0.26, depth: 0.09, fresh: 0.08, explore: 0.05 };
// Among new items, being good and recent counts for more than past behaviour.
const WEIGHT_NEW = { relevance: 0.26, behaviour: 0.14, quality: 0.32, depth: 0.09, fresh: 0.14, explore: 0.05 };
const NEW_FOR = 30 * DAY;
const HEADLINE_BONUS = 0.2;
const SHORT_POST = /^https?:\/\/(www\.)?(twitter|x|bsky|threads)\.(com|app|net)\//; // Too little to learn from.

export function scoreItem(item, p, { now = Date.now(), rarity = {}, seen = 0, weight = WEIGHT, welcome = false } = {}) {
  const { relevance, behaviour, best, src, topWord } = matchProfile(item, p, rarity);

  // In a topic you already know, only shallow items lose. In one you are learning, a moderate depth is fine too.
  const target = best && p.learn.has(best) && !p.know.has(best) ? p.depth * 0.85 : p.depth;
  const gap = item.depth - target;
  const depth = Math.max(0, 1 - (gap < 0 ? -gap * 1.6 : gap * 0.7));

  // Deep items age slower than news, and an item that people still share after years doesn't age at all.
  const age = Math.max(0, now - item.published) / DAY;
  const fresh = item.proof ? 0.5 : Math.exp(-age / (4 + 22 * item.depth));
  const evidence = Math.abs(best ? p.topics[best] || 0 : 0) + Math.abs(src);
  const explore = dailyChance(item.id, now) / Math.sqrt(1 + evidence);

  let score = weight.relevance * relevance + weight.behaviour * behaviour + weight.quality * item.quality + weight.depth * depth + weight.fresh * fresh + weight.explore * explore;
  // Something outside your topics has to be exceptional to show up, unless it is welcome for another reason.
  if (!welcome && relevance < 0.2 && behaviour < 0.1) score *= item.quality > 0.9 ? 0.85 : 0.6;
  score *= 0.88 ** Math.min(seen, 8);

  return { score, best, relevance, why: reason(item, p, { best, topWord, src, relevance, depth }) };
}

function reason(item, p, { best, topWord, src, relevance, depth }) {
  const name = best && TOPIC.get(best)?.name;
  const deep = item.depth >= 0.75 && depth > 0.7 ? ', and it goes deep' : '';
  if (name && p.learn.has(best) && relevance > 0.3) return `You want to learn ${name}${deep}`;
  if (name && p.know.has(best) && relevance > 0.3) return `Matches your ${name} background${deep}`;
  if (name && (p.topics[best] || 0) > 2) return `You have been reading about ${name}`;
  if (topWord) return `You liked other items about “${topWord}”`;
  if (src > 3) return 'You often open this source';
  if (name && p.stated[best]) return `${name} is close to topics you follow`;
  return 'Something outside your usual topics';
}

/** Scores what came out in the last weeks. headlines: names that are suddenly in the news, from the News page. */
function findNew(items, profile, { now, rarity, seen, headlines }) {
  const inHeadlines = new Map();
  const scored = items.filter((i) => !i.proof && now - i.published < NEW_FOR && !SHORT_POST.test(i.url)).map((item) => {
    const title = plainWords(item.title), headline = headlines.find((name) => title.includes(plainWords(name)));
    const { score, best, relevance } = scoreItem(item, profile, { now, rarity, seen: seen.get(item.id) || 0, weight: WEIGHT_NEW, welcome: !!headline });
    const entry = { item, best, score, why: best && relevance >= 0.2 ? `New in ${TOPIC.get(best).name}` : 'New, and outside your usual topics' };
    if (headline && !(inHeadlines.get(headline)?.score > score)) inHeadlines.set(headline, entry);
    return entry;
  });
  // One item for each name moves up, so that you hear about it without getting a page full of it.
  for (const [headline, entry] of inHeadlines) Object.assign(entry, { score: entry.score + HEADLINE_BONUS, why: `In the headlines this month: ${headline}` });
  return scored;
}
const plainWords = (text) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}.+#-]+/gu, ' ').trim()} `;

/** Merges scored lists by picking from each in turn. A pick scores lower the more it looks like the last few picks. */
export function takeTurns(lists, limit = 300) {
  const pools = lists.map((list) => [...list].sort((a, b) => b.score - a.score)), out = [], taken = new Set();
  for (let turn = 0; out.length < limit && pools.some((p) => p.length); turn++) {
    const pool = pools[turn % pools.length], recent = out.slice(-6);
    let bi = -1, bv = -Infinity;
    // The pool is sorted, so a pick from far down can't win. A window keeps this fast.
    for (let i = 0, looked = 0; i < pool.length && looked < 60; i++) {
      const c = pool[i];
      if (taken.has(c.item.id)) { pool.splice(i--, 1); continue; }
      looked++;
      let v = c.score;
      recent.forEach((r, k) => {
        const near = (k + 1) / recent.length;
        if (r.item.sources[0] === c.item.sources[0]) v -= 0.09 * near;
        if (r.best && r.best === c.best) v -= 0.05 * near;
        if (r.item.kind === c.item.kind) v -= 0.02 * near;
      });
      if (v > bv) { bv = v; bi = i; }
    }
    if (bi < 0) continue;
    const [pick] = pool.splice(bi, 1);
    taken.add(pick.item.id);
    out.push(pick);
  }
  return out;
}

/** only: 'must-learn' or 'new' ranks one of the lists by itself. doneUrls, anyTopic: see findMustLearn. */
export function rankItems(items, profile, { now = Date.now(), seen = new Map(), minQuality = MIN_QUALITY, only = '', headlines = [], doneUrls, anyTopic } = {}) {
  items = items.filter((i) => i.quality >= minQuality);
  const rarity = wordRarity(items);
  const mustLearn = only === 'new' ? [] : findMustLearn(items, profile, { now, seen, doneUrls, anyTopic });
  if (only === 'must-learn') return takeTurns([mustLearn]);
  const fresh = findNew(items, profile, { now, rarity, seen, headlines });
  if (only === 'new') return takeTurns([fresh]);
  const chosen = new Set(mustLearn.map((c) => c.item));
  const forYou = items.filter((i) => !chosen.has(i)).map((item) => ({ item, ...scoreItem(item, profile, { now, rarity, seen: seen.get(item.id) || 0 }) }));
  return takeTurns([forYou, mustLearn, fresh]);
}
