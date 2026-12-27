// Orders the news for one person: what matters to them first, but the biggest stories always get through.
import { matchProfile, wordRarity } from '../recommendations/match-profile.js';
import { takeTurns } from '../recommendations/rank-items.js';
import { TOPIC } from '../recommendations/topics.js';

const DAY = 864e5;
// `votes` is the number of points that makes a story one of the biggest of that period.
export const PERIODS = {
  day: { length: DAY, votes: 600, freshFor: 0.6 * DAY },
  week: { length: 7 * DAY, votes: 1200, freshFor: 5 * DAY },
  month: { length: 30 * DAY, votes: 2000, freshFor: 30 * DAY },
};
const BIGGEST_STORIES = 5; // How many get called that.
const WEIGHT = { relevance: 0.36, importance: 0.38, behaviour: 0.14, fresh: 0.12 };

/** How big a story is, from 0 to 1: votes, and how many separate sites covered it. */
export function importance(story, period) {
  const votes = Math.min(1, Math.log1p(story.points) / Math.log1p(PERIODS[period].votes)) ** 3;
  const coverage = 1 - 0.6 ** (story.sites.length - 1);
  return 1 - (1 - 0.85 * votes) * (1 - 0.8 * coverage) * 0.95;
}

export function rankStories(stories, profile, period, { now = Date.now(), limit = 60 } = {}) {
  const rarity = wordRarity(stories);
  const sizes = stories.map((s) => importance(s, period)).sort((a, b) => b - a), biggest = Math.max(0.5, sizes[BIGGEST_STORIES - 1] || 0);
  const scored = stories.map((story) => {
    const { relevance, behaviour, best, topWord } = matchProfile(story, profile, rarity), size = importance(story, period);
    const fresh = Math.exp(-Math.max(0, now - story.published) / PERIODS[period].freshFor);
    let score = WEIGHT.relevance * relevance + WEIGHT.importance * size + WEIGHT.behaviour * behaviour + WEIGHT.fresh * fresh;
    // Other subjects have to be big news to compete with your own.
    if (relevance < 0.2 && behaviour < 0.1) score *= 0.55 + 0.45 * size;
    // `takeTurns` compares the first source and the kind.
    return { item: { id: story.lead.id, kind: 'article', sources: [story.sites[0]] }, story, best, score, why: reason(story, profile, { relevance, best, topWord, isBiggest: size >= biggest, period }) };
  });
  return takeTurns([scored], limit).map(({ story, why, score }) => ({ story, why, score }));
}

const SPAN = { day: 'today', week: 'this week', month: 'this month' };
function reason(story, profile, { relevance, best, topWord, isBiggest, period }) {
  const name = best && TOPIC.get(best)?.name;
  if (name && relevance > 0.3 && profile.learn.has(best)) return `You want to learn ${name}`;
  if (name && relevance > 0.3 && profile.know.has(best)) return `Matches your ${name} background`;
  if (name && (profile.topics[best] || 0) > 2) return `You have been reading about ${name}`;
  if (topWord) return `You liked other items about “${topWord}”`;
  return isBiggest ? `One of the biggest stories ${SPAN[period]}` : '';
}
