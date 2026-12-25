// Downloads feeds. People can add any feed address, so this refuses addresses inside the local network.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) blocked.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) blocked.addSubnet(a, n, 'ipv6');
export const isPrivate = (ip) => {
  const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (v4) return blocked.check(v4, 'ipv4');
  return /^::ffff:/i.test(ip) || blocked.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
};

const viaProxy = !!(process.env.NODE_USE_ENV_PROXY && (process.env.HTTPS_PROXY || process.env.https_proxy));
async function check(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https addresses work.');
  if (u.port && !['80', '443'].includes(u.port)) throw new Error('That address uses a port that is not allowed.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) throw new Error('That address is not public.');
  if (isIP(host) ? isPrivate(host) : false) throw new Error('That address is not public.');
  if (!isIP(host) && !viaProxy) {
    const found = await lookup(host, { all: true }).catch(() => { throw new Error(`Could not find ${host}.`); });
    if (found.some((r) => isPrivate(r.address))) throw new Error('That address is not public.');
  }
}

const MAX = 8 * 1024 * 1024;
/** Downloads a page as text. With `upTo`, it stops after that many bytes instead of failing on a large page. */
export async function downloadPage(url, { upTo = 0 } = {}, tries = 0) {
  await check(url);
  let r;
  try {
    r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'dev-daily/0.1 (feed reader)', accept: 'application/rss+xml, application/atom+xml, application/json, text/html;q=0.8, */*;q=0.5' } });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'The site took too long to answer.' : `Could not connect (${e.cause?.code || e.cause?.message || e.message}).`);
  }
  if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
    await r.body?.cancel();
    if (tries >= 5) throw new Error('The site redirected too many times.');
    return downloadPage(new URL(r.headers.get('location'), url).href, { upTo }, tries + 1);
  }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`The site answered with status ${r.status}.`); }
  const chunks = [];
  let size = 0;
  for await (const c of r.body) {
    size += c.length;
    if (size > MAX) throw new Error('The feed is too large.');
    chunks.push(c);
    if (upTo && size >= upTo) break;
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
