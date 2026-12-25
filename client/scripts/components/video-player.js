// Video players. Each provider says whether it can play an item and builds the element that plays it.
// Options: autoplay, loop, and remote, which lets the page pause and play the video.
// To add your own player later, give items a `mediaUrl` on the server and extend the `file` provider.
const providers = [
  {
    name: 'file',
    can: (item) => !!item.mediaUrl,
    make(item, { autoplay, loop }) {
      const v = document.createElement('video');
      Object.assign(v, { src: item.mediaUrl, controls: true, autoplay, loop: !!loop, playsInline: true, poster: item.image || '' });
      return v;
    },
  },
  {
    name: 'youtube',
    can: (item) => !!item.videoId,
    make(item, { autoplay, loop, remote }) {
      const f = document.createElement('iframe');
      const q = new URLSearchParams({ autoplay: autoplay ? 1 : 0, rel: 0, playsinline: 1, ...(loop && { loop: 1, playlist: item.videoId }), ...(remote && { enablejsapi: 1, origin: location.origin }) });
      f.src = `https://www.youtube-nocookie.com/embed/${item.videoId}?${q}`;
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      f.title = item.title;
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      return f;
    },
  },
];
export const canPlay = (item) => providers.some((p) => p.can(item));
export const createPlayer = (item, opts = {}) => providers.find((p) => p.can(item)).make(item, { autoplay: true, ...opts });
