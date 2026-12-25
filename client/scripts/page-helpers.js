export const find = (selector, within = document) => within.querySelector(selector);

/** Creates an element. Props that start with "on" are event listeners. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else if (name === 'style') el.style.cssText = value; // Set this way because the page's security policy blocks style attributes.
    else if (name === 'value') el.value = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
/** Draws an icon from images/icons.svg. */
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg'), use = document.createElementNS(SVG, 'use');
  svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `/images/icons.svg#${name}`);
  svg.append(use);
  return svg;
}
export const iconButton = (name, label, onclick, props = {}) => h('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: label, onclick, ...props }, icon(name));

let toastTimer;
export function toast(text, actionName, action) {
  const el = find('#toast');
  el.replaceChildren(text, actionName ? h('button', { type: 'button', onclick: () => { el.classList.remove('visible'); action(); } }, actionName) : '');
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), actionName ? 7000 : 3500);
}
/** Wraps a click handler so that a failure is shown instead of lost. */
export const showErrors = (action) => async (...args) => { try { return await action(...args); } catch (e) { if (e.status !== 401) toast(e.message); } };

export function timeAgo(time) {
  const minutes = (Date.now() - time) / 6e4;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${Math.round(minutes)} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  if (minutes < 43200) { const days = Math.round(minutes / 1440); return days === 1 ? 'yesterday' : `${days} days ago`; }
  return new Date(time).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
export const emptyMessage = (title, text, ...actions) => h('div', { class: 'empty-message' }, h('h2', {}, title), h('p', {}, text), ...actions);
export const loadingItems = () => h('div', { class: 'items loading', role: 'img', 'aria-label': 'Loading' }, Array.from({ length: 8 }, () => h('div', { class: 'placeholder' })));
