// The base topics that every developer should learn once, such as TCP/IP, hash tables and database indexes.
// server/collection/must-learn.json lists them, each with a few of the best articles and videos about it.
import { readFileSync } from 'node:fs';
import { cleanUrl } from '../sources/clean-url.js';
import { dailyChance, matchProfile } from './match-profile.js';

export const MUST_LEARN = JSON.parse(readFileSync(new URL('../collection/must-learn.json', import.meta.url), 'utf8'));
const byUrl = new Map(MUST_LEARN.flatMap((subject) => subject.items.map((url) => [cleanUrl(url), subject])));
const WEIGHT = { chosen: 0.4, everyone: 0.25, quality: 0.2, behaviour: 0.15, level: 0.1, chance: 0.05 };

const isFor = (subject, profile) => subject.everyone || subject.topics.some((t) => profile.know.has(t) || profile.learn.has(t));
/** The subjects someone is done with: they opened one of the items, or said they want less of it. */
const coveredBy = (urls) => new Set(urls.map((url) => byUrl.get(url)).filter(Boolean));

/** How many of the subjects that are meant for this person they have covered. */
export function countCovered(profile, doneUrls) {
  const covered = coveredBy(doneUrls), mine = MUST_LEARN.filter((s) => isFor(s, profile));
  return { covered: mine.filter((s) => covered.has(s)).length, total: mine.length };
}

/** Scores the best item for each subject that is still open. With `anyTopic`, subjects outside the person's topics count too. */
export function findMustLearn(items, profile, { now = Date.now(), seen = new Map(), doneUrls = [], anyTopic = false } = {}) {
  const covered = coveredBy(doneUrls), best = new Map();
  for (const item of items) {
    const subject = byUrl.get(item.url);
    if (!subject || covered.has(subject) || !(anyTopic || isFor(subject, profile))) continue;
    // Where you already know the topic, the basics can wait. Elsewhere they come first.
    const start = subject.topics.some((t) => profile.know.has(t)) ? 2 : 1;
    const score = (WEIGHT.chosen * Math.max(...subject.topics.map((t) => profile.stated[t] || 0))
      + WEIGHT.everyone * (subject.everyone ? 1 : 0) + WEIGHT.quality * item.quality + WEIGHT.behaviour * matchProfile(item, profile).behaviour
      + WEIGHT.chance * dailyChance(item.id, now) - WEIGHT.level * Math.abs(subject.level - start)) * 0.88 ** Math.min(seen.get(item.id) || 0, 8);
    if (score > (best.get(subject)?.score ?? -Infinity)) best.set(subject, { item, score, best: subject.topics[0], why: `Must learn: ${subject.name}` });
  }
  return [...best.values()];
}
