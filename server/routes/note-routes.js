import * as notes from '../database/note-queries.js';
import { canSeeItem, recordEvent } from '../database/item-queries.js';
import { ensure, requireText, RequestError } from '../request-checks.js';

const LONGEST = 200_000;

export function noteRoutes({ db }) {
  const requireNote = async (user, id) => {
    const note = await notes.findNote(db, user.id, id);
    ensure(note, 'That note no longer exists.', 404);
    return note;
  };
  return {
    'GET /api/notes': async ({ user }) => ({ notes: await notes.listNotes(db, user.id) }),
    'POST /api/notes': async ({ user, body }) => {
      const itemId = body.itemId ?? null, title = requireText(body.title ?? '', 300, 'Title'), text = requireText(body.body ?? '', LONGEST, 'Note');
      if (itemId !== null) {
        ensure(Number.isInteger(itemId) && (await canSeeItem(db, user.id, itemId)), 'That item no longer exists.', 404);
        const existing = await notes.findNoteForItem(db, user.id, itemId);
        if (existing) return existing;
        await recordEvent(db, user.id, itemId, 'note');
      }
      return notes.createNote(db, user.id, { itemId, title, body: text });
    },
    'PUT /api/notes/:id': async ({ user, body, id }) => {
      const note = await requireNote(user, id);
      const saved = await notes.updateNote(db, user.id, id, Number(body.rev) || 0, {
        title: requireText(body.title ?? note.title, 300, 'Title'), body: requireText(body.body ?? note.body, LONGEST, 'Note'),
        pinned: body.pinned === undefined ? note.pinned : !!body.pinned, updated: 'title' in body || 'body' in body ? Date.now() : note.updated,
      });
      if (!saved) throw new RequestError(409, 'This note was changed somewhere else.', { current: await requireNote(user, id) });
      return saved;
    },
    'DELETE /api/notes/:id': async ({ user, id }) => { await requireNote(user, id); await notes.deleteNote(db, user.id, id); return {}; },
    'POST /api/notes/:id/restore': async ({ user, id }) => { await requireNote(user, id); await notes.restoreNote(db, user.id, id); return requireNote(user, id); },

    'GET /api/scratch': ({ user }) => notes.readScratchpad(db, user.id),
    'PUT /api/scratch': async ({ user, body }) => {
      const rev = await notes.writeScratchpad(db, user.id, Number(body.rev) || 0, requireText(body.body, LONGEST, 'Scratchpad'));
      if (!rev) throw new RequestError(409, 'The scratchpad was changed somewhere else.', { current: await notes.readScratchpad(db, user.id) });
      return { rev };
    },
  };
}
