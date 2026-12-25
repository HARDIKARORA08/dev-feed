import { noteButton, rateButton, recordEvent, saveButton } from '../components/item-actions.js';
import { createPlayer } from '../components/video-player.js';
import { emptyMessage, h, icon, timeAgo } from '../page-helpers.js';
import { api } from '../server-api.js';

export function showReelsPage(page) {
  let reels = [], index = 0, cursor = null, left = false, startedAt = 0, movedAt = 0, retry;
  const stage = h('div', { class: 'reel' });
  page.replaceChildren(stage);

  const recordWatch = () => {
    if (!startedAt) return;
    const seconds = (Date.now() - startedAt) / 1000;
    startedAt = 0;
    if (seconds > 20) recordEvent(reels[index], 'read'); else if (seconds < 3) recordEvent(reels[index], 'bounce');
  };
  async function loadMore() {
    const result = await api('GET', `feed?kind=reel&cursor=${cursor || ''}`), known = new Set(reels.map((r) => r.id));
    reels.push(...result.items.filter((r) => !known.has(r.id)));
    cursor = result.cursor;
    return result;
  }
  function move(step) {
    if (left || Date.now() - movedAt < 350 || !reels[index + step]) return;
    movedAt = Date.now();
    recordWatch();
    index += step;
    show();
    if (index > reels.length - 5 && cursor) loadMore().catch(() => {});
  }
  function show() {
    const reel = reels[index];
    startedAt = Date.now();
    recordEvent(reel, 'open');
    stage.replaceChildren(h('div', { class: 'reel-frame' }, createPlayer(reel, { loop: true })),
      h('div', { class: 'reel-info' }, h('h2', {}, reel.title), h('p', { class: 'hint' }, `${reel.source}, ${timeAgo(reel.published)}`), reel.why && h('p', { class: 'item-reason' }, h('mark', {}, reel.why)),
        h('div', { class: 'item-actions' }, saveButton(reel), noteButton(reel), rateButton(reel, 'more'), rateButton(reel, 'less', { onRated: () => { startedAt = 0; move(1); } })),
        h('div', { class: 'reel-steps' }, h('button', { type: 'button', disabled: index === 0, onclick: () => move(-1) }, icon('up'), 'Previous'), h('button', { type: 'button', class: 'primary', disabled: index >= reels.length - 1, onclick: () => move(1) }, icon('down'), 'Next'))));
  }
  async function start() {
    try {
      const result = await loadMore();
      if (left) return;
      if (reels.length) { show(); return; }
      stage.replaceChildren(result.refreshing ? emptyMessage('Collecting reels', 'This page fills in by itself.') : emptyMessage('No reels right now', 'New ones appear when your channels post Shorts. Add a YouTube channel to get more.', h('a', { class: 'button', href: '#settings' }, 'Add a channel')));
      if (result.refreshing) retry = setTimeout(start, 2500);
    } catch (e) { if (!left) stage.replaceChildren(emptyMessage('Couldn’t load reels', e.message)); }
  }

  const onKey = (e) => {
    const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[e.key];
    if (step && !e.target.closest?.('input, textarea, select, .notes-panel')) { e.preventDefault(); move(step); }
  };
  let touchStart = 0;
  stage.addEventListener('touchstart', (e) => { touchStart = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', (e) => { const distance = touchStart - e.changedTouches[0].clientY; if (Math.abs(distance) > 50) move(Math.sign(distance)); });
  stage.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > 25) move(Math.sign(e.deltaY)); }, { passive: true });
  addEventListener('keydown', onKey);
  start();
  return () => { left = true; clearTimeout(retry); recordWatch(); removeEventListener('keydown', onKey); };
}
