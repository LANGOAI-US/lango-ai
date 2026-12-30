// The pause challenge for filler words (src/lib/pause.ts). No AI: the fillers are counted on the device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAUSE_QUESTIONS, askedBefore, lastPause, nextQuestion, pauseAttempts, pauseResult } from '../src/lib/pause.ts';
import { emptyLearning, ingest, recordAttempt, statusOf } from '../src/lib/skills.ts';
import type { Session, Skill } from '../src/lib/types.ts';

const DAY = 24 * 60 * 60 * 1000;
const filler = (over: Partial<Skill> = {}): Skill => ({
  id: 'en:filler:um', target: 'en', category: 'filler', before: 'um', after: '', count: 6, examples: [], attempts: [], from: ['s1'],
  right: 0, wrong: 0, streak: 0, step: 0, relapses: 0, usedRight: 0, rightPrompts: [], rightDays: [], firstAt: 1, lastAt: 1, reviewAt: null,
  ...over,
} as Skill);
// What the screen passes in: the device's filler count, words named as the learning profile names them.
const counted = (n: number) => ({ fillers: n ? [{ word: 'um', count: n }] : [], total: n });
const res = (n: number, sec = 28, words = 30) => pauseResult(counted(n), words, sec);
const talk = (fillers: number) => `${'um '.repeat(fillers)}I went to the market this morning and I bought some fresh bread and fruit for the family and then I walked home slowly in the sun`;

test('a short take does not count', () => {
  const r = res(3);
  assert.equal(r.fillers[0].count, 3);
  assert.equal(r.total, 3);
  assert.ok(r.counts);
  assert.equal(res(0, 28, 5).counts, false, 'too few words');
  assert.equal(res(0, 5).counts, false, 'too short');
});

test('one practice answer per filler word: right when said at most once', () => {
  const um = filler();
  const like = filler({ id: 'en:filler:like', before: 'like' });
  const out = pauseAttempts([um, like], res(3), PAUSE_QUESTIONS.en[0], talk(3), 1000);
  assert.equal(out.length, 2);
  assert.equal(out.find((x) => x.skillId === um.id)!.attempt.ok, false);
  assert.equal(out.find((x) => x.skillId === like.id)!.attempt.ok, true, 'like was not said');
  assert.equal(out[0].attempt.pause!.total, 3);
  assert.deepEqual(pauseAttempts([um], res(2, 5), 'q', 'um um', 1), [], 'nothing when it does not count');
});

test('a filler word can now be mastered: different questions, on different days, plus one clean recording', () => {
  let l = { ...emptyLearning(), skills: [filler()] };
  const at0 = Date.UTC(2027, 0, 1, 10);
  [0, 1, 3].forEach((d, i) => {
    const at = at0 + d * DAY;
    for (const x of pauseAttempts(l.skills, res(0), PAUSE_QUESTIONS.en[i], talk(0), at)) l = recordAttempt(l, x.skillId, x.attempt, at);
  });
  assert.notEqual(statusOf(l.skills[0]), 'mastered', 'practice alone is not enough');
  // An ordinary recording with the word at most once.
  const words = talk(0).repeat(2);
  const s = { id: 's9', createdAt: at0 + 4 * DAY, source: 'voice', target: 'en', transcript: words, wordCount: 60, durationSec: 40, analysis: { engine: 'ai', fillers: [], vocabulary: [], grammar: [] } } as unknown as Session;
  l = ingest(l, s, at0 + 4 * DAY);
  assert.equal(statusOf(l.skills.find((x) => x.id === 'en:filler:um')!), 'mastered');
});

test('the last challenge and the questions asked are found, and a new question is picked', () => {
  const um = filler({ attempts: [{ id: 'a', at: 5, via: 'voice', ok: true, answer: '', prompt: PAUSE_QUESTIONS.en[2], pause: { fillers: 0, total: 1, words: 40, sec: 30 } }] });
  assert.deepEqual(lastPause([um]), { at: 5, total: 1, words: 40 });
  assert.deepEqual(askedBefore([um]), [PAUSE_QUESTIONS.en[2]]);
  for (let seed = 0; seed < 8; seed++) assert.notEqual(nextQuestion('en', askedBefore([um]), seed), PAUSE_QUESTIONS.en[2]);
  assert.ok(PAUSE_QUESTIONS.ar.length === 8 && PAUSE_QUESTIONS.de.length === 8);
});
