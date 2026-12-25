/** Drops later copies of the same story from another address. */
export function withoutRepeats(items) {
  const titles = new Set();
  return items.filter((i) => {
    const title = i.title.toLowerCase().replace(/\(\d{4}\)|[^\p{L}\p{N}]/gu, '');
    return !titles.has(title) && titles.add(title);
  });
}
