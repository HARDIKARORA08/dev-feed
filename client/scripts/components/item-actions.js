// What can be done with an item. Every page and both layouts use these.
import { api } from '../server-api.js';
import { h, icon, showErrors, toast } from '../page-helpers.js';
import { openNoteFor } from './notes-panel.js';

export const recordEvent = (item, type) => api('POST', `items/${item.id}/event`, { type }).catch(() => {});

/** A button with an icon and a label. The tile layout shows only the icon. */
export const actionButton = (iconName, label, onclick, props = {}) => h('button', { type: 'button', title: label, onclick, ...props }, icon(iconName), h('span', { class: 'label' }, label));

export function saveButton(item, { onUnsave } = {}) {
  const button = actionButton('saved', 'Save', showErrors(async () => {
    await api('PUT', `items/${item.id}/saved`, { saved: !item.saved });
    item.saved = !item.saved;
    show();
    if (!item.saved && onUnsave) onUnsave(() => button.click());
  }));
  const show = () => {
    button.lastChild.textContent = button.title = item.saved ? 'Saved' : 'Save';
    button.setAttribute('aria-pressed', String(!!item.saved));
  };
  show();
  return button;
}
export const noteButton = (item) => actionButton('notes', 'Note', () => openNoteFor(item));

/** `onRated(type)` runs after rating, and `onUndo()` after taking it back. */
export function rateButton(item, type, { onRated = () => {}, onUndo } = {}) {
  const [label, message] = type === 'more' ? ['More', 'You’ll see more like this.'] : ['Less', 'You’ll see less like this.'];
  const undo = onUndo && showErrors(async () => { await api('DELETE', `items/${item.id}/event`); onUndo(); });
  return actionButton(type, label, showErrors(async () => {
    await api('POST', `items/${item.id}/event`, { type });
    toast(message, undo && 'Undo', undo);
    onRated(type);
  }), { title: `${label} like this` });
}
