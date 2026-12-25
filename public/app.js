import { canPlay, makePlayer } from '/player.js';

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v; // Set this way because the page's security policy blocks style attributes.
    else if (k in el && !['list', 'form', 'type'].includes(k) && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}
const ICON = {
  feed: 'M4 6h16M4 12h16M4 18h10', reels: 'M7 3h10v18H7zM11 9.5v5l4-2.5z', deep: 'M12 3v15M6 12l6 6 6-6M5 21h14', saved: 'M6 3h12v18l-6-4.5L6 21z', notes: 'M5 3h10l4 4v14H5zM9 11h6M9 15h6',
  you: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c.6-4 4-6 8-6s7.400 2 8 6', pad: 'M4 20l1-5L16 4l4 4L9 19z', more: 'M7 11v9H4v-9zM7 11l4-8c2 0 3 1 3 3v3h5.500l-1.500 9c-.2 1-1 2-2 2H7', less: 'M7 13V4H4v9zM7 13l4 8c2 0 3-1 3-3v-3h5.500L18 6c-.2-1-1-2-2-2H7',
  up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', close: 'M6 6l12 12M18 6L6 18', refresh: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6', pin: 'M9 3h6l-1 7 4 4H6l4-4zM12 14v7', plus: 'M12 5v14M5 12h14', bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', back: 'M15 5l-7 7 7 7', play: 'M8 5v14l11-7z', out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', ICON[name]); s.append(p);
  return s;
}
async function api(method, path, body, opts = {}) {
  let r;
  try { r = await fetch(`/api/${path}`, { method, headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}), ...opts }); } catch { throw Object.assign(new Error('Can’t reach the server. Check that it is running.'), { offline: true }); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && state.me) { state.me = null; authView(); }
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: r.status, data });
  return data;
}
let toastTimer;
function toast(text, action, fn) {
  const t = $('#toast');
  t.replaceChildren(text, action ? h('button', { onclick: () => { t.classList.remove('on'); fn(); } }, action) : '');
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), action ? 7000 : 3500);
}
const attempt = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { if (e.status !== 401) toast(e.message); } };
function ago(t) {
  const m = (Date.now() - t) / 6e4;
  if (m < 1) return 'just now';
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  if (m < 43200) { const d = Math.round(m / 1440); return d === 1 ? 'yesterday' : `${d} days ago`; }
  return new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };

/** Saves text a moment after typing stops, one request at a time, and when the page closes. */
function autosave(send, onState) {
  let timer, busy = false, pending = null, stopped = false;
  const go = async (opts) => {
    clearTimeout(timer);
    if (busy || pending === null || stopped) return;
    const v = pending; pending = null; busy = true; onState('Saving…');
    let ok = false;
    try { await send(v, opts); ok = true; onState('Saved'); } catch (e) {
      if (pending === null) pending = v;
      if (e.status === 409) { stopped = true; onState('conflict', e.data.current); } else { onState(e.offline ? 'Offline. Retrying…' : e.message); timer = setTimeout(go, 4000); }
    }
    busy = false;
    if (ok && pending !== null) await go();
  };
  const s = { set(v) { pending = v; onState('Unsaved'); clearTimeout(timer); timer = setTimeout(go, 600); }, flush: () => go(), leave: () => go({ keepalive: true }), resume() { stopped = false; go(); }, drop() { pending = null; stopped = false; clearTimeout(timer); } };
  savers.add(s);
  return s;
}
const savers = new Set();
addEventListener('pagehide', () => savers.forEach((s) => s.leave()));

// ---------- state ----------
const state = { me: null, meta: null, view: '', kind: '', topic: '' };
const topicName = (id) => state.meta.topics.find((t) => t.id === id)?.name || id;
const myTopics = () => [...state.me.prefs.learn || [], ...state.me.prefs.know || []];

// ---------- sign in ----------
function authView() {
  let mode = state.meta.signup ? 'signup' : 'login';
  const draw = () => {
    const err = h('p', { class: 'error', role: 'alert' });
    const user = h('input', { id: 'u', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: '40' });
    const pass = h('input', { id: 'p', type: 'password', autocomplete: mode === 'signup' ? 'new-password' : 'current-password', required: true, minlength: mode === 'signup' ? '8' : null });
    const btn = h('button', { class: 'primary' }, mode === 'signup' ? 'Create account' : 'Sign in');
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; err.textContent = '';
      try { state.me = await api('POST', mode, { username: user.value, password: pass.value }); start(); } catch (x) { err.textContent = x.message; btn.disabled = false; }
    } },
      h('label', { for: 'u' }, 'Username'), user, h('label', { for: 'p' }, 'Password'), pass, mode === 'signup' && h('p', { class: 'hint' }, 'At least 8 characters.'), err, btn,
      state.meta.signup && h('button', { type: 'button', class: 'link', onclick: () => { mode = mode === 'signup' ? 'login' : 'signup'; draw(); } }, mode === 'signup' ? 'I already have an account' : 'Create an account'));
    $('#root').replaceChildren(h('main', { class: 'auth' }, h('div', { class: 'brand' }, 'Dev Daily'), h('h1', {}, mode === 'signup' ? 'A tech feed that learns what you want to go deep on' : 'Welcome back'), form));
    user.focus();
  };
  draw();
}

// ---------- topic picker (first run and settings) ----------
function topicPicker(prefs) {
  const pick = new Map([...(prefs.know || []).map((t) => [t, 'know']), ...(prefs.learn || []).map((t) => [t, 'learn'])]);
  const el = h('div', { class: 'picker' });
  const LABEL = { know: 'know it', learn: 'learning' };
  const paint = () => {
    const groups = Map.groupBy ? Map.groupBy(state.meta.topics, (t) => t.group) : state.meta.topics.reduce((m, t) => m.set(t.group, [...(m.get(t.group) || []), t]), new Map());
    const focused = document.activeElement?.dataset?.t;
    el.replaceChildren(...[...groups].map(([g, ts]) => h('section', {}, h('h3', {}, g), h('div', { class: 'chips' }, ts.map((t) => {
      const s = pick.get(t.id);
      return h('button', { type: 'button', class: `chip ${s || ''}`, 'data-t': t.id, 'aria-label': `${t.name}: ${s ? LABEL[s] : 'not picked'}`, onclick: () => { if (!s) pick.set(t.id, 'know'); else if (s === 'know') pick.set(t.id, 'learn'); else pick.delete(t.id); paint(); } }, t.name, s && h('small', {}, LABEL[s]));
    })))));
    if (focused) $(`[data-t="${focused}"]`, el)?.focus();
  };
  paint();
  return { el, use(p) { pick.clear(); p.know.forEach((t) => pick.set(t, 'know')); p.learn.forEach((t) => pick.set(t, 'learn')); paint(); }, value: () => ({ know: [...pick].filter((x) => x[1] === 'know').map((x) => x[0]), learn: [...pick].filter((x) => x[1] === 'learn').map((x) => x[0]) }) };
}
function depthSlider(v) {
  const words = ['Quick reads', 'Mostly light', 'A mix', 'Mostly in depth', 'As deep as it goes'];
  const out = h('output', { for: 'depth' });
  const input = h('input', { id: 'depth', type: 'range', min: '0', max: '4', step: '1', value: String(Math.round((v ?? 0.75) * 4)), oninput: () => { out.textContent = words[input.value]; } });
  out.textContent = words[input.value];
  return { el: h('div', { class: 'depth-set' }, h('label', { for: 'depth' }, 'How deep should it go?'), input, out), value: () => input.value / 4 };
}
function onboarding() {
  const picker = topicPicker({}), depth = depthSlider();
  const btn = h('button', { class: 'primary', onclick: async () => {
    btn.disabled = true;
    try { state.me = await api('PUT', 'prefs', { ...picker.value(), depth: depth.value() }); start(); } catch (e) { toast(e.message); btn.disabled = false; }
  } }, 'Build my feed');
  $('#root').replaceChildren(h('main', { class: 'setup' }, h('h1', {}, 'What’s your background?'),
    h('p', {}, 'Tap a topic once if you know it, and twice if you’re learning it. In topics you know, beginner material is pushed down.'),
    h('div', { class: 'presets' }, h('span', {}, 'Start from'), state.meta.presets.map((p) => h('button', { class: 'chip', onclick: () => picker.use(p) }, p.name))),
    picker.el, depth.el, h('div', { class: 'stick' }, btn)));
}

// ---------- shell ----------
const NAV = [['feed', 'Feed'], ['reels', 'Reels'], ['deep', 'Deep dives'], ['saved', 'Saved'], ['notes', 'Notes'], ['you', 'You']];
let leave = () => {};
function start() {
  if (!state.me) return authView();
  if (!myTopics().length) return onboarding();
  $('#root').replaceChildren(h('div', { class: 'shell' },
    h('nav', { class: 'rail', 'aria-label': 'Main' }, h('a', { class: 'brand', href: '#feed' }, 'Dev Daily'), NAV.map(([id, name]) => h('a', { href: `#${id}`, 'data-nav': id }, icon(id), h('span', {}, name)))),
    h('main', { id: 'view', tabindex: '-1' }), scratchpad()));
  route();
}
function route() {
  if (!state.me || !$('#view')) return;
  const [view, arg] = location.hash.slice(1).split('/');
  const v = NAV.some((n) => n[0] === view) ? view : 'feed';
  leave(); leave = () => {};
  document.querySelectorAll('[data-nav]').forEach((a) => (a.dataset.nav === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  state.view = v;
  $('#view').className = `v-${v}`;
  document.title = `${NAV.find((n) => n[0] === v)[1]} · Dev Daily`;
  scrollTo(0, 0);
  ({ feed: feedView, reels: reelsView, deep: deepView, saved: savedView, notes: notesView, you: youView })[v]($('#view'), arg && decodeURIComponent(arg));
}
addEventListener('hashchange', route);

// ---------- items ----------
const event = (item, type) => api('POST', `items/${item.id}/event`, { type }).catch(() => {});
let away = null; // The article that was just opened, to tell a real read from a quick bounce.
document.addEventListener('visibilitychange', () => {
  if (!away) return;
  if (document.hidden) { away.left = Date.now(); return; }
  if (!away.left) return;
  const s = (Date.now() - away.left) / 1000, item = away.item;
  away = null;
  if (s > 45 && s < 7200) event(item, 'read'); else if (s < 6) event(item, 'bounce');
});
function opened(item, row) { row?.classList.add('opened'); event(item, 'open'); }
function play(item, row) {
  const d = $('#player'), began = Date.now();
  opened(item, row);
  d.replaceChildren(h('div', { class: `frame ${item.kind}` }, makePlayer(item)),
    h('div', { class: 'under' }, h('h2', {}, item.title), h('p', { class: 'meta' }, `${item.source} · ${ago(item.published)}`),
      h('div', { class: 'acts' }, saveBtn(item), h('button', { onclick: () => { d.close(); noteFor(item); } }, icon('notes'), 'Take notes'), h('a', { class: 'btn', href: item.url, target: '_blank', rel: 'noopener' }, icon('out'), 'YouTube'), h('button', { onclick: () => d.close() }, icon('close'), 'Close'))));
  d.onclose = () => { d.replaceChildren(); if (Date.now() - began > 6e4) event(item, 'read'); };
  d.onclick = (e) => { if (e.target === d) d.close(); };
  d.showModal();
}
function saveBtn(item) {
  const b = h('button', { onclick: attempt(async () => { await api('PUT', `items/${item.id}/saved`, { saved: !item.saved }); item.saved = !item.saved; paint(); if (state.view === 'saved' && !item.saved) toast('Removed from Saved.', 'Undo', () => b.click()); }) });
  const paint = () => { b.replaceChildren(icon('saved'), item.saved ? 'Saved' : 'Save'); b.setAttribute('aria-pressed', String(!!item.saved)); };
  paint();
  return b;
}
const noteFor = attempt(async (item) => { const n = await api('POST', 'notes', { itemId: item.id, title: item.title }); location.hash = `notes/${n.id}`; });
function gauge(d) {
  const n = Math.max(1, Math.round(d * 5));
  return h('span', { class: 'gauge', role: 'img', 'aria-label': `Depth ${n} of 5`, title: `Depth ${n} of 5` }, [1, 2, 3, 4, 5].map((k) => h('i', { class: k <= n ? 'on' : '' })));
}
const KIND = { article: 'Article', video: 'Video', reel: 'Reel', paper: 'Paper' };
function row(item, { feedback = true } = {}) {
  const el = h('article', { class: `row ${item.opened ? 'opened' : ''}`, 'data-id': String(item.id) });
  const playable = canPlay(item);
  const open = playable ? (e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); play(item, el); } : () => { away = { item }; opened(item, el); };
  const link = (cls, extra, ...kids) => h('a', { class: cls, href: item.url, target: '_blank', rel: 'noopener', onclick: open, onauxclick: (e) => { if (e.button === 1) opened(item, el); }, ...extra }, ...kids);
  const rate = (type, text) => attempt(async () => {
    await api('POST', `items/${item.id}/event`, { type });
    if (type === 'less') el.hidden = true;
    toast(text, 'Undo', attempt(async () => { await api('DELETE', `items/${item.id}/event`); el.hidden = false; }));
  });
  const img = item.image && h('img', { src: item.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e) => e.target.closest('.thumb').remove() });
  el.append(h('div', { class: 'text' },
    h('p', { class: 'meta' }, gauge(item.depth), [KIND[item.kind], item.source, ago(item.published), item.minutes ? `${item.minutes} min read` : ''].filter(Boolean).join(' · ')),
    h('h2', {}, link('', {}, item.title)),
    item.summary && h('p', { class: 'sum' }, item.summary),
    item.why && h('p', { class: 'why' }, h('mark', {}, item.why)),
    h('div', { class: 'acts' }, saveBtn(item), h('button', { onclick: () => noteFor(item) }, icon('notes'), 'Note'),
      feedback && h('button', { onclick: rate('more', 'You’ll see more like this.') }, icon('more'), 'More'), feedback && h('button', { onclick: rate('less', 'You’ll see less like this.') }, icon('less'), 'Less'),
      item.discuss && item.discuss !== item.url && h('a', { class: 'btn', href: item.discuss, target: '_blank', rel: 'noopener' }, 'Discussion'))),
  img && link('thumb', { tabindex: '-1', 'aria-hidden': 'true' }, img, playable && h('span', { class: 'playbadge' }, icon('play'))));
  return el;
}
const empty = (title, text, ...more) => h('div', { class: 'empty' }, h('h2', {}, title), h('p', {}, text), ...more);
const loading = () => h('div', { class: 'loading', 'aria-label': 'Loading' }, [1, 2, 3, 4].map(() => h('div', {})));

// ---------- feed ----------
function feedView(el) {
  const list = h('div', { class: 'list' }), end = h('div', { class: 'end' }), have = new Set();
  let cursor = null, busy = false, dead = false, run = 0, timer;
  const seen = new Set(), queue = new Set();
  const flush = () => { if (queue.size) { api('POST', 'seen', { ids: [...queue].slice(0, 200) }).catch(() => {}); queue.clear(); } };
  const watch = new IntersectionObserver((es) => es.forEach((e) => { const id = Number(e.target.dataset.id); if (e.isIntersecting && !seen.has(id)) { seen.add(id); queue.add(id); watch.unobserve(e.target); } }), { threshold: 0.6 });
  const ticker = setInterval(flush, 5000);
  const load = async (fresh) => {
    if (busy && !fresh) return;
    const mine = ++run; busy = true;
    if (fresh) { clearTimeout(timer); cursor = null; have.clear(); list.replaceChildren(loading()); end.textContent = ''; }
    try {
      const q = new URLSearchParams({ kind: state.kind, topic: state.topic, cursor: cursor || '' });
      const r = await api('GET', `feed?${q}`);
      if (dead || mine !== run) return;
      if (fresh) list.replaceChildren();
      for (const i of r.items) if (!have.has(i.id)) { have.add(i.id); const x = row(i); list.append(x); watch.observe(x); }
      cursor = r.cursor;
      if (!have.size) {
        list.replaceChildren(r.refreshing ? empty('Collecting your first items', 'Your sources are being read now. This page fills in by itself.') : empty('Nothing here yet', state.kind || state.topic ? 'No items match these filters right now.' : 'No source has returned anything. Check which ones work.', h('a', { class: 'btn', href: '#you' }, 'See sources')));
        if (r.refreshing) timer = setTimeout(() => load(true), 2500);
      } else end.textContent = cursor ? '' : 'That’s everything for now.';
    } catch (e) { if (!dead && mine === run) { if (fresh) list.replaceChildren(empty('Couldn’t load your feed', e.message, h('button', { onclick: () => load(true) }, 'Try again'))); else toast(e.message); } } finally { if (mine === run) busy = false; }
    if (!dead && cursor && end.getBoundingClientRect().top < innerHeight + 600) load();
  };
  const more = new IntersectionObserver((es) => { if (es[0].isIntersecting && cursor) load(); }, { rootMargin: '600px' });
  const kinds = [['', 'All'], ['article', 'Articles'], ['video', 'Videos'], ['paper', 'Papers']];
  const bar = h('div', { class: 'filters' });
  const paint = () => bar.replaceChildren(
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Kind' }, kinds.map(([k, n]) => h('button', { 'aria-pressed': String(state.kind === k), onclick: () => { state.kind = k; paint(); load(true); } }, n))),
    h('select', { 'aria-label': 'Topic', onchange: (e) => { state.topic = e.target.value; load(true); } }, h('option', { value: '' }, 'All topics'), h('optgroup', { label: 'Yours' }, myTopics().map((t) => h('option', { value: t }, topicName(t)))), h('optgroup', { label: 'Others' }, state.meta.topics.filter((t) => !myTopics().includes(t.id)).map((t) => h('option', { value: t.id }, t.name)))),
    h('button', { class: 'icon', 'aria-label': 'Check for new items', title: 'Check for new items', onclick: attempt(async (e) => { const b = e.currentTarget; b.classList.add('spin'); b.disabled = true; try { flush(); const r = await api('POST', 'refresh'); toast(r.added ? `${r.added} new items.` : 'Nothing new yet.'); if (!dead) load(true); } finally { b.classList.remove('spin'); b.disabled = false; } }) }, icon('refresh')));
  paint();
  $('select', bar).value = state.topic;
  el.replaceChildren(h('h1', { class: 'sr' }, 'Feed'), bar, list, end);
  more.observe(end);
  load(true);
  leave = () => { dead = true; clearInterval(ticker); clearTimeout(timer); flush(); watch.disconnect(); more.disconnect(); };
}

// ---------- reels ----------
function reelsView(el) {
  let items = [], at = 0, cursor = null, dead = false, began = 0, moving = 0;
  const stage = h('div', { class: 'reel' });
  const finish = () => { const i = items[at]; if (i && began) { const s = (Date.now() - began) / 1000; if (s > 20) event(i, 'read'); else if (s < 3) event(i, 'bounce'); } began = 0; };
  const fetchMore = async () => { const r = await api('GET', `feed?kind=reel&cursor=${cursor || ''}`); const ids = new Set(items.map((i) => i.id)); items.push(...r.items.filter((i) => !ids.has(i.id))); cursor = r.cursor; return r; };
  const go = (d) => {
    if (dead || Date.now() - moving < 350 || !items[at + d]) return;
    moving = Date.now(); finish(); at += d; show(true);
    if (at > items.length - 5 && cursor) fetchMore().catch(() => {});
  };
  const show = (autoplay) => {
    const i = items[at]; began = Date.now(); event(i, 'open');
    stage.replaceChildren(h('div', { class: 'phone' }, makePlayer(i, { autoplay, loop: true })),
      h('div', { class: 'side' }, h('p', { class: 'meta' }, `${i.source} · ${ago(i.published)}`), h('h2', {}, i.title), i.why && h('p', { class: 'why' }, h('mark', {}, i.why)),
        h('div', { class: 'acts' }, saveBtn(i), h('button', { onclick: () => noteFor(i) }, icon('notes'), 'Note'), h('button', { onclick: () => { event(i, 'more'); toast('You’ll see more like this.'); } }, icon('more'), 'More'), h('button', { onclick: () => { event(i, 'less'); began = 0; toast('You’ll see less like this.'); go(1); } }, icon('less'), 'Less')),
        h('div', { class: 'step' }, h('button', { disabled: at === 0, onclick: () => go(-1) }, icon('up'), 'Previous'), h('button', { class: 'primary', disabled: at >= items.length - 1, onclick: () => go(1) }, icon('down'), 'Next'))));
  };
  const key = (e) => { if (e.target.closest?.('input,textarea,select')) return; const d = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[e.key]; if (d) { e.preventDefault(); go(d); } };
  const wheel = (e) => { if (Math.abs(e.deltaY) > 25) go(Math.sign(e.deltaY)); };
  let y0 = 0;
  stage.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', (e) => { const d = y0 - e.changedTouches[0].clientY; if (Math.abs(d) > 50) go(Math.sign(d)); });
  stage.addEventListener('wheel', wheel, { passive: true });
  addEventListener('keydown', key);
  leave = () => { dead = true; clearTimeout(timer); finish(); removeEventListener('keydown', key); };
  let timer;
  el.replaceChildren(h('h1', { class: 'sr' }, 'Reels'), stage);
  const first = async () => {
    try {
      const r = await fetchMore(); if (dead) return;
      if (items.length) return show(true);
      stage.replaceChildren(r.refreshing ? empty('Collecting reels', 'This page fills in by itself.') : empty('No reels right now', 'New ones appear when your channels post Shorts. Add a YouTube channel to get more.', h('a', { class: 'btn', href: '#you' }, 'Add a channel')));
      if (r.refreshing) timer = setTimeout(first, 2500);
    } catch (e) { if (!dead) stage.replaceChildren(empty('Couldn’t load reels', e.message)); }
  };
  first();
}

// ---------- deep dives ----------
function deepView(el, arg) {
  const topic = state.meta.topics.some((t) => t.id === arg) ? arg : myTopics()[0];
  const body = h('div', {}, loading()), mine = myTopics();
  let dead = false; leave = () => { dead = true; };
  el.replaceChildren(h('h1', {}, topicName(topic)), h('p', { class: 'lead' }, 'The best of this topic from all time, ordered from the idea to the internals.'),
    h('div', { class: 'chips' }, mine.map((t) => h('a', { class: `chip ${t === topic ? 'know' : ''}`, href: `#deep/${t}`, 'aria-current': t === topic ? 'true' : null }, topicName(t))),
      h('select', { 'aria-label': 'Another topic', onchange: (e) => { location.hash = `deep/${e.target.value}`; } }, h('option', { value: '' }, 'Another topic'), state.meta.topics.filter((t) => !mine.includes(t.id)).map((t) => h('option', { value: t.id }, t.name)))), body);
  api('GET', `deep?topic=${topic}`).then((r) => {
    if (dead) return;
    const some = r.stages.filter((s) => s.items.length);
    body.replaceChildren(r.error ? h('p', { class: 'error' }, `Couldn’t load the all-time favourites: ${r.error}`) : '', ...(some.length ? some.map((s) => h('section', { class: 'stage' }, h('h2', { class: 'stage-name' }, s.name), h('div', { class: 'list' }, s.items.map((i) => row(i, { feedback: false }))))) : [empty('Nothing on this topic yet', 'Try again after the next refresh.')]));
  }, (e) => { if (!dead) body.replaceChildren(empty('Couldn’t load this topic', e.message)); });
}

function savedView(el) {
  const body = h('div', {}, loading()); let dead = false; leave = () => { dead = true; };
  el.replaceChildren(h('h1', {}, 'Saved'), body);
  api('GET', 'saved').then((r) => { if (!dead) body.replaceChildren(r.items.length ? h('div', { class: 'list' }, r.items.map((i) => row(i, { feedback: false }))) : empty('Nothing saved yet', 'Save an item in your feed to keep it here.')); }, (e) => { if (!dead) body.replaceChildren(empty('Couldn’t load saved items', e.message)); });
}

// ---------- notes ----------
function notesView(el, arg) {
  let notes = [], cur = null, saver = null, dead = false;
  const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', oninput: () => paintList() });
  const list = h('div', { class: 'note-list' }), editor = h('div', { class: 'editor' });
  const wrap = h('div', { class: 'notes' }, h('div', { class: 'note-side' }, h('div', { class: 'note-bar' }, search, h('button', { class: 'primary', onclick: attempt(async () => add(await api('POST', 'notes', {}))) }, icon('plus'), 'New')), list, h('button', { class: 'link export', onclick: exportAll }, 'Export all as Markdown')), editor);
  el.replaceChildren(h('h1', { class: 'sr' }, 'Notes'), wrap);
  const sort = () => notes.sort((a, b) => b.pinned - a.pinned || b.updated - a.updated);
  const add = (n) => { search.value = ''; notes.unshift(n); select(n); };
  function paintList() {
    sort();
    const q = search.value.trim().toLowerCase(), show = notes.filter((n) => !q || `${n.title} ${n.body} ${n.item?.title || ''}`.toLowerCase().includes(q));
    list.replaceChildren(...(show.length ? show.map((n) => h('button', { class: 'note-item', 'aria-current': n === cur ? 'true' : null, onclick: () => select(n) }, h('strong', {}, n.pinned && icon('pin'), n.title || n.body.split('\n')[0].slice(0, 60) || 'Untitled note'), h('span', {}, `${ago(n.updated)}${n.body ? ` · ${n.body.replace(/\s+/g, ' ').slice(0, 70)}` : ''}`))) : [h('p', { class: 'hint' }, q ? 'No notes match.' : 'No notes yet. Start one here, or press Note on anything in your feed.')]));
  }
  function closeNote() { saver?.flush(); cur = null; wrap.classList.remove('open'); editor.replaceChildren(h('p', { class: 'hint pick' }, 'Pick a note, or start a new one.')); history.replaceState(null, '', '#notes'); paintList(); }
  function select(n) {
    saver?.flush(); cur = n;
    history.replaceState(null, '', `#notes/${n.id}`);
    const status = h('span', { class: 'status', role: 'status' });
    const title = h('input', { class: 'note-title', placeholder: 'Title', 'aria-label': 'Title', maxlength: '300', value: n.title });
    const body = h('textarea', { class: 'note-body', placeholder: 'Write here. It saves by itself.', 'aria-label': 'Note', value: n.body });
    const sv = saver = autosave(async (v, opts) => { const r = await api('PUT', `notes/${n.id}`, { ...v, rev: n.rev }, opts); n.rev = r.rev; n.updated = r.updated; if (!dead) paintList(); }, (s, current) => {
      if (s !== 'conflict') { status.textContent = s; return; }
      status.replaceChildren('This note was changed in another tab.', h('button', { onclick: () => { n.rev = current.rev; sv.resume(); } }, 'Keep this version'), h('button', { onclick: () => { sv.drop(); Object.assign(n, current); select(n); } }, 'Load the other'));
    });
    const change = () => { n.title = title.value; n.body = body.value; sv.set({ title: n.title, body: n.body }); };
    title.addEventListener('input', change); body.addEventListener('input', change);
    const pin = h('button', { 'aria-pressed': String(n.pinned), onclick: attempt(async () => { await sv.flush(); const r = await api('PUT', `notes/${n.id}`, { rev: n.rev, pinned: !n.pinned }); n.rev = r.rev; n.pinned = r.pinned; pin.setAttribute('aria-pressed', String(n.pinned)); paintList(); }) }, icon('pin'), 'Pin');
    editor.replaceChildren(h('div', { class: 'ed-bar' }, h('button', { class: 'back', onclick: closeNote }, icon('back'), 'Notes'), status, pin, h('button', { onclick: attempt(async () => {
      await sv.flush(); await api('DELETE', `notes/${n.id}`); notes = notes.filter((x) => x !== n); if (cur === n) closeNote(); else paintList();
      toast('Note deleted.', 'Undo', attempt(async () => { const r = await api('POST', `notes/${n.id}/restore`); if (dead) return; add(r); }));
    }) }, icon('bin'), 'Delete')), title, n.item && h('a', { class: 'about', href: n.item.url, target: '_blank', rel: 'noopener' }, icon('out'), n.item.title), body);
    wrap.classList.add('open'); paintList();
    (n.title ? body : title).focus({ preventScroll: true });
  }
  function exportAll() {
    if (!notes.length) return toast('There are no notes to export.');
    const text = notes.map((n) => `# ${n.title || 'Untitled note'}\n\n${n.item ? `Source: [${n.item.title}](${n.item.url})\n\n` : ''}${n.body}\n`).join('\n---\n\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: 'dev-daily-notes.md' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  leave = () => { dead = true; saver?.flush(); };
  api('GET', 'notes').then((r) => { if (dead) return; notes = r.notes; const n = notes.find((x) => String(x.id) === arg); if (n) select(n); else closeNote(); }, (e) => { if (!dead) list.replaceChildren(h('p', { class: 'error' }, e.message)); });
}

// ---------- scratchpad ----------
function scratchpad() {
  let rev = 0;
  const status = h('span', { class: 'status', role: 'status' });
  const area = h('textarea', { placeholder: 'Jot anything down. It stays here on every page.', 'aria-label': 'Scratchpad', disabled: true });
  const saver = autosave(async (v, opts) => { rev = (await api('PUT', 'scratch', { body: v, rev }, opts)).rev; }, (s, current) => {
    if (s !== 'conflict') { status.textContent = s; return; }
    status.replaceChildren('Changed in another tab.', h('button', { onclick: () => { rev = current.rev; saver.resume(); } }, 'Keep this'), h('button', { onclick: () => { saver.drop(); rev = current.rev; area.value = current.body; status.textContent = ''; } }, 'Load other'));
  });
  area.addEventListener('input', () => saver.set(area.value));
  const load = () => api('GET', 'scratch').then((s) => { rev = s.rev; area.value = s.body; area.disabled = false; }, (e) => { status.replaceChildren(e.message, h('button', { onclick: load }, 'Try again')); });
  load();
  const toNote = attempt(async () => {
    const text = area.value.trim();
    if (!text) return toast('The scratchpad is empty.');
    const [first, ...rest] = text.split('\n'), short = first.length <= 80;
    const n = await api('POST', 'notes', { title: short ? first : '', body: short ? rest.join('\n').trim() : text });
    area.value = ''; saver.set(''); set(false);
    if (location.hash === `#notes/${n.id}`) route(); else location.hash = `notes/${n.id}`;
  });
  const el = h('aside', { class: 'pad', 'aria-label': 'Scratchpad' }, h('header', {}, h('h2', {}, 'Scratchpad'), status, h('button', { class: 'icon', 'aria-label': 'Close scratchpad', onclick: () => set(false) }, icon('close'))), area, h('footer', {}, h('button', { onclick: toNote }, icon('notes'), 'Turn into a note')));
  const tab = h('button', { class: 'pad-tab', onclick: () => set(true) }, icon('pad'), 'Scratchpad');
  const wrap = h('div', { class: 'pad-wrap' }, tab, el);
  const set = (on) => { wrap.classList.toggle('open', on); el.inert = !on; if (innerWidth >= 1180) store.set('pad', on); if (on && innerWidth < 1180) area.focus(); };
  const on = innerWidth >= 1180 && store.get('pad', true);
  wrap.classList.toggle('open', on); el.inert = !on;
  return wrap;
}

// ---------- you: background, what it learned, sources ----------
function youView(el) {
  let dead = false; leave = () => { dead = true; };
  const picker = topicPicker(state.me.prefs), depth = depthSlider(state.me.prefs.depth);
  const learned = h('div'), sources = h('div');
  const save = h('button', { class: 'primary', onclick: attempt(async () => { state.me = await api('PUT', 'prefs', { ...picker.value(), depth: depth.value() }); toast('Saved. Your feed uses this now.'); }) }, 'Save background');
  const paintLearned = attempt(async () => {
    const p = await api('GET', 'profile'); if (dead) return;
    learned.replaceChildren(p.topics.length ? h('ul', { class: 'learned' }, p.topics.slice(0, 12).map((t) => h('li', { class: t.v < 0 ? 'neg' : '' }, h('span', {}, t.name), h('div', { class: 'bar', role: 'img', 'aria-label': `${t.v < 0 ? 'Less' : 'More'}, ${Math.round(Math.abs(t.v) * 100)}%` }, h('i', { style: `width:${Math.max(3, Math.abs(t.v) * 100)}%` })), h('small', {}, t.v < 0 ? 'less' : 'more')))) : h('p', { class: 'hint' }, 'Nothing yet. Open, save and rate a few items and this fills in.'),
      p.words.length ? h('p', { class: 'hint' }, `Words it noticed: ${p.words.join(', ')}.`) : '',
      p.events ? h('button', { onclick: attempt(async () => { if (!confirmTwice(learned)) return; await api('DELETE', 'profile'); toast('Forgotten. Your background is unchanged.'); paintLearned(); }), class: 'forget' }, 'Forget what it learned') : '');
  });
  const paintSources = attempt(async () => {
    const r = await api('GET', 'sources'); if (dead) return;
    sources.replaceChildren(h('ul', { class: 'sources' }, r.sources.map((s) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: !s.muted, onchange: attempt(async (e) => { await api('PUT', `sources/${s.id}`, { muted: !e.target.checked }); }) }), h('span', {}, s.title)),
      h('small', { class: s.error ? 'bad' : '' }, s.error || (s.fetched ? `${s.n} items` : 'Not read yet')), s.mine ? h('button', { class: 'icon', 'aria-label': `Remove ${s.title}`, onclick: attempt(async () => { await api('DELETE', `sources/${s.id}`); paintSources(); }) }, icon('bin')) : ''))));
  });
  const url = h('input', { type: 'text', inputmode: 'url', placeholder: 'Blog, feed or YouTube channel address', 'aria-label': 'Address', required: true });
  const err = h('p', { class: 'error', role: 'alert' });
  const addBtn = h('button', { class: 'primary' }, 'Add');
  el.replaceChildren(h('h1', {}, 'You'),
    h('section', {}, h('h2', {}, 'Your background'), h('p', { class: 'hint' }, 'Tap once if you know it, and twice if you’re learning it.'), picker.el, depth.el, save),
    h('section', {}, h('h2', {}, 'What it learned from you'), learned),
    h('section', {}, h('h2', {}, 'Sources'), h('form', { class: 'add', onsubmit: async (e) => { e.preventDefault(); err.textContent = ''; addBtn.disabled = true; try { const s = await api('POST', 'sources', { url: url.value }); url.value = ''; toast(`Added ${s.title}.`); paintSources(); } catch (x) { err.textContent = x.message; } addBtn.disabled = false; } }, url, addBtn), err, sources),
    h('section', {}, h('h2', {}, 'Account'), h('p', { class: 'hint' }, `Signed in as ${state.me.username}.`), h('button', { onclick: attempt(async () => { await Promise.all([...savers].map((s) => s.flush())); await api('POST', 'logout'); savers.clear(); leave(); leave = () => {}; state.me = null; location.hash = ''; state.meta = await api('GET', 'meta'); authView(); }) }, 'Sign out')));
  paintLearned(); paintSources();
}
function confirmTwice(el) {
  const b = $('.forget', el);
  if (b.dataset.sure) return true;
  b.dataset.sure = '1'; b.textContent = 'Press again to forget everything';
  setTimeout(() => { delete b.dataset.sure; b.textContent = 'Forget what it learned'; }, 4000);
  return false;
}

// ---------- go ----------
try {
  state.meta = await api('GET', 'meta');
  state.me = await api('GET', 'me').catch((e) => { if (e.status === 401) return null; throw e; });
  start();
} catch (e) { $('#root').replaceChildren(empty('Dev Daily didn’t start', e.message)); }
