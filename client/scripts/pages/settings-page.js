import { state } from '../app-state.js';
import { saveEverything } from '../autosave.js';
import { depthSlider, topicPicker } from '../components/topic-picker.js';
import { h, iconButton, showErrors, toast } from '../page-helpers.js';
import { api } from '../server-api.js';

const section = (title, hint, ...content) => h('section', {}, h('h2', {}, title), hint && h('p', { class: 'hint' }, hint), ...content);

export function showSettingsPage(page, { onSignOut }) {
  page.replaceChildren(backgroundSection(), learnedSection(), sourcesSection(),
    section('Account', `Signed in as ${state.account.username}.`, h('button', { type: 'button', onclick: showErrors(async () => { await saveEverything(); await api('POST', 'logout'); await onSignOut(); }) }, 'Sign out')));
}

function backgroundSection() {
  const topics = topicPicker(state.account.prefs), depth = depthSlider(state.account.prefs.depth);
  return section('Your background', 'Tap once if you know it, and twice if you’re learning it.', topics.element, depth.element, h('button', { type: 'button', class: 'primary', onclick: showErrors(async () => {
    const saved = await api('PUT', 'prefs', { ...topics.value(), depth: depth.value() });
    state.account = { ...saved, prefs: { ...saved.prefs, layout: state.account.prefs.layout } };
    toast('Saved. Your feed uses this now.');
  }) }, 'Save background'));
}

function learnedSection() {
  const body = h('div');
  const bar = (t) => h('li', { class: t.v < 0 ? 'less' : '' }, h('span', {}, t.name), h('div', { class: 'bar', role: 'img', 'aria-label': `${t.v < 0 ? 'Less' : 'More'}, ${Math.round(Math.abs(t.v) * 100)}%` }, h('i', { style: `width:${Math.max(3, Math.abs(t.v) * 100)}%` })), h('small', {}, t.v < 0 ? 'less' : 'more'));
  const show = showErrors(async () => {
    const profile = await api('GET', 'profile');
    let sure = false;
    const forget = h('button', { type: 'button', onclick: showErrors(async () => {
      if (!sure) { sure = true; forget.textContent = 'Press again to forget everything'; setTimeout(() => { sure = false; forget.textContent = 'Forget what it learned'; }, 4000); return; }
      await api('DELETE', 'profile');
      toast('Forgotten. Your background is unchanged.');
      show();
    }) }, 'Forget what it learned');
    body.replaceChildren(...[
      profile.topics.length ? h('ul', { class: 'learned-topics' }, profile.topics.slice(0, 12).map(bar)) : h('p', { class: 'hint' }, 'Nothing yet. Open, save and rate a few items and this fills in.'),
      profile.words.length && h('p', { class: 'hint' }, `Words it noticed: ${profile.words.join(', ')}.`), profile.events && forget].filter(Boolean));
  });
  show();
  return section('What it learned from you', null, body);
}

function sourcesSection() {
  const list = h('ul', { class: 'source-list' }), error = h('p', { class: 'error', role: 'alert' });
  const address = h('input', { type: 'text', inputmode: 'url', placeholder: 'Blog, feed or YouTube channel address', 'aria-label': 'Address', required: true });
  const add = h('button', { class: 'primary' }, 'Add source');
  const row = (s) => {
    const checkbox = h('input', { type: 'checkbox', checked: !s.muted, onchange: showErrors(() => api('PUT', `sources/${s.id}`, { muted: !checkbox.checked })) });
    return h('li', {}, h('label', {}, checkbox, h('span', {}, s.title)), h('small', { class: s.error ? 'failed' : '' }, s.error || (s.fetched ? `${s.n} items` : 'Not read yet')),
      s.mine && iconButton('delete', `Remove ${s.title}`, showErrors(async () => { await api('DELETE', `sources/${s.id}`); show(); })));
  };
  const show = showErrors(async () => { list.replaceChildren(...(await api('GET', 'sources')).sources.map(row)); });
  const form = h('form', { class: 'add-source', onsubmit: async (e) => {
    e.preventDefault(); error.textContent = ''; add.disabled = true;
    try { const source = await api('POST', 'sources', { url: address.value }); address.value = ''; toast(`Added ${source.title}.`); show(); } catch (x) { error.textContent = x.message; }
    add.disabled = false;
  } }, address, add);
  show();
  return section('Sources', 'Clear a box to leave a source out of your feed and news.', form, error, list);
}
