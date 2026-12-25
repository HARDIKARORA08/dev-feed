import { createAutosave } from '../autosave.js';
import { h, icon, showErrors, toast } from '../page-helpers.js';
import { api } from '../server-api.js';

export function createScratchpad({ onNoteCreated }) {
  let rev = 0;
  const status = h('span', { class: 'save-status', role: 'status' });
  const text = h('textarea', { placeholder: 'Jot anything down. It stays here on every page.', 'aria-label': 'Scratchpad', disabled: true, oninput: () => autosave.change(text.value) });
  const autosave = createAutosave(async (body, options) => { rev = (await api('PUT', 'scratch', { body, rev }, options)).rev; }, (message, other) => {
    if (message !== 'conflict') { status.textContent = message; return; }
    status.replaceChildren('Changed in another tab.', h('button', { type: 'button', onclick: () => { rev = other.rev; autosave.resume(); } }, 'Keep this one'), h('button', { type: 'button', onclick: () => { autosave.discard(); rev = other.rev; text.value = other.body; status.textContent = ''; } }, 'Load the other'));
  });
  const load = async () => {
    try { const saved = await api('GET', 'scratch'); rev = saved.rev; text.value = saved.body; text.disabled = false; status.textContent = ''; } catch (e) { status.replaceChildren(e.message, h('button', { type: 'button', onclick: load }, 'Try again')); }
  };
  load();
  const turnIntoNote = showErrors(async () => {
    const content = text.value.trim();
    if (!content) { toast('The scratchpad is empty.'); return; }
    const [firstLine, ...rest] = content.split('\n'), isTitle = firstLine.length <= 80;
    const note = await api('POST', 'notes', { title: isTitle ? firstLine : '', body: isTitle ? rest.join('\n').trim() : content });
    text.value = '';
    autosave.change('');
    onNoteCreated(note);
  });
  return h('div', { class: 'scratchpad' }, text, h('footer', {}, h('button', { type: 'button', onclick: turnIntoNote }, icon('notes'), 'Turn into a note'), status));
}
