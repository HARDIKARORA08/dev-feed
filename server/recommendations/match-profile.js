// What is known about one person: the topics they chose, and what they did before.
import { TOPIC } from './topics.js';

const DAY = 864e5;
export const EVENT_WEIGHTS = { open: 1, read: 2, save: 3, note: 3, more: 5, bounce: -0.5, unsave: -2, hide: -2, less: -5 };
const HALF_LIFE = 45 * DAY;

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

/** A number from 0 to 1 that changes every day, to shuffle items a little. */
export const dailyChance = (id, now) => noise(id, Math.floor(now / DAY));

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

/** Rare words say more about what someone likes than common ones. */
export function wordRarity(items) {
  const df = {};
  for (const i of items) for (const t of i.words) add(df, t, 1);
  const n = items.length || 1, max = Math.log(1 + n);
  for (const t in df) df[t] = Math.log(1 + n / df[t]) / max;
  return df;
}
