import { contentItem } from '../components/content-item.js';
import { layoutToggle } from '../components/layout-toggle.js';
import { emptyMessage, h, loadingItems, toast } from '../page-helpers.js';
import { api } from '../server-api.js';

export function showSavedPage(page) {
  let left = false;
  const list = h('div', { class: 'items' }, loadingItems());
  page.replaceChildren(h('div', { class: 'toolbar' }, h('p', { class: 'hint' }, 'Everything you saved, newest first.'), h('div', { class: 'toolbar-end' }, layoutToggle())), list);
  const onUnsave = (undo) => toast('Removed from Saved.', 'Undo', undo);
  api('GET', 'saved').then(({ items }) => { if (!left) list.replaceChildren(...(items.length ? items.map((i) => contentItem(i, { canRate: false, onUnsave })) : [emptyMessage('Nothing saved yet', 'Save an item in your feed to keep it here.')])); },
    (e) => { if (!left) list.replaceChildren(emptyMessage('Couldn’t load saved items', e.message)); });
  return () => { left = true; };
}
