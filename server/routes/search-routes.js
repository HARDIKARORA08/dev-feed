import * as items from '../database/item-queries.js';
import { findSourceNames } from '../database/source-queries.js';
import { findUser, savePreferences } from '../database/user-queries.js';
import { buildProfile } from '../recommendations/match-profile.js';
import { TOPIC } from '../recommendations/topics.js';
import { withoutRepeats } from '../recommendations/without-repeats.js';
import { parseQuery, rankMatches } from '../search/match-query.js';
import { ensure, requireText } from '../request-checks.js';
import { itemFormatter } from './item-formatter.js';

const PAGE = 24, RECENT_KEPT = 8, LONGEST_QUERY = 120;
const KINDS = { article: ['article'], video: ['video', 'reel'], paper: ['paper'] };

export function searchRoutes({ db, refresher }) {
  const readQuery = (text) => parseQuery(requireText(text, LONGEST_QUERY, 'The search'));
  async function saveRecent(userId, change) {
    const prefs = JSON.parse((await findUser(db, userId)).prefs);
    prefs.recentSearches = change(prefs.recentSearches || []);
    await savePreferences(db, userId, prefs);
    return prefs.recentSearches;
  }

  return {
    // Searches what is stored. `typing` also finds words that aren't finished yet.
    'GET /api/search': async ({ user, query: params }) => {
      const query = readQuery(params.get('q')), kind = Object.hasOwn(KINDS, params.get('kind') || '') ? params.get('kind') : '';
      const start = Math.max(0, Math.trunc(Number(params.get('start'))) || 0), size = params.get('typing') ? 6 : PAGE;
      if (!query.words.length) return { items: [], total: 0, counts: { article: 0, video: 0, paper: 0 }, topic: null, next: null };
      const found = refresher.liveSearch.foundFor(query);
      const stored = await items.findItemsWithWords(db, user.id, query), known = new Set(stored.map((i) => i.id));
      const candidates = [...stored, ...await items.findItems(db, [...found].filter((id) => !known.has(id)))];
      const options = { profile: buildProfile(JSON.parse(user.prefs), []), sources: await findSourceNames(db), found, sort: params.get('sort') };
      let matches = params.get('typing') ? [] : rankMatches(candidates, query, options);
      if (!matches.length) matches = rankMatches(candidates, query, { ...options, unfinished: true });
      matches = withoutRepeats(matches);
      const counts = Object.fromEntries(Object.entries(KINDS).map(([name, kinds]) => [name, matches.filter((i) => kinds.includes(i.kind)).length]));
      const chosen = kind ? matches.filter((i) => KINDS[kind].includes(i.kind)) : matches;
      const format = await itemFormatter(db, user.id), opened = await items.findItemIdsWithEvents(db, user.id, ['open', 'read']);
      return {
        items: chosen.slice(start, start + size).map((i) => format(i, { opened: opened.has(i.id), votes: !i.proof && i.discuss.startsWith('https://news.ycombinator.com/') ? i.points : 0 })),
        total: matches.length, counts, topic: query.topic ? { id: query.topic, name: TOPIC.get(query.topic).name } : null,
        next: start + size < chosen.length ? start + size : null,
      };
    },
    // Looks on the live sites, and remembers the search. What it finds shows up in GET /api/search.
    'POST /api/search': async ({ user, body }) => {
      const query = readQuery(body.query), text = body.query.trim().replace(/\s+/g, ' ');
      ensure(query.words.length, 'Type a word to search for.');
      const recentSearches = await saveRecent(user.id, (recent) => [text, ...recent.filter((r) => r.toLowerCase() !== text.toLowerCase())].slice(0, RECENT_KEPT));
      return { failed: await refresher.liveSearch.search(query), recentSearches };
    },
    'DELETE /api/search/recent': async ({ user }) => ({ recentSearches: await saveRecent(user.id, () => []) }),
  };
}
