// The recommender. It is content-based and learns from what one person does, so it works with a single user.
//
//   score = relevance to your background + what your behaviour says + proven quality + depth fit + freshness + exploration
//
// The ranked list is then re-ordered so that one source or topic can't fill the screen, and so that
// timeless items and new ones take turns.
import { MIN_QUALITY } from './estimate-quality.js';
import { TOPIC } from './topics.js';

const DAY = 864e5;
export const EVENT_WEIGHTS = { open: 1, read: 2, save: 3, note: 3, more: 5, bounce: -0.5, unsave: -2, hide: -2, less: -5 };
const HALF_LIFE = 45 * DAY;
const WEIGHT = { relevance: 0.28, behaviour: 0.24, quality: 0.26, depth: 0.09, fresh: 0.08, explore: 0.05 };

const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };

/** prefs: {know: [topic], learn: [topic], depth: 0..1}. events: rows of {type, at, topics, words, sources}. */
export function buildProfile(prefs, events, now = Date.now()) {
  const stated = {};
  for (const id of prefs.know || []) {
    stated[id] = 0.85;
    for (const r of TOPIC.get(id)?.related || []) stated[r] = Math.max(stated[r] || 0, 0.3);
  }
  for (const id of prefs.learn || []) {
    stated[id] = 1;
    for (const r of TOPIC.get(id)?.related || []) stated[r] = Math.max(stated[r] || 0, 0.3);
  }
  const topics = {}, words = {}, sources = {};
  for (const e of events) {
    const w = (EVENT_WEIGHTS[e.type] || 0) * 0.5 ** ((now - e.at) / HALF_LIFE);
    if (!w) continue;
    for (const [t, tw] of Object.entries(e.topics)) add(topics, t, w * tw);
    for (const t of e.words) add(words, t, w / Math.sqrt(e.words.length));
    for (const s of e.sources) add(sources, s, w);
  }
  return { stated, know: new Set(prefs.know || []), learn: new Set(prefs.learn || []), depth: prefs.depth ?? 0.75, topics, words, sources };
}

const noise = (a, b) => { let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35); x ^= x >>> 13; x = Math.imul(x, 0x5bd1e995); return ((x ^ (x >>> 15)) >>> 0) / 2 ** 32; };

/** How well an item fits one person: their stated topics (relevance) and what they did before (behaviour). */
export function matchProfile(item, p, rarity = {}) {
  const entries = Object.entries(item.topics);
  let relevance = 0, learned = 0, best = null, bestV = 0, mass = 0;
  for (const [t, w] of entries) {
    const s = (p.stated[t] || 0) * w;
    relevance = Math.max(relevance, s) + 0.15 * Math.min(relevance, s);
    const l = (p.topics[t] || 0) * w;
    learned += l; mass += w;
    const v = s + 0.5 * Math.tanh(l / 6);
    if (v > bestV) { bestV = v; best = t; }
  }
  relevance = Math.min(1, relevance);
  let wordScore = 0, topWord = null, topV = 0;
  for (const t of item.words) {
    const v = (p.words[t] || 0) * (rarity[t] ?? 1);
    wordScore += v;
    if (v > topV) { topV = v; topWord = t; }
  }
  const src = item.sources.length ? Math.max(...item.sources.map((s) => p.sources[s] || 0)) : 0;
  const behaviour = 0.5 * Math.tanh(learned / (6 * Math.max(1, mass))) + 0.25 * Math.tanh(wordScore / 8) + 0.25 * Math.tanh(src / 10);
  return { relevance, behaviour, best, src, topWord: topV > 0.8 ? topWord : null };
}

export function scoreItem(item, p, { now = Date.now(), rarity = {}, seen = 0 } = {}) {
  const { relevance, behaviour, best, src, topWord } = matchProfile(item, p, rarity);

  // In a topic you already know, only shallow items lose. In one you are learning, a moderate depth is fine too.
  const target = best && p.learn.has(best) && !p.know.has(best) ? p.depth * 0.85 : p.depth;
  const gap = item.depth - target;
  const depth = Math.max(0, 1 - (gap < 0 ? -gap * 1.6 : gap * 0.7));

  // Deep items age slower than news, and an item that people still share after years doesn't age at all.
  const age = Math.max(0, now - item.published) / DAY;
  const fresh = item.proof ? 0.5 : Math.exp(-age / (4 + 22 * item.depth));
  const evidence = Math.abs(best ? p.topics[best] || 0 : 0) + Math.abs(src);
  const explore = noise(item.id, Math.floor(now / DAY)) / Math.sqrt(1 + evidence);

  let score = WEIGHT.relevance * relevance + WEIGHT.behaviour * behaviour + WEIGHT.quality * item.quality + WEIGHT.depth * depth + WEIGHT.fresh * fresh + WEIGHT.explore * explore;
  // Something outside your topics has to be exceptional to show up.
  if (relevance < 0.2 && behaviour < 0.1) score *= item.quality > 0.9 ? 0.85 : 0.6;
  score *= 0.88 ** Math.min(seen, 8);

  return { score, best, why: reason(item, p, { best, topWord, src, relevance, depth }) };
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

// Every third place goes to something new, so that favourites from past years don't crowd out what is happening now.
const NEW_EVERY = 3;

/** Greedy re-ranking. Each pick lowers the score of what looks like the last few picks. */
export function diversify(scored, limit = 300) {
  scored.sort((a, b) => b.score - a.score);
  const timeless = scored.filter((c) => c.item.proof).slice(0, limit * 2), recentOnes = scored.filter((c) => !c.item.proof).slice(0, limit * 2);
  const pool = [...timeless, ...recentOnes].sort((a, b) => b.score - a.score), out = [];
  while (pool.length && out.length < limit) {
    const recent = out.slice(-6), wantsNew = out.length % NEW_EVERY === NEW_EVERY - 1 && pool.some((c) => !c.item.proof);
    let bi = 0, bv = -Infinity;
    // The pool is sorted, so a pick from far down can't win. A window keeps this fast.
    for (let i = 0, looked = 0; i < pool.length && looked < 60; i++) {
      const c = pool[i];
      if (wantsNew && c.item.proof) continue;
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
    out.push(pool.splice(bi, 1)[0]);
  }
  return out;
}

export function wordRarity(items) {
  const df = {};
  for (const i of items) for (const t of i.words) add(df, t, 1);
  const n = items.length || 1, max = Math.log(1 + n);
  for (const t in df) df[t] = Math.log(1 + n / df[t]) / max;
  return df;
}

export function rankItems(items, profile, { now = Date.now(), seen = new Map(), minQuality = MIN_QUALITY } = {}) {
  items = items.filter((i) => i.quality >= minQuality);
  const rarity = wordRarity(items);
  return diversify(items.map((item) => ({ item, ...scoreItem(item, profile, { now, rarity, seen: seen.get(item.id) || 0 }) })));
}
