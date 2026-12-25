import { state } from '../app-state.js';
import { find, h } from '../page-helpers.js';

const LEVELS = { know: 'know it', learn: 'learning' };
const NEXT = { undefined: 'know', know: 'learn', learn: undefined };

/** Chips for every topic. Each tap moves a topic from not picked, to known, to learning. */
export function topicPicker({ know = [], learn = [] }) {
  const picked = new Map();
  const element = h('div', { class: 'topic-picker' });
  const groups = [...new Set(state.meta.topics.map((t) => t.group))];
  const chip = (topic) => {
    const level = picked.get(topic.id);
    return h('button', { type: 'button', class: `chip ${level || ''}`, 'data-topic': topic.id, 'aria-label': `${topic.name}: ${LEVELS[level] || 'not picked'}`, onclick: () => {
      if (NEXT[level]) picked.set(topic.id, NEXT[level]); else picked.delete(topic.id);
      show();
      find(`[data-topic="${topic.id}"]`, element).focus();
    } }, topic.name, level && h('small', {}, LEVELS[level]));
  };
  const show = () => element.replaceChildren(...groups.map((group) => h('div', {}, h('h3', {}, group), h('div', { class: 'chips' }, state.meta.topics.filter((t) => t.group === group).map(chip)))));
  const pick = (preset) => { picked.clear(); preset.know.forEach((t) => picked.set(t, 'know')); preset.learn.forEach((t) => picked.set(t, 'learn')); show(); };
  const at = (level) => [...picked].filter(([, l]) => l === level).map(([id]) => id);
  pick({ know, learn });
  return { element, pick, value: () => ({ know: at('know'), learn: at('learn') }) };
}

const DEPTHS = ['Quick reads', 'Mostly light', 'A mix', 'Mostly in depth', 'As deep as it goes'];
export function depthSlider(depth = 0.75) {
  const input = h('input', { id: 'depth', type: 'range', min: '0', max: '4', step: '1', value: String(Math.round(depth * 4)), oninput: () => show() });
  const output = h('output', { for: 'depth' });
  const show = () => { output.textContent = DEPTHS[input.value]; input.setAttribute('aria-valuetext', DEPTHS[input.value]); };
  show();
  return { element: h('div', { class: 'depth-slider' }, h('label', { for: 'depth' }, 'How deep should it go?'), input, output), value: () => input.value / 4 };
}
