// What the report says about a new score next to the learner's earlier ones (src/lib/scoreNews.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreNews } from '../src/lib/scoreNews.ts';
import type { Session } from '../src/lib/types.ts';

const at = (id: string, overall: number, createdAt: number, more: Partial<Session> = {}) =>
  ({ id, createdAt, source: 'voice', target: 'en', wordCount: 60, analysis: { overall, engine: 'ai' } as Session['analysis'], ...more }) as Session;

test('a first session has no news: there is nothing to compare with', () => {
  const s = at('a', 9, 100);
  assert.equal(scoreNews(s, [s]), null);
});

test('higher than every earlier session is the best so far', () => {
  const s = at('c', 7.4, 300);
  assert.deepEqual(scoreNews(s, [at('a', 6, 100), at('b', 7.1, 200), s]), { kind: 'best' });
});

test('equal to the best is not a new best', () => {
  const s = at('c', 7, 300);
  assert.equal(scoreNews(s, [at('a', 7, 100), at('b', 7, 200), s]), null);
});

test('higher than last time but not the best says by how much', () => {
  const s = at('c', 6.9, 300);
  assert.deepEqual(scoreNews(s, [at('a', 8, 100), at('b', 6.5, 200), s]), { kind: 'up', by: 0.4 });
});

test('a lower score says nothing', () => {
  const s = at('c', 5, 300);
  assert.equal(scoreNews(s, [at('a', 8, 100), at('b', 6.5, 200), s]), null);
});

test('other languages, the sample and later sessions are not compared', () => {
  const s = at('c', 6, 300);
  const others = [at('fr', 9, 100, { target: 'fr' }), at('sample', 9, 100, { source: 'sample' }), at('later', 9, 400)];
  assert.equal(scoreNews(s, [...others, s]), null);
  assert.equal(scoreNews(at('s', 9, 300, { source: 'sample' }), [at('a', 5, 100)]), null);
});

test('an estimate made on the device, a very short session and another kind of session are not compared', () => {
  const offline = { overall: 9, engine: 'offline' } as Session['analysis'];
  assert.equal(scoreNews(at('c', 9, 300, { analysis: offline }), [at('a', 5, 100)]), null);
  const s = at('c', 6, 300);
  assert.equal(scoreNews(s, [at('a', 5, 100, { analysis: { overall: 5, engine: 'offline' } as Session['analysis'] }), s]), null);
  assert.equal(scoreNews(s, [at('a', 5, 100, { wordCount: 12 }), s]), null);
  assert.equal(scoreNews(at('c', 6, 300, { wordCount: 12 }), [at('a', 5, 100)]), null);
  assert.equal(scoreNews(s, [at('a', 5, 100, { source: 'text' }), s]), null);
  assert.deepEqual(scoreNews(s, [at('a', 5, 100, { source: 'talk' }), s]), { kind: 'best' });
});
