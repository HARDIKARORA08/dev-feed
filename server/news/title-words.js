// Splits headlines into the words that say what happened.
const COMMON = new Set(`a an the and or but nor so yet of in on at to for from by with without into onto over under after before between through during against about as is are was were be been being am
  it its this that these those there here he she they them their his her we our us you your i my me who whom whose which what when where why how not no yes do does did done doing don doesn didn isn aren wasn won can can't cannot could should would will may might must
  have has had having get gets got getting go goes going gone went come comes came make makes made making take takes took say says said saying see sees seen use uses used using want wants need needs let lets put puts keep keeps know think look looks
  new now more most less least many much some any all every each other another than then too very just only also even still again ever never one two three first last next back up down out off own same such like if because while until since via per vs
  show ask tell hn pdf video report reports news today year years month months week weeks day days time times people person man woman world way ways thing things part best better worst bad good great big small old long short high low top real right free full early late
  here's it's i'm what's that's don't doesn't can't won't isn't you're we're they're there's let's explained review announces announced announcing introducing introduces launch launches launched release releases released update updates updated version adds added gets`.split(/\s+/));

const tokens = (title) => title.replace(/[’‘]/g, "'").match(/[\p{L}\p{N}](?:[\p{L}\p{N}+#'.-]*[\p{L}\p{N}+#])?/gu) || [];
const plain = (token) => token.toLowerCase().replace(/'s$/, '');
const isUseful = (word) => !COMMON.has(word) && (word.length > 2 || /^(ai|ar|vr|xr|go|c\+\+|c#|5g|6g|ev|os|ui)$/.test(word)) && !/^\d{1,4}$/.test(word);

/** The distinct useful words of a title, in lower case. Version numbers such as 5.6 count. */
export const titleWords = (title) => [...new Set(tokens(title).map(plain))].filter(isUseful);

/** The words and two or three word phrases that could name a topic, each with the way it was written. */
export function titlePhrases(title) {
  const out = new Map();
  // Phrases don't reach across punctuation.
  for (const part of title.split(/[,:;()[\]"“”|?!–—/]|\s-\s|\.\s/)) {
    const list = tokens(part);
    for (let i = 0; i < list.length; i++) {
      for (let size = 1; size <= 3 && i + size <= list.length; size++) {
        const group = list.slice(i, i + size), keys = group.map(plain);
        if (!isUseful(keys[0]) || !(isUseful(keys.at(-1)) || (size > 1 && /^\d{1,3}$/.test(keys.at(-1)))) || !/\p{L}/u.test(keys[0])) continue;
        if (keys.some((k) => COMMON.has(k))) continue;
        const key = keys.join(' ');
        if (!out.has(key)) out.set(key, { text: group.join(' ').replace(/'s$/, ''), first: i === 0, size });
      }
    }
  }
  return out;
}
/** Most words of the title start with a capital, so capitals say nothing about names. */
export function isTitleCase(title) {
  const list = tokens(title).filter((t) => /^\p{L}/u.test(t) && t.length > 3);
  return list.length > 0 && list.filter((t) => /^\p{Lu}/u.test(t)).length / list.length > 0.65;
}
