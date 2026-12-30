// What the learner's mirror brings them today: one real sentence of theirs to say better, and the few mistakes
// to work on this week. It is the friendly way in; the full count of every mistake stays in the report under it.
// Everything is picked from the saved learning profile, nothing is invented, and the same day gives the same
// sentence. Pure, so it is unit tested (the ranking rules of src/lib/skills.ts are handed in, as in src/lib/score.ts).
import type { Skill, SkillExample, SkillStatus } from './types';
import type { Target } from './target';

const DAY = 86400000;
/** How many mistakes are worked on at a time. */
export const FOCUS = 3;

export type MirrorDay = {
  /** The few mistakes of this week, the one that matters most first. Only ones with a card to flip. */
  focus: Skill[];
  /** Today's sentence: which of the focus it is, and the learner's own words. Null when there is no card to make. */
  today: { index: number; skill: Skill; example: SkillExample; daysAgo: number } | null;
  /** Mistakes of this language (any of them, not only the focus) that were said right at least once in the last seven days. */
  rightThisWeek: number;
  /** Mistakes that are mastered (by evidence over time, `statusOf`). */
  mastered: number;
  /** Mistakes said or used the right way at least once, ever. The mirror grows with this number. */
  saidRight: number;
};

/** The number of the local day, so the sentence changes at the learner's midnight. */
const dayNumber = (at: number) => { const d = new Date(at); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
/** Said right in a practice or used right in a recording, at least once. */
export const saidRight = (s: Skill) => (s.right || 0) + (s.usedRight || 0) > 0;
const withFix = (s: Skill) => s.examples.find((e) => e.fix && e.quote);

export type Rank = { priority: (s: Skill, now: number) => number; statusOf: (s: Skill) => SkillStatus };

export function mirrorDay(skills: Skill[] | undefined, target: Target, now: number, { priority, statusOf }: Rank): MirrorDay {
  const mine = (skills || []).filter((s) => s.target === target);
  const open = mine.filter((s) => statusOf(s) !== 'mastered');
  const focus = open
    .filter((s) => s.category !== 'filler' && withFix(s))
    .sort((a, b) => priority(b, now) - priority(a, now))
    .slice(0, FOCUS);
  const index = focus.length ? dayNumber(now) % focus.length : -1;
  const skill = focus[index];
  const example = skill ? withFix(skill) : undefined;
  return {
    focus,
    today: skill && example ? { index, skill, example, daysAgo: daysAgo(example.at, now) } : null,
    rightThisWeek: mine.filter((s) => !!s.lastRightAt && now - s.lastRightAt < 7 * DAY && now >= s.lastRightAt).length,
    mastered: mine.length - open.length,
    saidRight: mine.filter(saidRight).length,
  };
}

/** How many local days ago something was said: 0 today, 1 yesterday. */
export const daysAgo = (at: number, now: number) => Math.max(0, dayNumber(now) - dayNumber(at));

/**
 * How far the mirror has grown: a stage for the number of mistakes said right at least once. Each stage asks for
 * one more than the one before (1, then 2 more, then 3 more), so the first comes quickly and none is ever given.
 * `have` of `need` is the way to the next stage.
 */
export function growth(right: number): { stage: number; have: number; need: number } {
  const n = Math.max(0, Math.floor(right) || 0);
  const stage = Math.floor((Math.sqrt(8 * n + 1) - 1) / 2);
  return { stage, have: n - (stage * (stage + 1)) / 2, need: stage + 1 };
}

/** The museum: mistakes no longer made (mastered, newest first) and the ones on their way there (said right, last said right first). */
export function museum(skills: Skill[] | undefined, target: Target, statusOf: Rank['statusOf']): { gone: Skill[]; onTheWay: Skill[] } {
  const mine = (skills || []).filter((s) => s.target === target);
  const gone = mine.filter((s) => statusOf(s) === 'mastered').sort((a, b) => (b.masteredAt || 0) - (a.masteredAt || 0));
  const onTheWay = mine.filter((s) => statusOf(s) !== 'mastered' && saidRight(s)).sort((a, b) => (b.lastRightAt || 0) - (a.lastRightAt || 0));
  return { gone, onTheWay };
}
