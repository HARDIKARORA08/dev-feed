const autosaves = new Set();
addEventListener('pagehide', () => autosaves.forEach((s) => s.saveBeforeLeaving()));
export const saveEverything = () => Promise.all([...autosaves].map((s) => s.saveNow()));
/** Drops everything unsaved, so that one person's text can't be saved into the next person's account. */
export const forgetUnsaved = () => { autosaves.forEach((s) => s.discard()); autosaves.clear(); };

/**
 * Saves a value a moment after it stops changing, one request at a time, and when the page closes.
 * `send(value, options)` does the saving. `onStatus(text, current)` gets the status to show, or
 * 'conflict' and the server's version when someone else changed it first.
 */
export function createAutosave(send, onStatus = () => {}) {
  let timer, busy = null, waiting, hasWaiting = false, paused = false;
  const save = (options) => {
    clearTimeout(timer);
    if (busy) return busy.then(() => save(options));
    if (!hasWaiting || paused) return Promise.resolve();
    const value = waiting; hasWaiting = false;
    onStatus('Saving…');
    busy = (async () => {
      try { await send(value, options); if (!hasWaiting) onStatus('Saved'); } catch (e) {
        if (!hasWaiting) { waiting = value; hasWaiting = true; }
        if (e.status === 409) { paused = true; onStatus('conflict', e.data.current); } else { onStatus(e.offline ? 'Offline. Retrying…' : e.message); clearTimeout(timer); timer = setTimeout(save, 4000); return false; }
      }
      return true;
    })();
    return busy.then((ok) => { busy = null; return ok && hasWaiting && !paused ? save() : undefined; });
  };
  const autosave = {
    change(value) { waiting = value; hasWaiting = true; onStatus('Unsaved'); clearTimeout(timer); timer = setTimeout(save, 600); },
    saveNow: () => save(),
    saveBeforeLeaving: () => save({ keepalive: true }),
    resume() { paused = false; return save(); },
    discard() { hasWaiting = false; paused = false; clearTimeout(timer); },
    async finish() { await save(); if (!hasWaiting) autosaves.delete(autosave); },
  };
  autosaves.add(autosave);
  return autosave;
}
