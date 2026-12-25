import { find, h, icon, timeAgo } from '../page-helpers.js';
import { recordEvent, saveButton } from './item-actions.js';
import { openNoteFor } from './notes-panel.js';
import { createPlayer } from './video-player.js';

export function openVideo(item) {
  const dialog = find('#video-dialog'), started = Date.now(), close = () => dialog.close();
  dialog.replaceChildren(
    h('div', { class: `video-frame ${item.kind}` }, createPlayer(item)),
    h('div', { class: 'video-info' }, h('h2', {}, item.title), h('p', { class: 'hint' }, `${item.source}, ${timeAgo(item.published)}`),
      h('div', { class: 'item-actions' }, saveButton(item),
        h('button', { type: 'button', onclick: () => { close(); openNoteFor(item); } }, icon('notes'), 'Take notes'),
        h('a', { class: 'button', href: item.url, target: '_blank', rel: 'noopener' }, icon('external'), 'Open on YouTube'),
        // Focus starts here, not in the player, so that Escape closes the dialog.
        h('button', { type: 'button', autofocus: true, onclick: close }, icon('close'), 'Close'))));
  // Removing the player is what stops the sound.
  dialog.onclose = () => { dialog.replaceChildren(); if (Date.now() - started > 6e4) recordEvent(item, 'read'); };
  dialog.onclick = (e) => { if (e.target === dialog) close(); };
  dialog.showModal();
}
