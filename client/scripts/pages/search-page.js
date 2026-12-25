import { state } from '../app-state.js';
import { contentItem } from '../components/content-item.js';
import { layoutToggle } from '../components/layout-toggle.js';
import { emptyMessage, h, icon, loadingItems, toast } from '../page-helpers.js';
import { api } from '../server-api.js';

const KINDS = [['', 'All'], ['article', 'Articles'], ['video', 'Videos'], ['paper', 'Papers']];
const SORTS = [['best', 'Best match'], ['newest', 'Newest']];

export function showSearchPage(page, query = '') {
  if (!query.trim()) { page.replaceChildren(emptyMessage('Search for anything in tech', 'Type a topic or a few words in the field at the top.')); return () => {}; }
  // Going back to the same search keeps its filters. A new search starts without any.
  if (state.searchFilter.query !== query) state.searchFilter = { query, kind: '', sort: 'best' };
  const filter = state.searchFilter;
  let left = false, busy = false, run = 0, next = null, total = 0, looking = true, touched = false;
  const list = h('div', { class: 'items' }), end = h('div', { class: 'list-end' }), shown = new Set(), status = h('p', { class: 'hint', role: 'status' });
  const more = h('button', { type: 'button', hidden: true, onclick: () => { more.hidden = true; load(true); scrollTo(0, 0); } });

  const ask = (start) => api('GET', `search?${new URLSearchParams({ q: query, kind: filter.kind, sort: filter.sort, start })}`);
  async function load(fromStart = false) {
    if (busy && !fromStart) return;
    const mine = ++run; busy = true;
    if (fromStart) { next = null; list.replaceChildren(loadingItems()); end.textContent = ''; }
    try {
      const result = await ask(fromStart ? 0 : next);
      if (left || mine !== run) return;
      if (fromStart) showFirst(result); else append(result);
    } catch (e) {
      if (left || mine !== run) return;
      if (fromStart) list.replaceChildren(emptyMessage('Couldn’t search', e.message, h('button', { type: 'button', onclick: () => load(true) }, 'Try again'))); else toast(e.message);
    } finally { if (mine === run) busy = false; }
  }
  function append(result) {
    for (const item of result.items.filter((i) => !shown.has(i.id))) { shown.add(item.id); list.append(contentItem(item)); }
    next = result.next;
    end.textContent = shown.size && next === null ? 'That’s everything found.' : '';
  }
  function showFirst(result) {
    shown.clear(); list.replaceChildren();
    ({ total } = result);
    kindButtons.forEach((b, i) => { const [kind, name] = KINDS[i]; b.replaceChildren(name, h('small', {}, String(kind ? result.counts[kind] : total))); });
    append(result);
    if (!shown.size) showEmpty();
  }
  function showEmpty() {
    if (looking) list.replaceChildren(loadingItems());
    else if (total) list.replaceChildren(emptyMessage(`No ${KINDS.find(([id]) => id === filter.kind)[1].toLowerCase()} on this`, 'The other kinds have results.', h('button', { type: 'button', onclick: () => chooseKind('') }, 'Show all')));
    else list.replaceChildren(emptyMessage('Nothing found', 'Check the spelling, or try fewer or more general words.'));
  }

  /** Asks the live sites, then adds what they found. Doesn't move the list when someone is already using it. */
  async function lookFurther() {
    status.textContent = 'Looking on Hacker News and arXiv…';
    let message = '';
    try {
      const { failed, recentSearches } = await api('POST', 'search', { query });
      if (state.account) state.account.prefs.recentSearches = recentSearches;
      if (failed.length) message = `Couldn’t reach ${failed.join(' or ')}, so some results may be missing.`;
    } catch (e) { message = e.message; }
    if (left) return;
    looking = false; status.textContent = message;
    const mine = run, result = await ask(0).catch(() => null);
    if (left || mine !== run) return;
    if (!result) { if (!shown.size) showEmpty(); return; }
    const added = result.total - total;
    if (!shown.size || (added > 0 && !touched && scrollY < 40)) { run++; busy = false; showFirst(result); } else if (added > 0) {
      more.replaceChildren(icon('up'), `Show ${added} more`); more.hidden = false;
    }
  }

  const kindButtons = KINDS.map(([kind, name]) => h('button', { type: 'button', onclick: () => chooseKind(kind) }, name));
  const showKind = () => kindButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(KINDS[i][0] === filter.kind)));
  const chooseKind = (kind) => { filter.kind = kind; showKind(); more.hidden = true; load(true); };
  const sortMenu = h('select', { 'aria-label': 'Order', onchange: () => { filter.sort = sortMenu.value; more.hidden = true; load(true); } }, SORTS.map(([id, name]) => h('option', { value: id }, name)));
  sortMenu.value = filter.sort;
  showKind();

  list.addEventListener('pointerdown', () => { touched = true; });
  list.addEventListener('focusin', () => { touched = true; });
  page.replaceChildren(h('div', { class: 'toolbar' }, h('div', { class: 'button-group', role: 'group', 'aria-label': 'Kind' }, kindButtons), sortMenu, h('div', { class: 'toolbar-end' }, layoutToggle())),
    h('div', { class: 'search-summary' }, h('h2', {}, `Results for “${query.trim()}”`), status, more), list, end);
  const endObserver = new IntersectionObserver((entries) => { if (entries[0].isIntersecting && next !== null) load(); }, { rootMargin: '600px' });
  endObserver.observe(end);
  load(true).then(lookFurther);
  return () => { left = true; endObserver.disconnect(); };
}
