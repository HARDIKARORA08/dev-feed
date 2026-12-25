import { findTopic, myTopics, state, topicName } from '../app-state.js';
import { contentItem } from '../components/content-item.js';
import { layoutToggle } from '../components/layout-toggle.js';
import { emptyMessage, h, loadingItems } from '../page-helpers.js';
import { api } from '../server-api.js';

export function showDeepDivesPage(page, chosen) {
  let left = false;
  const mine = myTopics(), topic = findTopic(chosen) ? chosen : mine[0], body = h('div', {}, loadingItems());
  const topicLink = (t) => h('a', { class: `chip ${t === topic ? 'know' : ''}`, href: `#deep-dives/${t}`, 'aria-current': t === topic ? 'true' : null }, topicName(t));
  const others = h('select', { 'aria-label': 'Another topic', onchange: () => { location.hash = `deep-dives/${others.value}`; } }, h('option', { value: '' }, 'Another topic'), state.meta.topics.filter((t) => !mine.includes(t.id)).map((t) => h('option', { value: t.id }, t.name)));
  page.replaceChildren(h('div', { class: 'toolbar' }, h('p', { class: 'hint' }, 'The best of a topic from all time, from the idea to the internals.'), h('div', { class: 'toolbar-end' }, layoutToggle())),
    h('div', { class: 'chips topic-links' }, mine.map(topicLink), mine.includes(topic) ? '' : topicLink(topic), others), body);
  api('GET', `deep?topic=${topic}`).then(({ error, stages }) => {
    if (left) return;
    const filled = stages.filter((s) => s.items.length).map((s) => h('section', { class: 'stage' }, h('h2', {}, s.name), h('div', { class: 'items' }, s.items.map((i) => contentItem(i, { canRate: false, coverLabel: i.source })))));
    body.replaceChildren(error ? h('p', { class: 'error' }, `Couldn’t load the all-time favourites: ${error}`) : '', ...(filled.length ? filled : [emptyMessage('Nothing on this topic yet', 'Try again after the next refresh.')]));
  }, (e) => { if (!left) body.replaceChildren(emptyMessage('Couldn’t load this topic', e.message)); });
  return () => { left = true; };
}
