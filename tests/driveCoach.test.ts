import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRIVE_LINES, DRIVE_MODES, answerMaxSec, answerQuietMs, compareDrives, driveFocus, driveGoodbye, isDriveMode, perHundred, saidRight, type DriveNote } from '../src/lib/driveCoach.ts';
import { buildLearning, priority, statusOf } from '../src/lib/skills.ts';

const DAY = 864e5;
const session = (id: string, grammar: { quote: string; fix: string }[], target = 'en') => ({
  id, createdAt: Date.now() - DAY, context: 'casual', source: 'voice', durationSec: 9, transcript: grammar.map((g) => g.quote).join('. '), segments: [], words: [], wordCount: 14, target,
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: '', fillers: [], vocabulary: [], pronunciation: [], strengths: [], nextStep: '', improved: '', alternatives: [],
    grammar: grammar.map((g, i) => ({ ...g, issue: 'Grammar', explanation: 'x', time: i })) },
}) as any;
const by = { statusOf, priority };
const note = (over: Partial<DriveNote> = {}): DriveNote => ({ mode: 'daily', spokeSec: 120, totalSec: 420, turns: 9, corrections: [], focus: [], ...over });

test('a drive works on the learner\'s own mistakes only, three at most, in their practice language', () => {
  const l = buildLearning([session('s1', [{ quote: 'We was playing football', fix: 'We were playing football' }, { quote: 'Yesterday I go to school', fix: 'Yesterday I went to school' }, { quote: 'She have a car', fix: 'She has a car' }, { quote: 'I am agree', fix: 'I agree' }])]);
  const f = driveFocus(l, 'en', Date.now(), by);
  assert.equal(f.length, 3);
  assert.ok(f.every((x) => x.skillId && x.wrong && x.right && x.wrong !== x.right));
  assert.deepEqual(driveFocus(l, 'fr', Date.now(), by), []);
  assert.deepEqual(driveFocus(undefined, 'en', Date.now(), by), []);
});

test('with no history there is nothing to work on: no focus is invented', () => {
  assert.deepEqual(driveFocus(buildLearning([]), 'en', Date.now(), by), []);
});

test('every language has every line and an opening for every conversation', () => {
  for (const [lang, L] of Object.entries(DRIVE_LINES)) {
    for (const m of DRIVE_MODES) if (m !== 'cards') assert.ok(L.open[m] && L.open[m].length > 10, `${lang} ${m}`);
    for (const line of [L.hello('Sam'), L.hello(''), L.menu(''), L.menuDefault, L.unheard, L.endQuiet, L.endTrouble, L.back, L.timeUp, L.bye(7), L.bye(0), L.fixed(1), L.fixed(3), L.remember('a', 'b'), L.report]) assert.ok(line.trim().length > 3, lang);
    assert.ok(L.hello('Sam').includes('Sam') && !L.hello('').includes('undefined'));
  }
  assert.ok(isDriveMode('meeting') && !isDriveMode('menu') && !isDriveMode(undefined));
});

test('a conversation is given more time and more patience than saying one sentence back', () => {
  assert.equal(answerMaxSec('cards'), 15);
  assert.ok(answerMaxSec('daily') > answerMaxSec('cards'));
  assert.ok(answerMaxSec('presentation') > answerMaxSec('daily'));
  assert.equal(answerQuietMs('cards'), undefined);
  assert.ok((answerQuietMs('presentation') || 0) > (answerQuietMs('daily') || 0));
});

test('a sentence asked for again counts as right only when the right words are really there', () => {
  assert.ok(saidRight("Okay, I didn't go to the gym.", "I didn't go to the gym"));
  assert.ok(saidRight('i didn’t go to the gym', "I didn't go to the gym"));
  assert.ok(!saidRight("I didn't went to the gym", "I didn't go to the gym"));
  assert.ok(!saidRight('yes', "I didn't go to the gym"));
  assert.ok(!saidRight('anything', ''));
});

test('the goodbye says only what happened: the minutes, what was fixed, one thing to remember', () => {
  const plain = driveGoodbye(note(), 'en').join(' ');
  assert.match(plain, /7 minutes/);
  assert.doesNotMatch(plain, /corrected|remember/i);
  const fixed = driveGoodbye(note({ corrections: [{ said: 'I didn\'t went', better: 'I didn\'t go', why: '', weight: 'repeat', fixed: true }, { said: 'in Monday', better: 'on Monday', why: '', weight: 'recast' }, { said: 'a apple', better: 'an apple', why: '', weight: 'later' }] }), 'en').join(' ');
  assert.match(fixed, /said one corrected sentence again/);
  assert.match(fixed, /on Monday/);
  assert.doesNotMatch(fixed, /an apple/);
  // A slip kept for the report is never read out at the wheel.
  assert.doesNotMatch(driveGoodbye(note({ corrections: [{ said: 'a apple', better: 'an apple', why: '', weight: 'later' }] }), 'en').join(' '), /apple/);
  assert.doesNotMatch(driveGoodbye(note({ totalSec: 40 }), 'en').join(' '), /minutes/);
});

test('two drives are compared only when an earlier one with enough words exists', () => {
  const drive = (id: string, words: number, fixes: number, at: number, target = 'en') => ({ id, wordCount: words, createdAt: at, target, drive: note({ corrections: Array.from({ length: fixes }, () => ({ said: 'a', better: 'b', why: '', weight: 'recast' as const })) }) });
  const now = drive('now', 200, 4, 10);
  assert.equal(compareDrives(now, [now], 'en'), null);
  assert.equal(compareDrives(now, [now, drive('fr', 200, 9, 5, 'fr')], 'en'), null);
  assert.equal(compareDrives(now, [now, drive('short', 12, 3, 5)], 'en'), null);
  assert.equal(compareDrives(drive('tiny', 10, 0, 10), [drive('old', 200, 9, 5)], 'en'), null);
  const c = compareDrives(now, [now, drive('a', 200, 10, 5), drive('b', 100, 5, 4), { id: 'talk', wordCount: 300, createdAt: 3, target: 'en' } as any], 'en');
  assert.deepEqual(c, { now: 2, before: 5, drives: 2, better: true, same: false });
  assert.equal(compareDrives(now, [drive('a', 200, 4, 5)], 'en')?.same, true);
  assert.equal(compareDrives(now, [drive('a', 200, 1, 5)], 'en')?.better, false);
  assert.equal(perHundred(3, 0), null);
});
