// Reels, one screen each. Scroll, swipe, press the arrow keys or use the buttons to get to the next one.
import { noteButton, rateButton, recordEvent, saveButton } from '../components/item-actions.js';
import { createReelPlayer } from '../components/reel-player.js';
import { emptyMessage, h, icon, timeAgo } from '../page-helpers.js';
import { api } from '../server-api.js';

// A trackpad keeps sending scroll events after the fingers stop. A new scroll starts after a pause this long, or when the speed picks up again.
const SCROLL_PAUSE = 150, SCROLL_LOCK = 500;

export function showReelsPage(page) {
  const reels = [], slides = [];
  let index = -1, player = null, cursor = null, loading = false, left = false, startedAt = 0, retry, settle;
  const list = h('div', { class: 'reel-list', tabindex: '-1' });
  page.replaceChildren(list);

  const recordWatch = () => {
    if (!startedAt) return;
    const seconds = (Date.now() - startedAt) / 1000;
    startedAt = 0;
    if (seconds > 20) recordEvent(reels[index], 'read'); else if (seconds < 3) recordEvent(reels[index], 'bounce');
  };

  function createSlide(reel, position) {
    const slide = h('section', { class: 'reel', 'aria-label': reel.title },
      h('div', { class: 'reel-frame' }, reel.image && h('img', { src: reel.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() })),
      h('div', { class: 'reel-info' }, h('h2', {}, reel.title), h('p', { class: 'hint' }, `${reel.source}, ${timeAgo(reel.published)}`), reel.why && h('p', { class: 'item-reason' }, h('mark', {}, reel.why)),
        h('div', { class: 'item-actions' }, saveButton(reel), noteButton(reel), rateButton(reel, 'more'), rateButton(reel, 'less', { onRated: () => { if (position === index) startedAt = 0; goTo(position + 1); } })),
        h('div', { class: 'reel-steps' }, h('button', { type: 'button', class: 'previous', disabled: position === 0, onclick: () => goTo(position - 1) }, icon('up'), 'Previous'), h('button', { type: 'button', class: 'next primary', onclick: () => goTo(position + 1) }, icon('down'), 'Next'))));
    slide.dataset.position = position;
    return slide;
  }
  const markLast = () => slides.forEach((slide, i) => { slide.querySelector('.next').disabled = i === slides.length - 1; });

  async function loadMore() {
    if (loading) return null;
    loading = true;
    try {
      const result = await api('GET', `feed?kind=reel&cursor=${cursor || ''}`), known = new Set(reels.map((r) => r.id));
      if (left) return result;
      for (const reel of result.items.filter((r) => !known.has(r.id))) {
        const slide = createSlide(reel, reels.length);
        reels.push(reel); slides.push(slide); list.append(slide); onScreen.observe(slide);
      }
      cursor = result.cursor;
      markLast();
      return result;
    } finally { loading = false; }
  }

  /** Plays the reel that the list came to rest on. */
  function play(position) {
    if (left || position === index) return;
    recordWatch();
    player?.remove();
    index = position;
    startedAt = Date.now();
    recordEvent(reels[index], 'open');
    player = createReelPlayer(reels[index]);
    slides[index].querySelector('.reel-frame').append(player.element);
    if (index > reels.length - 5 && cursor) loadMore().catch(() => {});
  }
  // Waits a moment, so that reels you fly past don't start.
  const onScreen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { clearTimeout(settle); settle = setTimeout(play, 120, Number(e.target.dataset.position)); }
  }, { root: list, threshold: 0.6 });

  function goTo(position) {
    if (!slides[position]) return;
    target = position;
    list.scrollTo({ top: slides[position].offsetTop, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  // Where the list is heading. Quick presses count from there, not from the reel still on screen.
  let target = 0;
  list.addEventListener('scrollend', () => { target = Math.round(list.scrollTop / list.clientHeight); });

  // One scroll of the wheel or trackpad moves one reel. Swipes on a touch screen scroll the list itself.
  let lastWheel = 0, lastSpeed = 0, lockedUntil = 0;
  list.addEventListener('wheel', (e) => {
    if (e.ctrlKey || !slides.length) return;
    e.preventDefault();
    const now = Date.now(), speed = Math.abs(e.deltaY), isNew = now - lastWheel > SCROLL_PAUSE || speed > lastSpeed * 1.5 + 10;
    lastWheel = now; lastSpeed = speed;
    if (!isNew || now < lockedUntil || speed < 4) return;
    lockedUntil = now + SCROLL_LOCK;
    goTo(target + Math.sign(e.deltaY));
  }, { passive: false });

  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, select, .notes-panel, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
    const step = { ArrowDown: 1, PageDown: 1, j: 1, ArrowUp: -1, PageUp: -1, k: -1 }[e.key];
    if (step) { e.preventDefault(); if (!e.repeat) goTo(target + step); }
    else if (e.key === ' ' && !e.target.closest?.('button, a')) { e.preventDefault(); player?.togglePlay(); }
  };

  async function start() {
    try {
      const result = await loadMore();
      if (left || reels.length) return;
      list.replaceChildren(result.refreshing ? emptyMessage('Collecting reels', 'This page fills in by itself.') : emptyMessage('No reels right now', 'New ones appear when your channels post Shorts. Add a YouTube channel to get more.', h('a', { class: 'button', href: '#settings' }, 'Add a channel')));
      if (result.refreshing) retry = setTimeout(() => { list.replaceChildren(); start(); }, 2500);
    } catch (e) { if (!left) list.replaceChildren(emptyMessage('Couldn’t load reels', e.message)); }
  }

  addEventListener('keydown', onKey);
  start();
  return () => { left = true; clearTimeout(retry); clearTimeout(settle); recordWatch(); player?.remove(); onScreen.disconnect(); removeEventListener('keydown', onKey); };
}
