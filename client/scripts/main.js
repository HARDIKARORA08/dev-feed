// Starts the app, draws the frame around every page, and shows the page that the address asks for.
import { myTopics, state } from './app-state.js';
import { forgetUnsaved } from './autosave.js';
import { applyLayout } from './components/layout-toggle.js';
import { createNotesPanel, toggleNotes } from './components/notes-panel.js';
import { createSearchBar } from './components/search-bar.js';
import { emptyMessage, find, h, icon } from './page-helpers.js';
import { showBackgroundPage } from './pages/background-page.js';
import { showDeepDivesPage } from './pages/deep-dives-page.js';
import { showFeedPage } from './pages/feed-page.js';
import { showNewsPage } from './pages/news-page.js';
import { showReelsPage } from './pages/reels-page.js';
import { showSavedPage } from './pages/saved-page.js';
import { showSearchPage } from './pages/search-page.js';
import { showSettingsPage } from './pages/settings-page.js';
import { showSignInPage } from './pages/sign-in-page.js';
import { api, whenSignedOut } from './server-api.js';

const PAGES = {
  feed: { name: 'Feed', show: showFeedPage },
  news: { name: 'News', show: showNewsPage },
  reels: { name: 'Reels', show: showReelsPage },
  'deep-dives': { name: 'Deep dives', show: showDeepDivesPage },
  saved: { name: 'Saved', show: showSavedPage },
  settings: { name: 'Settings', show: (page) => showSettingsPage(page, { onSignOut: signedOut }) },
  search: { name: 'Search', show: showSearchPage, inNavigation: false },
};
// Each page returns a function that tidies up when you leave it.
let leavePage, searchBar;

function showPage() {
  if (!state.account || !find('#page')) return;
  const [requested, detail] = location.hash.slice(1).split('/'), id = Object.hasOwn(PAGES, requested) ? requested : 'feed';
  leavePage?.();
  find('#video-dialog').close();
  document.querySelectorAll('.navigation a').forEach((a) => (a.dataset.page === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  find('#page-title').textContent = PAGES[id].name;
  document.title = `${PAGES[id].name} | Dev Daily`;
  scrollTo(0, 0);
  searchBar.show(id === 'search' && detail ? decodeURIComponent(detail) : '');
  const page = find('#page');
  page.className = `page ${id}-page`;
  leavePage = PAGES[id].show(page, detail && decodeURIComponent(detail));
}
addEventListener('hashchange', showPage);

function start() {
  if (!state.account) { showSignInPage({ onSignedIn: start }); return; }
  if (!myTopics().length) { showBackgroundPage({ onDone: start }); return; }
  applyLayout();
  const notesPanel = createNotesPanel();
  searchBar = createSearchBar();
  find('#app').replaceChildren(h('div', { class: 'app-frame' },
    h('nav', { class: 'navigation', 'aria-label': 'Main' }, h('a', { class: 'brand', href: '#feed' }, 'Dev Daily'), Object.entries(PAGES).filter(([, { inNavigation = true }]) => inNavigation).map(([id, { name }]) => h('a', { href: `#${id}`, 'data-page': id }, icon(id), h('span', {}, name)))),
    h('div', { class: 'content' },
      h('header', { class: 'top-bar' }, h('h1', { id: 'page-title' }), searchBar.element, h('button', { type: 'button', id: 'notes-button', 'aria-expanded': 'false', 'aria-controls': 'notes-panel', onclick: toggleNotes }, icon('notes'), 'Notes')),
      h('main', { id: 'page' })),
    notesPanel.element));
  showPage();
}

async function signedOut() {
  if (!state.account) return;
  leavePage?.(); leavePage = null;
  forgetUnsaved();
  state.account = null;
  document.documentElement.classList.remove('notes-open');
  state.meta = await api('GET', 'meta');
  start();
}
whenSignedOut(signedOut);

try {
  state.meta = await api('GET', 'meta');
  state.account = await api('GET', 'me').catch((e) => { if (e.status === 401) return null; throw e; });
  start();
} catch (e) { find('#app').replaceChildren(emptyMessage('Dev Daily didn’t start', e.message)); }
