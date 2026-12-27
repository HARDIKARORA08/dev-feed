// What the whole app shares: the signed-in account and the list of topics.
export const state = {
  account: null, // {username, prefs: {know, learn, depth, layout, recentSearches}}
  meta: null, // {topics, presets, signup}
  feedFilter: { kind: '', only: '', topic: '' },
  searchFilter: { query: '', kind: '', sort: 'best' },
};
export const findTopic = (id) => state.meta.topics.find((t) => t.id === id);
export const topicName = (id) => findTopic(id)?.name || id;
export const myTopics = () => [...(state.account.prefs.learn || []), ...(state.account.prefs.know || [])];
