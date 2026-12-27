import * as items from '../database/item-queries.js';
import { createNewsReader } from '../news/news-reader.js';
import { buildProfile } from '../recommendations/match-profile.js';
import { rankItems } from '../recommendations/rank-items.js';
import { countCovered } from '../recommendations/must-learn.js';
import { buildDeepDive } from '../recommendations/deep-dive.js';
import { withoutRepeats } from '../recommendations/without-repeats.js';
import { TOPIC } from '../recommendations/topics.js';
import { ensure } from '../request-checks.js';
import { itemFormatter } from './item-formatter.js';

const PAGE = 24;
const KINDS = ['article', 'video', 'reel', 'paper'];
const LISTS = ['must-learn', 'new'];
const DONE = ['open', 'read', 'hide', 'less'];
const RATINGS = ['open', 'read', 'bounce', 'more', 'less', 'hide'];

export function feedRoutes({ db, refresher }) {
  const newsReader = createNewsReader(db);
  // One saved ranking per person, kind, list and topic, so that paging stays stable.
  const rankings = new Map();

  const profileOf = async (user) => buildProfile(JSON.parse(user.prefs), await items.findHistory(db, user.id));
  async function rankFeed(user, { kind, only, topic }) {
    let found = await items.findFeedItems(db, user.id, kind);
    if (topic) found = found.filter((i) => i.topics[topic]);
    return rankItems(withoutRepeats(found), await profileOf(user), {
      only, anyTopic: !!topic,
      // New research papers have no track record yet, so their own filter shows them all.
      minQuality: kind === 'paper' || kind === 'reel' ? 0 : undefined,
      seen: await items.countSeen(db, user.id),
      doneUrls: await items.findUrlsWithEvents(db, user.id, DONE),
      headlines: only === 'must-learn' ? [] : (await newsReader.findBuzz(user.id, 'month')).map((b) => b.name),
    }).map(({ item, why }) => ({ id: item.id, why }));
  }
  const requireItem = async (user, id) => ensure(await items.canSeeItem(db, user.id, id), 'That item no longer exists.', 404);

  return {
    'GET /api/feed': async ({ user, query }) => {
      const kind = KINDS.includes(query.get('kind')) ? query.get('kind') : '';
      const only = LISTS.includes(query.get('only')) ? query.get('only') : '';
      const topic = TOPIC.has(query.get('topic')) ? query.get('topic') : '';
      const key = `${user.id}|${kind}|${only}|${topic}`, [stamp, offset] = (query.get('cursor') || '').split(':').map(Number);
      let ranking = rankings.get(key), start = offset || 0;
      if (!ranking || !stamp || ranking.stamp !== stamp) {
        if (rankings.size > 500) rankings.clear();
        ranking = { stamp: Date.now(), list: await rankFeed(user, { kind, only, topic }) };
        rankings.set(key, ranking);
        start = 0; // The page drops anything it already shows.
      }
      const page = ranking.list.slice(start, start + PAGE), why = new Map(page.map((p) => [p.id, p.why])), format = await itemFormatter(db, user.id);
      return {
        items: (await items.findItems(db, page.map((p) => p.id))).map((i) => format(i, { why: why.get(i.id) })),
        cursor: start + PAGE < ranking.list.length ? `${ranking.stamp}:${start + PAGE}` : null,
        progress: only === 'must-learn' && !topic ? countCovered(await profileOf(user), await items.findUrlsWithEvents(db, user.id, DONE)) : undefined,
        refreshing: refresher.isRefreshing(),
      };
    },
    'GET /api/deep': async ({ user, query }) => {
      const topic = query.get('topic');
      ensure(TOPIC.has(topic), 'Unknown topic.');
      const error = await refresher.loadClassics(topic);
      const hidden = await items.findItemIdsWithEvents(db, user.id, ['hide', 'less']), opened = await items.findItemIdsWithEvents(db, user.id, ['open', 'read']);
      const candidates = (await items.findAllVisibleItems(db, user.id)).filter((i) => !hidden.has(i.id));
      const format = await itemFormatter(db, user.id);
      return { topic, error, stages: buildDeepDive(candidates, topic).map((s) => ({ name: s.name, items: s.items.map((i) => format(i, { opened: opened.has(i.id) })) })) };
    },
    'GET /api/saved': async ({ user }) => {
      const ids = (await items.findSavedIds(db, user.id)).slice(0, 500), format = await itemFormatter(db, user.id);
      return { items: (await items.findItems(db, ids)).map((i) => format(i)) };
    },
    'POST /api/refresh': () => refresher.refresh(true),

    'POST /api/seen': async ({ user, body }) => {
      ensure(Array.isArray(body.ids) && body.ids.length <= 200 && body.ids.every(Number.isInteger), 'Bad list.');
      await db.transaction(async (t) => { for (const id of body.ids) if (await items.canSeeItem(t, user.id, id)) await items.markSeen(t, user.id, id); });
      return {};
    },
    'POST /api/items/:id/event': async ({ user, body, id }) => {
      ensure(RATINGS.includes(body.type), 'Unknown event.');
      await requireItem(user, id);
      if (Date.now() - (await items.lastEventTime(db, user.id, id, body.type)) > 864e5) await items.recordEvent(db, user.id, id, body.type);
      return {};
    },
    // Undoes "more like this" and "less like this".
    'DELETE /api/items/:id/event': async ({ user, id }) => { await items.deleteItemEvents(db, user.id, id, ['less', 'hide', 'more']); return {}; },
    'PUT /api/items/:id/saved': async ({ user, body, id }) => {
      await requireItem(user, id);
      await items.deleteItemEvents(db, user.id, id, ['save', 'unsave']);
      if (body.saved) { await items.saveItem(db, user.id, id); await items.recordEvent(db, user.id, id, 'save'); } else await items.unsaveItem(db, user.id, id);
      return {};
    },

    'GET /api/profile': async ({ user }) => {
      const profile = await profileOf(user);
      const topics = Object.entries(profile.topics).map(([id, v]) => ({ id, name: TOPIC.get(id)?.name, v: Math.tanh(v / 12) })).filter((t) => t.name && Math.abs(t.v) > 0.03).sort((a, b) => b.v - a.v);
      const words = Object.entries(profile.words).filter(([, v]) => v > 0.8).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([w]) => w);
      return { topics, words, events: await items.countEvents(db, user.id) };
    },
    'DELETE /api/profile': async ({ user }) => { await items.deleteHistory(db, user.id); return {}; },
  };
}
