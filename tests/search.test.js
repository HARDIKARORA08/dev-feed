import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSearch } from '../server/search/live-search.js';
import { matchText, parseQuery, rankMatches } from '../server/search/match-query.js';
import { buildProfile } from '../server/recommendations/match-profile.js';
import { estimateQuality } from '../server/recommendations/estimate-quality.js';
import { prepareItem } from '../server/sources/refresh-sources.js';

const DAY = 864e5, now = Date.now();
let id = 0;
const item = (title, more = {}) => ({ id: ++id, title, summary: '', author: '', kind: 'article', topics: {}, words: [], sources: [], quality: 0.5, published: now - 30 * DAY, ...more });
const search = (items, text, options = {}) => rankMatches(items, parseQuery(text), { profile: buildProfile({}, []), sources: new Map(), now, ...options }).map((i) => i.title);

test('every word has to match, and a title counts for more than a summary', () => {
  const items = [item('Notes on storage', { summary: 'With a part on raft and consensus.' }), item('Raft consensus explained'), item('Raft building for beginners')];
  assert.deepEqual(search(items, 'raft consensus'), ['Raft consensus explained', 'Notes on storage']);
});

test('plurals and short endings match, but a longer word that only starts the same does not', () => {
  const matches = (title, query, options) => matchText(item(title), parseQuery(query), options) > 0;
  assert.ok(matches('How a database works', 'databases') && matches('One slow query', 'queries') && matches('PostgreSQL 19 is out', 'postgres'));
  assert.ok(!matches('JavaScript closures', 'java'));
  assert.ok(!matches('Kubernetes networking', 'kube') && matches('Kubernetes networking', 'kube', { unfinished: true }));
  assert.ok(matches('Modern C++ features', 'c++') && !matches('Modern C features', 'c++'));
});

test('the name of a topic finds items about it that never use the name', () => {
  const items = [item('Raft in 300 lines', { topics: { distributed: 0.7 } }), item('A cake recipe'), item('Barely related', { topics: { distributed: 0.35 } })];
  assert.deepEqual(search(items, 'distributed systems'), ['Raft in 300 lines']);
  assert.equal(parseQuery('Distributed Systems').topic, 'distributed');
  assert.equal(parseQuery('kafka').topic, 'streaming');
});

test('names that are ordinary words only match items about that topic', () => {
  assert.deepEqual(search([item('Where did the time go'), item('Channels in Go', { topics: { go: 0.7 } })], 'go'), ['Channels in Go']);
});

test('newest first is a choice, and papers from a live search always count', () => {
  const items = [item('Old raft', { published: now - 900 * DAY, quality: 0.9 }), item('New raft', { published: now - DAY, quality: 0.1 })];
  assert.deepEqual(search(items, 'raft'), ['Old raft', 'New raft']);
  assert.deepEqual(search(items, 'raft', { sort: 'newest' }), ['New raft', 'Old raft']);
  const paper = item('Leader election in practice', { kind: 'paper' });
  assert.deepEqual(search([paper], 'raft', { found: new Set([paper.id]) }), ['Leader election in practice']);
});

test('a live search asks once for the same words, and says which site failed', async () => {
  const asked = [];
  const sites = [{ name: 'One', find: async (words) => { asked.push(words.join(' ')); return [{ id: 7 }]; } }];
  const live = createLiveSearch({ sites, store: async (items) => items.map((i) => i.id) }), query = parseQuery('Database indexes');
  await Promise.all([live.search(query), live.search(query)]);
  assert.deepEqual(await live.search(parseQuery('databases index')), []);
  assert.deepEqual(asked, ['database indexes']);
  assert.deepEqual([...live.foundFor(query)], [7]);
  const failing = createLiveSearch({ sites: [...sites, { name: 'Two', find: async () => { throw new Error('offline'); } }], store: async (items) => items.map((i) => i.id) });
  assert.deepEqual(await failing.search(query), ['Two']);
  assert.deepEqual([...failing.foundFor(query)], [7]);
});

test('a search keeps old articles, and only votes make them good', () => {
  const source = { type: 'search', hints: '[]', depth: 0.6 };
  assert.equal(prepareItem({ url: 'https://old.dev/raft', title: 'The Raft paper', points: 300, published: now - 3000 * DAY }, source).title, 'The Raft paper');
  assert.ok(estimateQuality(source, 300) > 0.5 && estimateQuality(source, 0) < 0.3);
});
