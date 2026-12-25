// Decides whether a story from a general news site is about tech, and leaves out shopping and old articles.
import { detectTopics } from '../recommendations/detect-topics.js';

const words = (list) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
// One of these is enough.
const CLEAR = words(['ai', 'a\\.i\\.', 'artificial intelligence', 'chatbots?', 'software', 'open[- ]source', 'open[- ]weights?', 'developers?', 'programmers?', 'programming', 'coding', 'source code', 'cyber\\w*', 'hack(?:ed|ers?|ing)', 'data breach\\w*', 'ransomware', 'spyware', 'backdoor\\w*', 'phishing', 'botnets?',
  'robots?', 'robotics', 'robotaxis?', 'humanoids?', 'self-driving', 'autonomous vehicles?', 'drones?', 'quantum', 'qubits?', 'semiconductors?', 'chipmakers?', 'gpus?', 'cpus?', 'data ?cent(?:er|re)s?', 'smart glasses', 'smartphones?', 'smartwatch\\w*', 'headsets?', 'virtual reality', 'augmented reality',
  'iphones?', 'ipads?', 'macbooks?', 'macos', 'ios', 'android', 'windows \\d+', 'linux', 'ubuntu', 'debian', 'chrome', 'chromium', 'firefox', 'starship', 'spacex', 'starlink', 'satellites?', 'brain[- ]computer', 'neural', 'crypto(?:currency)?', 'bitcoin', 'blockchain', 'age verification', 'net neutrality', 'web browser', 'operating system', 'tech giants?', 'big tech', 'github', 'gitlab', 'nvidia', 'tsmc', 'openai', 'anthropic', 'raspberry pi', 'arduino', 'esp32\\S*', 'usb(?:-c)?', 'wi-?fi', 'bluetooth', '[56]g']);
// Two different ones are needed, because each is also used outside tech.
const HINTS = words(['apple', 'google', 'microsoft', 'meta', 'amazon', 'intel', 'amd', 'arm', 'samsung', 'tesla', 'waymo', 'oracle', 'ibm', 'facebook', 'instagram', 'whatsapp', 'tiktok', 'youtube', 'reddit', 'twitter', 'x', 'uber', 'cloudflare', 'signal', 'telegram', 'apps?', 'app store', 'computers?', 'computing', 'laptops?', 'phones?', 'internet', 'online', 'web', 'websites?', 'browsers?', 'chips?', 'models?', 'algorithms?', 'privacy', 'surveillance', 'startups?', 'tech', 'technology', 'digital', 'devices?', 'wearables?', 'glasses', 'batter(?:y|ies)', 'fusion', 'rockets?', 'launch(?:es|ed)?', 'encrypted', 'updates?', 'servers?', 'cloud', 'platforms?', 'patents?', 'antitrust', 'engineers?', 'research(?:ers)?', 'driver', 'desktop', 'bug', 'outage', 'api', 'code', 'security']);
const NOT_NEWS = /(?<![\p{L}])(\$\d+ off|deals?|coupons?|promo codes?|gift guides?|gift ideas|on sale|black friday|cyber monday|prime day|discount|hints(?:,| and) answers|how to watch|best .{2,50} (?:to buy|you can buy|for 20\d\d|of 20\d\d|\(20\d\d\)))(?![\p{L}])/iu;
const UNWANTED = /(?<![\p{L}])(nsfw|uncensored|18\+|porn\w*|jailbreak\w*|cracked|casino|betting)(?![\p{L}])/iu;

const distinct = (text, re) => new Set((text.match(re) || []).map((w) => w.toLowerCase())).size;

// Test versions, such as 27.0.0-alpha.0.
const TEST_VERSION = /\d[.\d]*-?(?:alpha|beta|rc|nightly|canary|snapshot)[.\d]*(?![\p{L}])/iu;

/** Shopping pages, puzzles and articles from earlier years. Link sites mark those with the year at the end. */
export function isNotNews(title, now = Date.now()) {
  const year = Number(title.match(/\((\d{4})\)\s*(?:\[\w+\])?$/)?.[1]);
  return NOT_NEWS.test(title) || TEST_VERSION.test(title) || (year > 1900 && year < new Date(now).getUTCFullYear());
}
export const isUnwantedProject = (text) => UNWANTED.test(text);

export function isAboutTech(title, summary = '', tags = []) {
  if (Object.keys(detectTopics(title)).length) return true;
  const opening = summary.slice(0, 300), labels = tags.join(' , ');
  const score = distinct(title, CLEAR) + 0.5 * distinct(title, HINTS) + 0.5 * Math.min(2, distinct(opening, CLEAR)) + 0.5 * Math.min(2, distinct(labels, CLEAR));
  return score >= 1;
}
