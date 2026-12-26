import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, shortestPath, computeChronology, tidyExtract, familyOf, FAMILIES, NODE_TYPES } from '../public/js/model.js';

const g = {
  nodes: ['a', 'b', 'c', 'd', 'e', 'x', 'lonely', 'iso1', 'iso2'].map((id) => ({ id, title: id })),
  edges: [
    { s: 'a', t: 'b', rel: 'parent' },
    { s: 'b', t: 'c', rel: 'parent' },
    { s: 'c', t: 'd', rel: 'consort' },
    { s: 'x', t: 'd', rel: 'participant' },
    { s: 'a', t: 'e', rel: 'associated' },
    { s: 'e', t: 'd', rel: 'associated' },
    { s: 'iso1', t: 'iso2', rel: 'parent' },
  ],
};
const idx = buildIndex(g);

test('shortestPath finds a minimal path with edge directions', () => {
  const p = shortestPath(idx, 'a', 'd');
  assert.equal(p.length, 3); // a - e - d beats a - b - c - d
  assert.deepEqual(p.map((s) => s.id), ['a', 'e', 'd']);
  const q = shortestPath(idx, 'c', 'a');
  assert.deepEqual(q.map((s) => s.id), ['c', 'b', 'a']);
  assert.deepEqual([q[1].via.rel, q[1].via.dir], ['parent', -1]);
});

test('shortestPath respects excluded relations and unreachable pairs', () => {
  const p = shortestPath(idx, 'a', 'd', { exclude: new Set(['associated', 'participant']) });
  assert.deepEqual(p.map((s) => s.id), ['a', 'b', 'c', 'd']);
  assert.equal(shortestPath(idx, 'a', 'lonely'), null);
  assert.equal(shortestPath(idx, 'a', 'x', { exclude: new Set(['participant', 'associated']) }), null);
  assert.deepEqual(shortestPath(idx, 'a', 'a').map((s) => s.id), ['a']);
});

test('chronology orders generations and leaves the unconnected unplaced', () => {
  const gen = computeChronology(g.nodes, g.edges);
  assert.ok(gen.get('b') > gen.get('a'));
  assert.ok(gen.get('c') > gen.get('b'));
  assert.ok(Math.abs(gen.get('c') - gen.get('d')) < 0.5, 'consorts share a generation');
  assert.equal(gen.get('lonely'), null);
  assert.equal(gen.get('iso1'), null, 'only the largest component is placed');
  assert.equal(Math.min(...[...gen.values()].filter((v) => v != null)), 0);
});

test('tidyExtract repairs punctuation left by dropped pronunciations, never words', () => {
  assert.equal(tidyExtract('Alpha (, Ancient Greek: Ἄλφα) was'), 'Alpha (Ancient Greek: Ἄλφα) was');
  assert.equal(tidyExtract('Alpha or Alphe, ( or ; Ancient Greek: Ἄλφα) is'), 'Alpha or Alphe, (Ancient Greek: Ἄλφα) is');
  assert.equal(tidyExtract('Alpha (  AL-fə) or'), 'Alpha (AL-fə) or');
  assert.equal(tidyExtract('Alpha ( ; ) was'), 'Alpha was');
  assert.equal(tidyExtract('Alpha (US also; Ancient Greek: Ἄλφα), or Alphe (UK also; Latin: Alpha)'), 'Alpha (Ancient Greek: Ἄλφα), or Alphe (Latin: Alpha)');
  assert.equal(tidyExtract('Alpha (or Alphe) was'), 'Alpha (or Alphe) was');
});

test('every node type belongs to a known family', () => {
  for (const type of Object.keys(NODE_TYPES)) assert.ok(FAMILIES[familyOf({ type })], type);
});

test('a god with children in many generations still precedes every one of them', () => {
  const nodes = ['god', 'early', 'e2', 'e3', 'e4', 'late', 'wife', 'w1', 'w2', 'w3'].map((id) => ({ id }));
  const edges = [
    ['god', 'early'], ['early', 'e2'], ['e2', 'e3'], ['e3', 'e4'],
    ['w1', 'w2'], ['w2', 'w3'], ['w3', 'wife'], ['e4', 'w1'], ['god', 'late'], ['wife', 'late'],
  ].map(([s, t]) => ({ s, t, rel: 'parent' }));
  edges.push({ s: 'god', t: 'wife', rel: 'consort' });
  const gen = computeChronology(nodes, edges);
  for (const e of edges) if (e.rel === 'parent') assert.ok(gen.get(e.t) > gen.get(e.s), `${e.s} before ${e.t}`);
});

test('no mortal line reaches back past the first beings', () => {
  const line = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'];
  const nodes = [{ id: 'first', type: 'primordial' }, { id: 'god', type: 'deity' }, ...line.map((id) => ({ id, type: 'mortal' })), { id: 'far', type: 'mortal' }, { id: 'away', type: 'mortal' }];
  const edges = [['first', 'god'], ['god', 'm6'], ...line.slice(1).map((id, i) => [line[i], id]), ['far', 'away']].map(([s, t]) => ({ s, t, rel: 'parent' }));
  const gen = computeChronology(nodes, edges);
  assert.equal(gen.get('first'), 0);
  assert.ok(gen.get('m1') >= 1, `m1 at ${gen.get('m1')}`);
  for (const e of edges.slice(0, -1)) assert.ok(gen.get(e.t) > gen.get(e.s), `${e.s} before ${e.t}`);
  assert.equal(gen.get('far'), null, 'the rule does not place the unconnected');
});
