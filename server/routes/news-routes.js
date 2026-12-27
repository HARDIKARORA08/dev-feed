import * as items from '../database/item-queries.js';
import * as users from '../database/user-queries.js';
import { createNewsReader } from '../news/news-reader.js';
import { PERIODS, rankStories } from '../news/rank-stories.js';
import { buildProfile } from '../recommendations/match-profile.js';
import { ensure } from '../request-checks.js';
import { itemFormatter } from './item-formatter.js';

const STORIES_SHOWN = 60, BUZZ_STORIES_SHOWN = 12, SITES_NAMED = 3;
const isPeriod = (value) => Object.hasOwn(PERIODS, value);

export function newsRoutes({ db, refresher }) {
  const reader = createNewsReader(db);

  return {
    'GET /api/news': async ({ user, query }) => {
      const prefs = JSON.parse(user.prefs), period = isPeriod(query.get('period')) ? query.get('period') : prefs.newsPeriod || 'week';
      const profile = buildProfile(prefs, await items.findHistory(db, user.id));
      // One day has too few headlines to tell a trend from a coincidence, so buzz looks at a week at least.
      const now = Date.now(), stories = await reader.findStories(user.id, period, now), buzzPeriod = period === 'day' ? 'week' : period;
      const buzz = await reader.findBuzz(user.id, buzzPeriod, {
        now,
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
