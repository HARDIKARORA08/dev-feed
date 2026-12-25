// Finds names and phrases that are suddenly in many headlines, compared with the weeks before.
// It needs no list of topics, so it also notices things nobody has heard of yet.
import { TOPICS } from '../recommendations/topics.js';
import { isTitleCase, titlePhrases } from './title-words.js';

const FEWEST_STORIES = { week: 3, month: 4 };
const MOST_SHOWN = 4;
const LEAST_GROWTH = 2.5;
const SAME_FIELD = 0.35; // What a second topic from the same field, such as AI, keeps of its score.
// Everyday words of the trade, the biggest companies and platforms, politics, and places. They come and go in headlines without being a topic.
const TOO_GENERAL = new Set([...TOPICS.flatMap((t) => t.weak), 'ai model', 'ai models', 'web browser', 'open source', 'open models', 'source code', 'coding agent', 'rest api', 'app store', 'windows', 'macos', 'ios', 'iphone', 'android', 'linux', 'linux kernel', 'google', 'apple', 'microsoft', 'meta', 'amazon', 'flash', 'gpu', 'gpus', 'cpu', 'cpus', 'ceo', 'trump', 'elon musk', 'musk', 'congress', 'senate', 'white house', 'supreme court', 'pentagon', 'eu', 'u.s', 'us', 'uk', 'usa', 'america', 'american', 'europe', 'european', 'china', 'chinese', 'japan', 'japanese', 'india', 'indian', 'germany', 'german', 'france', 'french', 'canada', 'canadian', 'australia', 'russia', 'russian', 'ukraine', 'korea', 'south korea', 'netherlands', 'dutch', 'israel', 'iran', 'taiwan', 'finland', 'spain', 'italy', 'california', 'texas', 'london', 'new york', 'washington', 'christmas', 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']);

/** Several sites have to write about it, and voters have to notice. One site's favourite subject isn't buzz. */
function isWideTalk(stories, isVoted) {
  const perSite = {};
  for (const s of stories) { const site = new URL(s.lead.url).hostname; perSite[site] = (perSite[site] || 0) + 1; }
  return stories.some(isVoted) && Object.keys(perSite).length > 1 && Math.max(...Object.values(perSite)) <= Math.max(1, stories.length / 2);
}

/** The topic that most of these stories share, if there is one. */
function mainTopic(stories) {
  const count = {};
  for (const s of stories) for (const t of Object.keys(s.topics)) count[t] = (count[t] || 0) + 1;
  return Object.entries(count).filter(([, n]) => n >= stories.length * 0.4).sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Phrases that are written with a capital in the middle of ordinary sentences are names. */
function findNames(titles) {
  const seen = new Map();
  for (const title of titles) {
    if (isTitleCase(title)) continue;
    for (const [key, { text, first, size }] of titlePhrases(title)) {
      if (first || size > 1) continue;
      const count = seen.get(key) || { capital: 0, all: 0 };
      count.all++; if (/\p{Lu}/u.test(text)) count.capital++;
      seen.set(key, count);
    }
  }
  return (word) => { const c = seen.get(word); return !!c && c.capital / c.all >= 0.95; };
}

/**
 * stories: from groupStories. before: titles from the time before the period.
 * isVoted(story): the story comes from a link site. Only those are compared over time, because
 * the feeds of news sites don't reach back far enough.
 * Returns [{name, stories, times, isNew}], where `times` is how much more common it became.
 */
export function findBuzz(stories, before, { period = 'week', isVoted = () => true, isFamiliar = () => false, limit = MOST_SHOWN } = {}) {
  const isName = findNames([...before, ...stories.flatMap((s) => s.items.map((i) => i.title))]);
  const earlier = new Map(), terms = new Map();
  for (const title of before) for (const key of titlePhrases(title).keys()) earlier.set(key, (earlier.get(key) || 0) + 1);
  for (const story of stories) {
    const inStory = new Map();
    for (const item of story.items) for (const [key, phrase] of titlePhrases(item.title)) if (!inStory.has(key)) inStory.set(key, phrase);
    for (const [key, { text, size }] of inStory) {
      const term = terms.get(key) || { key, size, texts: new Map(), stories: new Set() };
      term.stories.add(story); term.texts.set(text, (term.texts.get(text) || 0) + 1);
      terms.set(key, term);
    }
  }
  const votedNow = stories.filter(isVoted).length || 1, votedBefore = before.length || 1;
  const candidates = [...terms.values()].filter((t) => t.stories.size >= FEWEST_STORIES[period] && !TOO_GENERAL.has(t.key) && (t.size > 1 || isName(t.key))).map((t) => {
    const now = [...t.stories].filter(isVoted).length, past = earlier.get(t.key) || 0;
    // Half a story is added on both sides, so that one mention more or less doesn't look like a trend.
    const times = ((now + 0.5) / votedNow) / ((past + 0.5) / votedBefore);
    return { ...t, times, isNew: past === 0 };
  }).filter((t) => t.times >= LEAST_GROWTH);

  const chosen = [], used = new Set(), fields = {};
  while (chosen.length < limit) {
    let best = null, bestScore = 0;
    for (const t of candidates) {
      const fresh = [...t.stories].filter((s) => !used.has(s));
      // Each topic has to bring stories of its own.
      if (fresh.length < FEWEST_STORIES[period] || fresh.length < t.stories.size * 0.6) continue;
      if (!isWideTalk(fresh, isVoted)) continue;
      const talk = fresh.reduce((sum, s) => sum + 1 + Math.log10(1 + s.points) + 0.5 * (s.sites.length - 1), 0);
      let score = Math.sqrt(talk) * Math.log2(Math.min(t.times, 12)) * (t.size > 1 ? 1.15 : 1);
      if (isFamiliar(fresh)) score *= 0.5; // The ranked list already covers those.
      score *= SAME_FIELD ** (fields[mainTopic(fresh)] || 0); // Prefers a mix of fields.
      if (score > bestScore) { best = t; bestScore = score; }
    }
    if (!best) break;
    candidates.splice(candidates.indexOf(best), 1);
    const { name, stories: named } = fullName(best, terms);
    const own = [...named].filter((s) => !used.has(s));
    own.forEach((s) => used.add(s));
    const field = mainTopic(own);
    if (field) fields[field] = (fields[field] || 0) + 1;
    chosen.push({ name: name[0].toUpperCase() + name.slice(1), times: best.times, isNew: best.isNew, stories: own.sort((a, b) => b.points + 150 * b.sites.length - a.points - 150 * a.sites.length) });
  }
  return chosen;
}

/** "Archive" becomes "Anna's Archive" when nearly every story uses the longer form. */
function fullName(term, terms) {
  let best = term;
  for (const t of terms.values()) {
    if (t.size > best.size && ` ${t.key} `.includes(` ${term.key} `) && t.stories.size >= term.stories.size * 0.7) best = t;
  }
  return { name: [...best.texts].sort((a, b) => b[1] - a[1])[0][0], stories: best.stories };
}
