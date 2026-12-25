// Plays one reel. A clear cover lies over the video, because a video from another site would otherwise keep
// every swipe and scroll for itself. A tap on the cover pauses or plays.
import { h, icon } from '../page-helpers.js';
import { createPlayer } from './video-player.js';

const PLAYING = 1, PAUSED = 2, BUFFERING = 3;
const TIME_TO_START = 3000;

/** Returns {element, togglePlay, remove}. */
export function createReelPlayer(reel) {
  const player = createPlayer(reel, { loop: true, remote: true });
  const badge = h('span', { class: 'play-badge', hidden: true }, icon('play'));
  const cover = h('div', { class: 'reel-cover', onclick: () => togglePlay() });
  const element = h('div', { class: 'reel-player' }, player, cover, badge);
  let playing = null;

  const isYouTube = player.tagName === 'IFRAME';
  const site = isYouTube && new URL(player.src).origin;
  const send = (message) => player.contentWindow?.postMessage(JSON.stringify(message), site);

  function show(isPlaying) {
    playing = isPlaying;
    badge.hidden = isPlaying;
    if (isPlaying) cover.hidden = false;
  }
  function togglePlay() {
    // Without word from the player, the only thing that helps is to let the next tap reach it.
    if (playing === null) { cover.hidden = true; return; }
    if (isYouTube) send({ event: 'command', func: playing ? 'pauseVideo' : 'playVideo', args: [] });
    else if (playing) player.pause(); else player.play().catch(() => {});
  }
  const onMessage = (e) => {
    if (e.source !== player.contentWindow || e.origin !== site) return;
    let state;
    try { state = JSON.parse(e.data).info?.playerState; } catch { return; }
    if (state === PLAYING || state === BUFFERING) show(true); else if (state === PAUSED) show(false);
  };
  if (isYouTube) {
    addEventListener('message', onMessage);
    player.addEventListener('load', () => send({ event: 'listening', id: reel.videoId, channel: 'widget' }));
  } else {
    player.addEventListener('play', () => show(true));
    player.addEventListener('pause', () => show(false));
  }
  // Some browsers don't let a video start by itself. Then the first tap has to reach the player.
  const startTimer = setTimeout(() => { if (playing === null) cover.hidden = true; }, TIME_TO_START);

  return { element, togglePlay, remove() { clearTimeout(startTimer); removeEventListener('message', onMessage); element.remove(); } };
}
