// The side panel that slides in from the right. It holds the notes and the scratchpad.
import { createAutosave } from '../autosave.js';
import { find, h, icon, iconButton, showErrors, timeAgo, toast } from '../page-helpers.js';
import { api } from '../server-api.js';
import { createScratchpad } from './scratchpad.js';

let panel;
export const toggleNotes = () => (panel.isOpen() ? panel.close() : panel.open());
export const openNoteFor = showErrors(async (item) => {
  const note = await api('POST', 'notes', { itemId: item.id, title: item.title });
  await panel.openNote(note.id);
});

export function createNotesPanel() {
  const notesView = createNotesView(), scratchpad = createScratchpad({ onNoteCreated: (note) => panel.openNote(note.id) });
  const tabs = [['notes', 'Notes', notesView.element], ['scratchpad', 'Scratchpad', scratchpad]].map(([id, name, view]) => ({
    id, view, button: h('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': `view-${id}`, onclick: () => showTab(id), onkeydown: (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const other = tabs.find((t) => t.id !== id); showTab(other.id); other.button.focus(); } } }, name),
  }));
  const showTab = (id) => tabs.forEach((t) => {
    const on = t.id === id;
    Object.assign(t.view, { id: `view-${t.id}`, hidden: !on });
    t.view.setAttribute('role', 'tabpanel'); t.view.setAttribute('aria-labelledby', `tab-${t.id}`);
    t.button.setAttribute('aria-selected', String(on)); t.button.tabIndex = on ? 0 : -1;
  });
  const element = h('aside', { class: 'notes-panel', id: 'notes-panel', 'aria-label': 'Notes', tabindex: '-1', onkeydown: (e) => { if (e.key === 'Escape') panel.close(); } },
    h('header', {}, h('div', { class: 'tabs', role: 'tablist' }, tabs.map((t) => t.button)), iconButton('close', 'Close notes', () => panel.close())), tabs.map((t) => t.view));
  const setOpen = (open) => {
    element.inert = !open;
    document.documentElement.classList.toggle('notes-open', open);
    find('#notes-button')?.setAttribute('aria-expanded', String(open));
  };
  showTab('notes');
  setOpen(false);
  panel = {
    element,
    isOpen: () => !element.inert,
    async open() { setOpen(true); element.focus({ preventScroll: true }); await notesView.load(); },
    close() { setOpen(false); find('#notes-button')?.focus({ preventScroll: true }); },
    async openNote(id) { setOpen(true); showTab('notes'); await notesView.load(id); },
  };
  return panel;
}

function createNotesView() {
  let notes = [], current = null, autosave = null;
  const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', oninput: () => showList() });
  const list = h('div', { class: 'note-list' });
  const listScreen = h('div', { class: 'note-list-screen' },
    h('div', { class: 'note-list-bar' }, search, h('button', { type: 'button', class: 'primary', onclick: showErrors(async () => { const note = await api('POST', 'notes'); notes.unshift(note); edit(note); }) }, icon('add'), 'New note')),
    list, h('button', { type: 'button', class: 'export-notes', onclick: () => exportNotes(notes) }, icon('download'), 'Export as Markdown'));
  const editor = h('div', { class: 'note-editor', hidden: true });

  function showList() {
    notes.sort((a, b) => b.pinned - a.pinned || b.updated - a.updated);
    const query = search.value.trim().toLowerCase(), found = notes.filter((n) => `${n.title} ${n.body} ${n.item?.title || ''}`.toLowerCase().includes(query));
    list.replaceChildren(...found.map((n) => h('button', { type: 'button', class: 'note-row', onclick: () => edit(n) },
      h('strong', {}, h('span', {}, n.title || n.body.split('\n')[0] || 'Untitled note'), n.pinned && icon('pin')), n.body && h('span', { class: 'note-preview' }, n.body.replace(/\s+/g, ' ').slice(0, 140)), h('small', {}, timeAgo(n.updated)))));
    if (!found.length) list.append(h('p', { class: 'hint' }, query ? 'No notes match.' : 'No notes yet. Start one here, or press Note on anything in your feed.'));
  }
  async function backToList() {
    autosave?.finish(); autosave = null; current = null;
    editor.hidden = true; listScreen.hidden = false;
    showList();
  }

  function edit(note) {
    autosave?.finish();
    current = note;
    const status = h('span', { class: 'save-status', role: 'status' });
    const title = h('textarea', { class: 'note-title', rows: '1', placeholder: 'Title', 'aria-label': 'Title', maxlength: '300', value: note.title, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } } });
    const body = h('textarea', { class: 'note-body', placeholder: 'Write here. It saves by itself.', 'aria-label': 'Note', value: note.body });
    const saving = autosave = createAutosave(async (value, options) => { const saved = await api('PUT', `notes/${note.id}`, { ...value, rev: note.rev }, options); note.rev = saved.rev; note.updated = saved.updated; }, (text, other) => {
      if (text !== 'conflict') { status.textContent = text; return; }
      status.replaceChildren('Changed in another tab.', h('button', { type: 'button', onclick: () => { note.rev = other.rev; saving.resume(); } }, 'Keep this one'), h('button', { type: 'button', onclick: () => { saving.discard(); edit(Object.assign(note, other)); } }, 'Load the other'));
    });
    const change = () => { note.title = title.value.replace(/\n/g, ' '); note.body = body.value; saving.change({ title: note.title, body: note.body }); };
    title.addEventListener('input', change); body.addEventListener('input', change);
    const pin = iconButton('pin', 'Pin', showErrors(async () => {
      await saving.saveNow();
      const saved = await api('PUT', `notes/${note.id}`, { rev: note.rev, pinned: !note.pinned });
      note.rev = saved.rev; note.pinned = saved.pinned;
      pin.setAttribute('aria-pressed', String(note.pinned));
    }), { 'aria-pressed': String(note.pinned) });
    const remove = iconButton('delete', 'Delete', showErrors(async () => {
      await saving.saveNow();
      await api('DELETE', `notes/${note.id}`);
      notes = notes.filter((n) => n !== note);
      if (current === note) backToList(); else showList();
      toast('Note deleted.', 'Undo', showErrors(async () => { notes.push(await api('POST', `notes/${note.id}/restore`)); showList(); }));
    }));
    editor.replaceChildren(h('div', { class: 'note-editor-bar' }, h('button', { type: 'button', onclick: backToList }, icon('back'), 'All notes'), status, pin, remove), title,
      note.item && h('a', { class: 'note-source', href: note.item.url, target: '_blank', rel: 'noopener' }, icon('external'), h('span', {}, note.item.title)) || '', body);
    listScreen.hidden = true; editor.hidden = false;
    (note.title ? body : title).focus({ preventScroll: true });
  }

  return {
    element: h('div', { class: 'notes-view' }, listScreen, editor),
    /** Loads the notes. Opens the one with this id, or stays on what is already open. */
    load: showErrors(async (openId) => {
      if (!openId && current) return;
      await autosave?.saveNow();
      if (!notes.length) list.replaceChildren(h('p', { class: 'hint' }, 'Loading…'));
      try { notes = (await api('GET', 'notes')).notes; } catch (e) { list.replaceChildren(h('p', { class: 'error' }, e.message)); throw e; }
      const note = notes.find((n) => n.id === openId);
      if (note) edit(note); else showList();
    }),
  };
}

function exportNotes(notes) {
  if (!notes.length) { toast('There are no notes to export.'); return; }
  const text = notes.map((n) => `# ${n.title || 'Untitled note'}\n\n${n.item ? `Source: [${n.item.title}](${n.item.url})\n\n` : ''}${n.body}\n`).join('\n---\n\n');
  const link = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: 'dev-daily-notes.md' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
