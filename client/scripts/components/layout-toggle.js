// Switches every list of items between rows and tiles, and remembers the choice in the account.
import { state } from '../app-state.js';
import { createAutosave } from '../autosave.js';
import { h, icon, toast } from '../page-helpers.js';
import { api } from '../server-api.js';

const LAYOUTS = [['tiles', 'Tile view'], ['list', 'List view']];
const currentLayout = () => (state.account?.prefs.layout === 'tiles' ? 'tiles' : 'list');
export const applyLayout = () => { document.documentElement.dataset.layout = currentLayout(); };

function chooseLayout(layout) {
  if (layout === currentLayout()) return;
  // Keep the item at the top of the screen in place, because the two layouts differ in height.
  const bar = document.querySelector('.toolbar')?.getBoundingClientRect().bottom || 0;
  const items = [...document.querySelectorAll('.item:not([hidden])')], first = items.find((i) => i.getBoundingClientRect().bottom > bar + 20);
  state.account.prefs.layout = layout;
  applyLayout();
  if (first && first !== items[0]) scrollBy({ top: first.getBoundingClientRect().top - bar - 16, behavior: 'instant' });
  const autosave = createAutosave((value) => api('PUT', 'prefs/layout', { layout: value }), (status) => { if (status.startsWith('Offline')) toast('Your layout choice isn’t saved yet.'); });
  autosave.change(layout);
  autosave.finish();
}

export function layoutToggle() {
  const buttons = LAYOUTS.map(([layout, label]) => h('button', { type: 'button', 'aria-label': label, title: label, onclick: () => { chooseLayout(layout); show(); } }, icon(layout)));
  const show = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(LAYOUTS[i][0] === currentLayout())));
  show();
  return h('div', { class: 'button-group layout-toggle', role: 'group', 'aria-label': 'Layout' }, buttons);
}
