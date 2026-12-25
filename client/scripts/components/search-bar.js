// The search field in the top bar. Its panel shows the best matches while you type,
// and your recent searches and topics before that. Enter opens the search page.
import { myTopics, state, topicName } from '../app-state.js';
import { h, icon, iconButton, showErrors } from '../page-helpers.js';
import { api } from '../server-api.js';
import { itemLink, KIND } from './content-item.js';

const KIND_ICON = { article: 'news', video: 'play', reel: 'reels', paper: 'paper' };
const TOPICS_SHOWN = 6;
export const searchAddress = (query) => `#search/${encodeURIComponent(query)}`;

let current;
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || !current?.element.isConnected) return;
  if (e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  current.focus();
});

export function createSearchBar() {
  let options = [], active = -1, timer, run = 0;
  const panel = h('div', { class: 'search-panel', id: 'search-panel', role: 'listbox', 'aria-label': 'Suggestions', hidden: true, onmousedown: (e) => { if (e.target.closest('.search-option, button')) e.preventDefault(); } });
  const input = h('input', {
    type: 'search', placeholder: 'Search', 'aria-label': 'Search topics, articles, videos and papers', maxlength: '120', autocomplete: 'off', enterkeyhint: 'search',
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'search-panel', 'aria-autocomplete': 'list',
    onfocus: () => open(), onclick: () => open(), oninput: () => open(), onkeydown: onKey,
  });
  const element = h('div', { class: 'search-bar', role: 'search', onfocusout: (e) => { if (!element.contains(e.relatedTarget)) close(); } },
    h('div', { class: 'search-field', onclick: () => input.focus() }, icon('search'), input, h('kbd', { 'aria-hidden': 'true', title: 'Press / to search' }, '/'), iconButton('close', 'Clear search', () => { input.value = ''; input.focus(); open(); })), panel);
  const typed = () => input.value.trim();

  function close() {
    clearTimeout(timer); run++;
    panel.hidden = true; active = -1;
    input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant');
  }
  function submit() { const query = typed(); if (!query) return; close(); input.blur(); location.hash = searchAddress(query); }

  function show(...content) {
    panel.replaceChildren(...content);
    options = [...panel.querySelectorAll('.search-option')];
    options.forEach((o, i) => { o.id = `search-option-${i}`; o.setAttribute('role', 'option'); o.tabIndex = -1; });
    setActive(-1);
    panel.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }
  function setActive(index) {
    active = index;
    options.forEach((o, i) => { o.classList.toggle('active', i === active); o.setAttribute('aria-selected', String(i === active)); });
    if (active < 0) { input.removeAttribute('aria-activedescendant'); return; }
    input.setAttribute('aria-activedescendant', options[active].id);
    options[active].scrollIntoView({ block: 'nearest' });
  }
  function onKey(e) {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); if (active >= 0) options[active].click(); else submit(); }
    if (e.key === 'Escape') { e.preventDefault(); if (panel.hidden) input.blur(); else close(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (panel.hidden) open();
      // One step past either end goes back to the field itself.
      const places = options.length + 1, step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(((active + 1 + step + places) % places) - 1);
    }
  }

  const option = (iconName, title, detail, href, onclick = close) => h('a', { class: 'search-option', href, onclick }, icon(iconName), h('span', {}, h('strong', {}, title), detail && h('small', {}, detail)));
  const searchOption = (iconName, query, title = query) => option(iconName, title, '', searchAddress(query), () => { close(); input.blur(); });
  const matchOption = (item) => itemLink(item, { class: 'search-option', onOpened: close }, icon(KIND_ICON[item.kind]), h('span', {}, h('strong', {}, item.title), h('small', {}, `${KIND[item.kind]} · ${item.source}`)));

  function open() {
    clearTimeout(timer);
    const query = typed(), mine = ++run;
    if (!query) { showStart(); return; }
    if (panel.hidden) show(searchOption('search', query, `Search for “${query}”`));
    timer = setTimeout(async () => {
      let result, error;
      try { result = await api('GET', `search?${new URLSearchParams({ q: query, typing: '1' })}`); } catch (e) { error = e; }
      if (mine === run) showMatches(query, result, error);
    }, 150);
  }
  function showStart() {
    const recent = state.account.prefs.recentSearches || [];
    const forget = showErrors(async () => { state.account.prefs.recentSearches = (await api('DELETE', 'search/recent')).recentSearches; if (!panel.hidden && !typed()) showStart(); });
    show(...[
      recent.length > 0 && h('div', { class: 'search-panel-heading' }, h('h2', {}, 'Recent searches'), h('button', { type: 'button', class: 'link', onclick: forget }, 'Clear')), ...recent.map((q) => searchOption('recent', q)),
      h('h2', {}, 'Your topics'), ...myTopics().slice(0, TOPICS_SHOWN).map((t) => searchOption('search', topicName(t))),
    ].filter(Boolean));
  }
  function showMatches(query, result, error) {
    show(...[
      searchOption('search', query, `Search for “${query}”`),
      result?.topic && option('deep-dives', `Deep dive into ${result.topic.name}`, 'The best of all time, from the idea to the internals', `#deep-dives/${result.topic.id}`),
      result?.items.length > 0 && h('h2', {}, 'Best matches'), ...(result?.items || []).map(matchOption),
      error ? h('p', { class: 'error hint' }, error.message) : !result.items.length && h('p', { class: 'hint' }, 'Nothing collected on this yet. Press Enter to look on Hacker News and arXiv.'),
    ].filter(Boolean));
  }

  current = {
    element,
    focus: () => { input.focus(); input.select(); },
    /** Puts the words of the search page in the field, or empties it on other pages. */
    show(query) { input.value = query; close(); },
  };
  return current;
}
