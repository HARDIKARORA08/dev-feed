// The first page after signing up: what you know, what you're learning, and how deep to go.
import { state } from '../app-state.js';
import { depthSlider, topicPicker } from '../components/topic-picker.js';
import { find, h, toast } from '../page-helpers.js';
import { api } from '../server-api.js';

export function showBackgroundPage({ onDone }) {
  const topics = topicPicker({}), depth = depthSlider();
  const submit = h('button', { type: 'button', class: 'primary', onclick: async () => {
    submit.disabled = true;
    try { state.account = await api('PUT', 'prefs', { ...topics.value(), depth: depth.value() }); onDone(); } catch (e) { toast(e.message); submit.disabled = false; }
  } }, 'Build my feed');
  find('#app').replaceChildren(h('main', { class: 'background-page' }, h('h1', {}, 'What’s your background?'),
    h('p', { class: 'hint' }, 'Tap a topic once if you know it, and twice if you’re learning it. In topics you know, beginner material is pushed down.'),
    h('div', { class: 'presets' }, h('span', {}, 'Start from'), state.meta.presets.map((p) => h('button', { type: 'button', class: 'chip', onclick: () => topics.pick(p) }, p.name))),
    topics.element, depth.element, h('div', { class: 'submit-bar' }, submit)));
}
