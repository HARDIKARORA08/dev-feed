// One article, video or paper. The same element serves both layouts: styles/content-items.css
// arranges it as a row or as a tile, so nothing here depends on the layout.
import { findTopic } from '../app-state.js';
import { h, icon, timeAgo } from '../page-helpers.js';
import { noteButton, rateButton, recordEvent, saveButton } from './item-actions.js';
import { openVideo } from './video-dialog.js';
import { canPlay } from './video-player.js';

export const KIND = { article: 'Article', video: 'Video', reel: 'Reel', paper: 'Paper' };

// The article that was just opened, to tell a real read from a quick bounce.
let reading = null;
document.addEventListener('visibilitychange', () => {
  if (!reading) return;
  if (document.hidden) { reading.since = Date.now(); return; }
  if (!reading.since) return;
  const seconds = (Date.now() - reading.since) / 1000, { item } = reading;
  reading = null;
  if (seconds > 45 && seconds < 7200) recordEvent(item, 'read'); else if (seconds < 6) recordEvent(item, 'bounce');
});

function depthGauge(depth) {
  const level = Math.max(1, Math.round(depth * 5)), label = `Depth ${level} of 5`;
  return h('span', { class: 'depth-gauge', role: 'img', 'aria-label': label, title: label }, [1, 2, 3, 4, 5].map((n) => h('i', { class: n <= level ? 'filled' : '' })));
}

/** Stands in for a picture: a label on a colour that belongs to the topic's group. The label is the topic unless given. */
function textCover(item, label) {
  const topic = findTopic(item.topics[0]);
  const text = label || topic?.name || KIND[item.kind], hasLongWord = text.split(' ').some((word) => word.length > 14);
  return h('span', { class: `text-cover ${hasLongWord ? 'smaller' : ''}`, 'data-group': topic?.group || '' }, text);
}

/** How much attention a news story got: votes, and the other sites that covered it. */
function coverage({ votes, alsoOn = [], moreSites }) {
  const links = alsoOn.flatMap(({ site, url }, i) => [i ? ', ' : '', h('a', { href: url, target: '_blank', rel: 'noopener' }, site)]);
  return h('p', { class: 'item-proof' }, votes ? `${votes.toLocaleString('en')} points on Hacker News${links.length ? '. ' : ''}` : '', links.length ? 'Also on ' : '', links, moreSites ? ` and ${moreSites} more` : '');
}

/** A link that plays a video here, and opens anything else in a new tab. */
export function itemLink(item, { onOpened = () => {}, ...props }, ...children) {
  const markOpened = () => { onOpened(); recordEvent(item, 'open'); };
  const open = (e) => {
    if (canPlay(item) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openVideo(item); } else reading = { item };
    markOpened();
  };
  return h('a', { href: item.url, target: '_blank', rel: 'noopener', onclick: open, onauxclick: (e) => { if (e.button === 1) markOpened(); }, ...props }, ...children);
}

export function contentItem(item, { canRate = true, onUnsave, coverLabel } = {}) {
  const el = h('article', { class: `item ${item.opened ? 'opened' : ''}`, 'data-id': String(item.id) });
  const link = (props, ...children) => itemLink(item, { onOpened: () => el.classList.add('opened'), ...props }, ...children);

  const details = [['kind', KIND[item.kind]], ['source', item.source], ['time', item.proof ? '' : timeAgo(item.published)], ['minutes', item.minutes ? `${item.minutes} min read` : '']].filter(([, text]) => text);
  const cover = link({ class: `item-cover ${item.image ? '' : 'without-image'}`, tabindex: '-1', 'aria-hidden': 'true' }, canPlay(item) && h('span', { class: 'play-badge' }, icon('play')));
  const picture = item.image && h('img', { src: item.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: () => { picture.replaceWith(textCover(item, coverLabel)); cover.classList.add('without-image'); } });
  cover.prepend(picture || textCover(item, coverLabel));

  // Lights up behind the item under the pointer. A blurred copy of the picture tints it, and is only made when it's needed.
  const highlight = h('span', { class: 'item-highlight', 'aria-hidden': 'true' });
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'touch' && !highlight.firstChild && picture?.isConnected && picture.naturalWidth) highlight.append(picture.cloneNode());
  });

  const hide = () => { el.hidden = true; }, unhide = () => { el.hidden = false; };
  el.append(
    h('div', { class: 'item-text' },
      h('p', { class: 'item-details' }, depthGauge(item.depth), details.map(([name, text]) => h('span', { class: `detail-${name}` }, text))),
      h('h2', {}, link({}, item.title)),
      item.summary && h('p', { class: 'item-summary' }, item.summary),
      item.quote && h('blockquote', { class: 'item-quote' }, `“${item.quote}”`),
      item.proof && h('p', { class: 'item-proof' }, item.proof),
      (item.alsoOn?.length > 0 || item.votes > 0) && coverage(item),
      item.why && h('p', { class: 'item-reason' }, h('mark', {}, item.why)),
      h('div', { class: 'item-actions' },
        saveButton(item, { onUnsave }), noteButton(item),
        canRate && rateButton(item, 'more', { onUndo: unhide }), canRate && rateButton(item, 'less', { onRated: hide, onUndo: unhide }),
        item.discuss && item.discuss !== item.url && h('a', { class: 'button', href: item.discuss, target: '_blank', rel: 'noopener', title: 'Discussion' }, icon('discussion'), h('span', { class: 'label' }, 'Discussion')))),
    cover, highlight);
  return el;
}
