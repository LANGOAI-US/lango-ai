// The museum of old mistakes (src/components/MistakeMuseum.tsx). Its own small file, so only that page loads it.
// Pure, so it is unit tested.
import type { Skill, SkillStatus } from './types';
import type { Target } from './target';

// The same rule as saidRight in mirrorDay.ts (kept here so this file has no runtime import).
const saidRight = (s: Skill) => (s.right || 0) + (s.usedRight || 0) > 0;

/** The museum: mistakes no longer made (mastered, newest first) and the ones on their way there (said right, last said right first). */
export function museum(skills: Skill[] | undefined, target: Target, statusOf: (s: Skill) => SkillStatus): { gone: Skill[]; onTheWay: Skill[] } {
  const mine = (skills || []).filter((s) => s.target === target);
  const gone = mine.filter((s) => statusOf(s) === 'mastered').sort((a, b) => (b.masteredAt || 0) - (a.masteredAt || 0));
  const onTheWay = mine.filter((s) => statusOf(s) !== 'mastered' && saidRight(s)).sort((a, b) => (b.lastRightAt || 0) - (a.lastRightAt || 0));
  return { gone, onTheWay };
}
