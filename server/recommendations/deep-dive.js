// Builds the reading path for one topic: the best items of all time, from introductions to internals.
import { withoutRepeats } from './without-repeats.js';

const STAGES = [
  { name: 'Get the idea', from: 0, to: 0.6, size: 5 },
  { name: 'Work through it', from: 0.6, to: 0.8, size: 8 },
  { name: 'Go all the way down', from: 0.8, to: 1.01, size: 8 },
];
const MOST_FROM_ONE_PLACE = 2;

export function buildDeepDive(items, topic) {
  const worth = (i) => 0.45 * Math.min(1, Math.log1p(i.points) / Math.log(i.videoId ? 3e6 : 1500)) + 0.3 * i.topics[topic] + 0.25 * i.depth;
  const best = withoutRepeats(items.filter((i) => i.topics[topic] >= 0.5).sort((a, b) => worth(b) - worth(a)));
  return STAGES.map(({ name, from, to, size }) => {
    const fromPlace = {};
    return { name, items: best.filter((i) => i.depth >= from && i.depth < to).filter((i) => {
      const place = i.videoId ? `channel ${i.sources[0]}` : new URL(i.url).hostname;
      fromPlace[place] = (fromPlace[place] || 0) + 1;
      return fromPlace[place] <= MOST_FROM_ONE_PLACE;
    }).slice(0, size) };
  });
}
