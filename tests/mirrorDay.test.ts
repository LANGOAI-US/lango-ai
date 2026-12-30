import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOCUS, daysAgo, growth, mirrorDay } from '../src/lib/mirrorDay.ts';
import { museum } from '../src/lib/museum.ts';
import { priority, statusOf } from '../src/lib/skills.ts';
import type { Skill } from '../src/lib/types.ts';

const DAY = 86400000;
const NOW = new Date(2026, 11, 30, 10).getTime();
const rank = { priority, statusOf };
const skill = (id: string, o: Partial<Skill> = {}): Skill => ({
  id, target: 'en', category: 'agreement', before: 'was', after: 'were', count: 2, from: ['s1'], firstAt: NOW - 5 * DAY, lastAt: NOW - DAY,
  examples: [{ sessionId: 's1', at: NOW - DAY, quote: `${id} was here`, fix: `${id} were here`, why: '', span: null, kind: 'grammar' }],
  attempts: [], right: 0, wrong: 0, usedRight: 0, streak: 0, relapses: 0, rightPrompts: [], rightDays: [], status: 'learning', step: 0, reviewAt: null, updatedAt: NOW, ...o,
});

test('nothing saved: no sentence and nothing invented', () => {
  const d = mirrorDay([], 'en', NOW, rank);
  assert.deepEqual(d, { focus: [], today: null, rightThisWeek: 0, mastered: 0, saidRight: 0 });
  assert.equal(mirrorDay(undefined, 'en', NOW, rank).today, null);
});

test('at most three mistakes at a time, the most frequent first, and only ones with a card', () => {
  const list = [skill('a', { count: 1 }), skill('b', { count: 9 }), skill('c', { count: 4 }), skill('d', { count: 2 }), skill('um', { category: 'filler', count: 50 }), skill('x', { count: 30, examples: [] })];
  const d = mirrorDay(list, 'en', NOW, rank);
  assert.equal(d.focus.length, FOCUS);
  assert.deepEqual(d.focus.map((s) => s.id), ['b', 'c', 'd']);
});

test("today's sentence is the learner's own words, the same all day and another one the next day", () => {
  const list = [skill('a', { count: 9 }), skill('b', { count: 5 }), skill('c', { count: 3 })];
  const a = mirrorDay(list, 'en', NOW, rank).today!;
  const later = mirrorDay(list, 'en', NOW + 6 * 3600000, rank).today!;
  const next = mirrorDay(list, 'en', NOW + DAY, rank).today!;
  assert.equal(a.example.quote, `${a.skill.id} was here`);
  assert.equal(a.skill.id, later.skill.id);
  assert.notEqual(a.skill.id, next.skill.id);
  assert.equal(a.daysAgo, 1);
});

test('another language and mastered mistakes are left out; what was said right this week is counted from real answers', () => {
  const mastered = skill('m', { status: 'mastered', masteredAt: NOW - DAY, rightDays: ['1', '2', '3'], rightPrompts: ['a', 'b', 'c'], streak: 5, right: 5, usedRight: 2, lastRightAt: NOW - 2 * DAY });
  const list = [skill('a', { lastRightAt: NOW - 2 * DAY }), skill('b', { lastRightAt: NOW - 20 * DAY }), skill('fr', { target: 'fr' }), mastered];
  const d = mirrorDay(list, 'en', NOW, rank);
  assert.ok(!d.focus.some((s) => s.id === 'fr'));
  assert.equal(d.mastered, statusOf(mastered) === 'mastered' ? 1 : 0);
  assert.equal(d.rightThisWeek, 2);
});

test('days are counted by the calendar, not by 24 hours', () => {
  const lateYesterday = new Date(2026, 11, 29, 23, 30).getTime();
  assert.equal(daysAgo(lateYesterday, NOW), 1);
  assert.equal(daysAgo(NOW - 3600000, NOW), 0);
  assert.equal(daysAgo(NOW + DAY, NOW), 0);
});

test('the mirror grows only with mistakes really said right: stages at 1, 3, 6 and 10', () => {
  assert.deepEqual(growth(0), { stage: 0, have: 0, need: 1 });
  assert.deepEqual(growth(1), { stage: 1, have: 0, need: 2 });
  assert.deepEqual(growth(2), { stage: 1, have: 1, need: 2 });
  assert.deepEqual(growth(3), { stage: 2, have: 0, need: 3 });
  assert.deepEqual(growth(5), { stage: 2, have: 2, need: 3 });
  assert.deepEqual(growth(6), { stage: 3, have: 0, need: 4 });
  assert.equal(growth(10).stage, 4);
  assert.equal(growth(-3).stage, 0);
  assert.equal(growth(NaN).stage, 0);
  const list = [skill('a', { right: 2 }), skill('b', { usedRight: 1 }), skill('c'), skill('fr', { target: 'fr', right: 4 })];
  assert.equal(mirrorDay(list, 'en', NOW, rank).saidRight, 2);
});

test('the museum holds only mastered mistakes, and shows the ones said right as on their way', () => {
  const m = { status: 'mastered' as const, rightDays: ['1', '2', '3'], rightPrompts: ['a', 'b', 'c'], streak: 5, right: 5, usedRight: 2 };
  const list = [skill('old', { ...m, masteredAt: NOW - 9 * DAY }), skill('new', { ...m, masteredAt: NOW - DAY }), skill('way', { right: 1, lastRightAt: NOW - DAY }), skill('not'), skill('fr', { target: 'fr', right: 3 })];
  const got = museum(list, 'en', statusOf);
  const gone = list.filter((s) => s.target === 'en' && statusOf(s) === 'mastered').length;
  assert.equal(got.gone.length, gone);
  if (gone === 2) assert.deepEqual(got.gone.map((s) => s.id), ['new', 'old']);
  assert.ok(got.onTheWay.some((s) => s.id === 'way'));
  assert.ok(![...got.gone, ...got.onTheWay].some((s) => s.id === 'not' || s.id === 'fr'));
  assert.deepEqual(museum(undefined, 'en', statusOf), { gone: [], onTheWay: [] });
});
