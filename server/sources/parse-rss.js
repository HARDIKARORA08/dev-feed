// A small, tolerant RSS / Atom / RDF reader. It covers what feeds use in practice, including CDATA,
// namespaced tags and YouTube's media: fields.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©', times: '×', middot: '·' };
export function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}
const unwrap = (s) => {
  if (!s.includes('<![CDATA[')) return decode(s);
  let out = '', i = 0;
  for (;;) {
    const a = s.indexOf('<![CDATA[', i);
    if (a < 0) return out + decode(s.slice(i));
    const b = s.indexOf(']]>', a);
    out += decode(s.slice(i, a)) + s.slice(a + 9, b < 0 ? undefined : b);
    if (b < 0) return out;
    i = b + 3;
  }
};
export function stripHtml(html) {
  return decode(html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1].toLowerCase(), decode(m[2] ?? m[3])]));
const tag = (xml, ...names) => {
  for (const n of names) {
    const m = xml.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}\\s*>`, 'i'));
    if (m && m[1].trim()) return unwrap(m[1]).trim();
  }
  return '';
};
const all = (xml, n) => [...xml.matchAll(new RegExp(`<${n}((?:\\s[^>]*?)?)(?:/>|>([\\s\\S]*?)</${n}\\s*>)`, 'gi'))].map((m) => ({ a: attrs(m[1] || ''), text: unwrap(m[2] || '').trim() }));

export const safeUrl = (u, base) => {
  if (!u) return '';
  try {
    const x = new URL(u, base);
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
  } catch { return ''; }
};

export function parseFeed(xml, base) {
  if (!/<(rss|feed|rdf:RDF)\b/i.test(xml.slice(0, 4000))) throw new Error('That page is not an RSS or Atom feed.');
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/gi)].map((m) => m[2]);
  const head = xml.slice(0, xml.search(/<(item|entry)[\s>]/i) >>> 0);
  const items = [];
  for (const b of blocks) {
    const links = all(b, 'link');
    const link = links.find((l) => l.a.href && (!l.a.rel || l.a.rel === 'alternate'))?.a.href || links.find((l) => l.text)?.text || tag(b, 'guid', 'id');
    const url = safeUrl(link, base);
    const title = stripHtml(tag(b, 'title'));
    if (!url || !title) continue;
    const html = tag(b, 'content:encoded', 'content') || '';
    const desc = tag(b, 'description', 'summary', 'media:description') || html;
    const body = stripHtml(html || desc);
    const when = Date.parse(tag(b, 'published', 'pubDate', 'dc:date', 'updated'));
    const thumb = all(b, 'media:thumbnail')[0]?.a.url || all(b, 'media:content').find((m) => /image/.test(m.a.type || m.a.medium || ''))?.a.url
      || all(b, 'enclosure').find((m) => /^image/.test(m.a.type || ''))?.a.url || (html || desc).match(/<img[^>]+src=["']([^"']+)/i)?.[1] || '';
    items.push({
      url, title,
      summary: stripHtml(desc).slice(0, 600),
      words: html ? body.split(' ').length : 0,
      author: stripHtml(tag(b, 'dc:creator', 'name', 'author')).slice(0, 120),
      published: Number.isFinite(when) ? when : 0,
      image: safeUrl(decode(thumb), base).replace(/^http:/, 'https:'),
      tags: all(b, 'category').map((c) => c.a.term || c.text).filter(Boolean).slice(0, 12),
      points: Number(all(b, 'media:statistics')[0]?.a.views) || 0,
      videoId: tag(b, 'yt:videoId'),
    });
  }
  return { title: stripHtml(tag(head, 'title')).slice(0, 120), items };
}

/** Finds the feed that an ordinary web page links to. */
export function findFeedLink(html, base) {
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    if (/alternate/i.test(a.rel || '') && /(rss|atom)\+xml/i.test(a.type || '')) return safeUrl(a.href, base);
  }
  return '';
}

/** Finds the picture that a page offers for link previews. */
export function findCoverImage(html, base) {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    if (/^(og:image(:secure_url|:url)?|twitter:image(:src)?)$/i.test(a.property || a.name || '') && a.content) return safeUrl(a.content, base).replace(/^http:/, 'https:');
  }
  return '';
}
