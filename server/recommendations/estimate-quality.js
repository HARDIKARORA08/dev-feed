// Estimates how good an item is, from 0 to 1, before asking whether it fits one person.
// Items below MIN_QUALITY stay out of the main feed. They still show under their own filter and in searches by topic.
export const MIN_QUALITY = 0.42;

// Where a number lies between a low and a high mark on a logarithmic scale, from 0 to 1.
const between = (n, low, high) => Math.max(0, Math.min(1, Math.log(Math.max(n, 1) / low) / Math.log(high / low)));

/** points: votes on a link site, reactions on DEV. The collection brings its own estimate. */
export function estimateQuality(source, points = 0) {
  if (source.owner) return 0.75; // Someone chose this source themselves.
  // A search brings in stories with votes, and papers without any.
  if (source.type.startsWith('hn') || (source.type === 'search' && points)) return 0.3 + 0.6 * between(points, 25, 1200);
  // Anyone can post on DEV and arXiv, so an item there has to earn its place.
  if (source.type === 'devto') return 0.1 + 0.6 * between(points, 5, 500);
  if (source.type === 'arxiv' || source.type === 'search') return 0.25;
  // News is judged on its own page. A story only enters the main feed when another source vouches for it.
  if (['news', 'generalnews', 'newprojects'].includes(source.type)) return 0.3;
  // Blogs and channels were picked by hand. The ones that go deeper count for more.
  return 0.4 + 0.35 * source.depth;
}
