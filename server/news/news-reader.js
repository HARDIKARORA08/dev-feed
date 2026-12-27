// Loads the news from the database, grouped into stories, and finds what is suddenly talked about.
import * as items from '../database/item-queries.js';
import { findSourceNames } from '../database/source-queries.js';
import { findBuzz } from './find-buzz.js';
import { groupStories } from './group-stories.js';
import { PERIODS } from './rank-stories.js';

const BEFORE = 30 * 864e5; // Buzz is compared with the month before.

export function createNewsReader(db) {
  // Grouping a month of news takes a moment, so it is only done again when the news changed.
  const grouped = new Map();
  async function findStories(userId, period, now = Date.now()) {
    const found = await items.findNews(db, userId, now - PERIODS[period].length, now), key = `${userId}|${period}`;
    const version = found.reduce((sum, i) => (sum * 31 + i.id * 7 + i.points) % 2 ** 40, found.length);
    if (grouped.get(key)?.version !== version) {
      if (grouped.size > 100) grouped.clear();
      grouped.set(key, { version, stories: groupStories(found) });
    }
    return grouped.get(key).stories;
  }
  return {
    findStories,
    async findBuzz(userId, period, { now = Date.now(), isFamiliar } = {}) {
      const from = now - PERIODS[period].length;
      const votedSources = new Set([...(await findSourceNames(db)).values()].filter((s) => s.type.startsWith('hn')).map((s) => s.id));
      return findBuzz(await findStories(userId, period, now), await items.findVotedTitles(db, from - BEFORE, from), {
        period, isFamiliar, isVoted: (story) => story.sources.some((id) => votedSources.has(id)),
      });
    },
  };
}
