import * as sources from '../database/source-queries.js';
import { ensure, requireText, RequestError } from '../request-checks.js';

export function sourceRoutes({ db, refresher }) {
  return {
    'GET /api/sources': async ({ user }) => ({
      sources: (await sources.listSources(db, user.id)).map(({ owner, muted_by: mutedBy, ...s }) => ({ ...s, mine: owner !== null, muted: mutedBy !== null })),
    }),
    'POST /api/sources': async ({ user, body }) => {
      const address = requireText(body.url, 500, 'Address').trim();
      try { const s = await refresher.addPersonalSource(user.id, address); return { id: s.id, title: s.title }; } catch (e) { throw new RequestError(400, e.message); }
    },
    'PUT /api/sources/:id': async ({ user, body, id }) => {
      ensure(await sources.canSeeSource(db, user.id, id), 'That source no longer exists.', 404);
      await (body.muted ? sources.muteSource : sources.unmuteSource)(db, user.id, id);
      return {};
    },
    'DELETE /api/sources/:id': async ({ user, id }) => { await sources.deletePersonalSource(db, user.id, id); return {}; },
  };
}
