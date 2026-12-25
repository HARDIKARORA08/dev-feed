import * as items from '../database/item-queries.js';
import { findSourceNames } from '../database/source-queries.js';
import * as users from '../database/user-queries.js';
import { findBuzz } from '../news/find-buzz.js';
import { groupStories } from '../news/group-stories.js';
import { PERIODS, rankStories } from '../news/rank-stories.js';
import { buildProfile } from '../recommendations/rank-items.js';
import { ensure } from '../request-checks.js';
import { itemFormatter } from './item-formatter.js';

const DAY = 864e5;
const STORIES_SHOWN = 60, BUZZ_STORIES_SHOWN = 12, SITES_NAMED = 3;
const isPeriod = (value) => Object.hasOwn(PERIODS, value);

export function newsRoutes({ db, refresher }) {
  // Grouping a month of news takes a moment, so it is only done again when the news changed.
  const grouped = new Map();
  function groupOnce(key, found) {
    const version = found.reduce((sum, i) => (sum * 31 + i.id * 7 + i.points) % 2 ** 40, found.length);
    if (grouped.get(key)?.version !== version) {
      if (grouped.size > 100) grouped.clear();
      grouped.set(key, { version, stories: groupStories(found) });
    }
    return grouped.get(key).stories;
  }

  return {
    'GET /api/news': async ({ user, query }) => {
      const prefs = JSON.parse(user.prefs), period = isPeriod(query.get('period')) ? query.get('period') : prefs.newsPeriod || 'week';
      const now = Date.now(), from = now - PERIODS[period].length;
      const stories = groupOnce(`${user.id}|${period}`, await items.findNews(db, user.id, from, now));
      const profile = buildProfile(prefs, await items.findHistory(db, user.id));
      const names = await findSourceNames(db), votedSources = new Set([...names.values()].filter((s) => s.type.startsWith('hn')).map((s) => s.id));
      // One day has too few headlines to tell a trend from a coincidence, so buzz looks at a week at least.
      const buzzPeriod = period === 'day' ? 'week' : period, buzzFrom = now - PERIODS[buzzPeriod].length;
      const talk = buzzPeriod === period ? stories : groupOnce(`${user.id}|${buzzPeriod}`, await items.findNews(db, user.id, buzzFrom, now));
      const buzz = findBuzz(talk, await items.findVotedTitles(db, buzzFrom - 30 * DAY, buzzFrom), {
        period: buzzPeriod,
        isVoted: (story) => story.sources.some((id) => votedSources.has(id)),
        // The buzz is there to show what happens outside someone's own topics.
        isFamiliar: (some) => some.filter((s) => Object.keys(s.topics).some((t) => profile.know.has(t) || profile.learn.has(t))).length > some.length / 2,
      });

      const format = await itemFormatter(db, user.id), opened = await items.findItemIdsWithEvents(db, user.id, ['open', 'read']);
      const toStory = (story, why) => {
        const leadSite = new URL(story.lead.url).hostname.replace(/^www\./, ''), others = story.sites.filter((s) => s !== leadSite);
        return format(story.lead, {
          why, proof: '', quote: '', summary: /^https?:\S+$/.test(story.lead.summary) ? '' : story.lead.summary.slice(0, 280), votes: story.lead.discuss ? story.lead.points : 0, opened: opened.has(story.lead.id),
          alsoOn: others.slice(0, SITES_NAMED).map((site) => ({ site, url: story.items.find((i) => new URL(i.url).hostname.replace(/^www\./, '') === site).url })),
          moreSites: Math.max(0, others.length - SITES_NAMED),
        });
      };
      return {
        period, buzzPeriod, refreshing: refresher.isRefreshing(),
        stories: rankStories(stories, profile, period, { now, limit: STORIES_SHOWN }).map(({ story, why }) => toStory(story, why)),
        buzz: buzz.map((b) => ({ name: b.name, isNew: b.isNew, times: Math.round(b.times), count: b.stories.length, stories: b.stories.slice(0, BUZZ_STORIES_SHOWN).map((s) => toStory(s, '')) })),
      };
    },
    'PUT /api/prefs/news-period': async ({ user, body }) => {
      ensure(isPeriod(body.period), 'Unknown period.');
      await users.savePreferences(db, user.id, { ...JSON.parse(user.prefs), newsPeriod: body.period });
      return {};
    },
  };
}
