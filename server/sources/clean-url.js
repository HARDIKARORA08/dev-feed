/** Gives every form of the same address one spelling. */
export function cleanUrl(url) {
  const u = new URL(url);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|source$|mc_)/i.test(k)) u.searchParams.delete(k);
  if (/^(www\.|m\.)?youtube\.com$/.test(u.hostname) && u.pathname === '/watch') return `https://www.youtube.com/watch?v=${u.searchParams.get('v')}`;
  return u.href.replace(/\/$/, '');
}
