import { state } from '../app-state.js';
import { contentItem } from '../components/content-item.js';
import { layoutToggle } from '../components/layout-toggle.js';
import { emptyMessage, h, icon, iconButton, loadingItems, showErrors, toast } from '../page-helpers.js';
import { api } from '../server-api.js';

const PERIODS = [['day', 'Today'], ['week', 'This week'], ['month', 'This month']];
const nameOf = (period) => PERIODS.find(([id]) => id === period)[1].toLowerCase();

export function showNewsPage(page) {
  let period = state.account.prefs.newsPeriod || 'week', news = null, chosen = '', left = false, run = 0, retry;
  const buzz = h('section', { class: 'buzz', 'aria-labelledby': 'buzz-title', hidden: true }), heading = h('h2', { class: 'news-heading' }), list = h('div', { class: 'items' });
  const showAll = h('button', { type: 'button', onclick: () => chooseTopic('') }, icon('close'), 'Show all news');
  const headingRow = h('div', { class: 'news-heading-row', hidden: true }, heading, showAll);

  async function load() {
    const mine = ++run;
    clearTimeout(retry);
    chosen = '';
    buzz.hidden = headingRow.hidden = true;
    list.replaceChildren(loadingItems());
    try {
      const result = await api('GET', `news?period=${period}`);
      if (left || mine !== run) return;
      news = result;
      showBuzz(); showStories();
    } catch (e) {
      if (!left && mine === run) list.replaceChildren(emptyMessage('Couldn’t load the news', e.message, h('button', { type: 'button', onclick: load }, 'Try again')));
    }
  }

  function growth({ isNew, times, count }) {
    return isNew ? `${count} stories, newly talked about` : `${count} stories, ${times >= 10 ? 'over 10' : times}× the usual`;
  }
  function showBuzz() {
    buzz.hidden = !news.buzz.length;
    buzz.replaceChildren(h('h2', { id: 'buzz-title', class: 'news-heading' }, `Buzzing ${nameOf(news.buzzPeriod)}`), h('ul', {}, news.buzz.map((b) => h('li', {},
      h('button', { type: 'button', 'aria-pressed': String(b.name === chosen), onclick: () => chooseTopic(b.name === chosen ? '' : b.name) },
        h('strong', {}, b.name), h('span', { class: 'buzz-growth' }, growth(b)), h('span', { class: 'buzz-headline' }, b.stories[0].title))))));
  }
  function chooseTopic(name) {
    chosen = name;
    buzz.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(news.buzz[i].name === chosen)));
    showStories();
    if (!name) buzz.querySelector('button')?.focus({ preventScroll: true });
  }
  function showStories() {
    const topic = news.buzz.find((b) => b.name === chosen), stories = topic ? topic.stories : news.stories;
    headingRow.hidden = !stories.length;
    heading.textContent = topic ? `Stories about ${topic.name}` : 'Top stories for you';
    showAll.hidden = !topic;
    if (stories.length) list.replaceChildren(...stories.map((s) => contentItem(s)));
    else if (news.refreshing) {
      list.replaceChildren(emptyMessage('Collecting the news', 'Your sources are being read now. This page fills in by itself.'));
      retry = setTimeout(load, 2500);
    } else list.replaceChildren(emptyMessage(`No news ${nameOf(period)}`, 'Try a longer period, or check which sources work.', h('a', { class: 'button', href: '#settings' }, 'See sources')));
  }

  const buttons = PERIODS.map(([id, name]) => h('button', { type: 'button', onclick: () => {
    if (id === period) return;
    period = state.account.prefs.newsPeriod = id;
    showPeriod(); load();
    api('PUT', 'prefs/news-period', { period: id }).catch(() => {}); // Only a convenience, so a failure isn't worth a message.
  } }, name));
  const showPeriod = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(PERIODS[i][0] === period)));
  showPeriod();
  const refresh = iconButton('refresh', 'Check for new stories', showErrors(async () => {
    refresh.classList.add('spinning'); refresh.disabled = true;
    try { const result = await api('POST', 'refresh'); toast(result.added ? 'The news is up to date.' : 'Nothing new yet.'); if (!left) load(); } finally { refresh.classList.remove('spinning'); refresh.disabled = false; }
  }));

  page.replaceChildren(h('div', { class: 'toolbar' }, h('div', { class: 'button-group', role: 'group', 'aria-label': 'Period' }, buttons), h('div', { class: 'toolbar-end' }, refresh, layoutToggle())), buzz, headingRow, list);
  load();
  return () => { left = true; clearTimeout(retry); };
}
