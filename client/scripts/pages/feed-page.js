import { myTopics, state, topicName } from '../app-state.js';
import { contentItem } from '../components/content-item.js';
import { layoutToggle } from '../components/layout-toggle.js';
import { emptyMessage, h, iconButton, loadingItems, showErrors, toast } from '../page-helpers.js';
import { api } from '../server-api.js';

const FILTERS = [{ name: 'All' }, { name: 'Must learn', only: 'must-learn' }, { name: 'New', only: 'new' }, { name: 'Articles', kind: 'article' }, { name: 'Videos', kind: 'video' }, { name: 'Papers', kind: 'paper' }];

export function showFeedPage(page) {
  const filter = state.feedFilter;
  const list = h('div', { class: 'items' }), end = h('div', { class: 'list-end' }), progress = h('p', { class: 'hint feed-progress' }), shown = new Set();
  let cursor = null, busy = false, left = false, run = 0, retry;

  // Tells the server which items were on screen, so that ones you keep passing sink.
  const seen = new Set(), unreported = new Set();
  const reportSeen = () => { if (unreported.size) { api('POST', 'seen', { ids: [...unreported].slice(0, 200) }).catch(() => {}); unreported.clear(); } };
  const reportTimer = setInterval(reportSeen, 5000);
  const seenObserver = new IntersectionObserver((entries) => entries.forEach((e) => {
    const id = Number(e.target.dataset.id);
    if (e.isIntersecting && !seen.has(id)) { seen.add(id); unreported.add(id); seenObserver.unobserve(e.target); }
  }), { threshold: 0.6 });

  async function load(fromStart = false) {
    if (busy && !fromStart) return;
    const mine = ++run; busy = true;
    if (fromStart) { clearTimeout(retry); cursor = null; shown.clear(); list.replaceChildren(loadingItems()); end.textContent = ''; }
    try {
      const result = await api('GET', `feed?${new URLSearchParams({ kind: filter.kind, only: filter.only, topic: filter.topic, cursor: cursor || '' })}`);
      if (left || mine !== run) return;
      if (fromStart) list.replaceChildren();
      for (const item of result.items.filter((i) => !shown.has(i.id))) { shown.add(item.id); const el = contentItem(item); list.append(el); seenObserver.observe(el); }
      cursor = result.cursor;
      progress.textContent = result.progress ? `The basics that every developer should know. You have covered ${result.progress.covered} of ${result.progress.total}.` : '';
      if (!shown.size) showEmpty(result.refreshing); else end.textContent = cursor ? '' : 'That’s everything for now.';
    } catch (e) {
      if (left || mine !== run) return;
      if (fromStart) list.replaceChildren(emptyMessage('Couldn’t load your feed', e.message, h('button', { type: 'button', onclick: () => load(true) }, 'Try again'))); else toast(e.message);
      return;
    } finally { if (mine === run) busy = false; }
    if (!left && cursor && end.getBoundingClientRect().top < innerHeight + 600) load();
  }
  function showEmpty(refreshing) {
    if (refreshing) {
      list.replaceChildren(emptyMessage('Collecting your first items', 'Your sources are being read now. This page fills in by itself.'));
      retry = setTimeout(() => load(true), 2500);
    } else if (filter.kind || filter.only || filter.topic) list.replaceChildren(emptyMessage('Nothing here yet', 'No items match these filters right now.'));
    else list.replaceChildren(emptyMessage('Nothing here yet', 'No source has returned anything. Check which ones work.', h('a', { class: 'button', href: '#settings' }, 'See sources')));
  }

  const filterButtons = FILTERS.map(({ name, kind = '', only = '' }) => h('button', { type: 'button', onclick: () => { Object.assign(filter, { kind, only }); showFilter(); load(true); } }, name));
  const showFilter = () => filterButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((FILTERS[i].kind || '') === filter.kind && (FILTERS[i].only || '') === filter.only)));
  showFilter();
  const option = (id, name) => h('option', { value: id }, name), mine = myTopics();
  const topicMenu = h('select', { 'aria-label': 'Topic', onchange: () => { filter.topic = topicMenu.value; load(true); } }, option('', 'All topics'),
    h('optgroup', { label: 'Yours' }, mine.map((t) => option(t, topicName(t)))), h('optgroup', { label: 'Others' }, state.meta.topics.filter((t) => !mine.includes(t.id)).map((t) => option(t.id, t.name))));
  topicMenu.value = filter.topic;
  const refresh = iconButton('refresh', 'Check for new items', showErrors(async () => {
    refresh.classList.add('spinning'); refresh.disabled = true;
    try { reportSeen(); const result = await api('POST', 'refresh'); toast(result.added ? `${result.added} new items.` : 'Nothing new yet.'); if (!left) load(true); } finally { refresh.classList.remove('spinning'); refresh.disabled = false; }
  }));

  page.replaceChildren(h('div', { class: 'toolbar' }, h('div', { class: 'button-group', role: 'group', 'aria-label': 'Show' }, filterButtons), topicMenu, h('div', { class: 'toolbar-end' }, refresh, layoutToggle())), progress, list, end);
  const endObserver = new IntersectionObserver((entries) => { if (entries[0].isIntersecting && cursor) load(); }, { rootMargin: '600px' });
  endObserver.observe(end);
  load(true);
  return () => { left = true; clearInterval(reportTimer); clearTimeout(retry); reportSeen(); seenObserver.disconnect(); endObserver.disconnect(); };
}
