// What is new in the score since Practice was last looked at: points just earned, and a level just reached.
// Kept only while the app is open, and nothing is stored for it. The page tells it the score each time it is on
// screen (`look`), and shows what comes back. No runtime imports, so the unit tests run it directly.
import type { League } from './score';

export type LevelNews = {
  /** Points added since the last look (0 for none), and a number that changes with each new gain. */
  gained: number;
  burst: number;
  /** The level just reached, until the learner closes its screen. */
  up: League | null;
};

// Lowest first, the same order as LEAGUES in score.ts (a unit test keeps the two together).
export const LEVEL_ORDER: League[] = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'];
const rank = (l: League) => LEVEL_ORDER.indexOf(l);
let seen: { target: string; points: number; league: League } | null = null;
let news: LevelNews = { gained: 0, burst: 0, up: null };
// Goes up each time the saved data is replaced or erased: a points pill that sees a new number then only
// remembers the score, because points that arrived that way were not just earned on this phone.
let epoch = 0;
export const newsEpoch = () => epoch;
const listeners = new Set<() => void>();
const set = (n: LevelNews) => { news = n; listeners.forEach((f) => f()); };

export const levelNews = () => news;
export function onLevelNews(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** Practice is on screen with this score. The first look, and a change of language, only remember it. */
export function look(target: string, points: number, league: League) {
  const was = seen;
  seen = { target, points, league };
  if (!was || was.target !== target) return;
  const more = points > was.points;
  const higher = rank(league) > rank(was.league);
  if (more || higher) set({ gained: more ? points - was.points : news.gained, burst: more ? news.burst + 1 : news.burst, up: higher ? league : news.up });
}

/** True while a higher level has been reached that Practice has not looked at yet: the screen for it is about to open. */
export const pendingRise = (target: string, league: League) => Boolean(seen && seen.target === target && rank(league) > rank(seen.league));

/** The level-up screen was closed. */
export function closeLevelUp() {
  if (news.up) set({ ...news, up: null });
}

/** Clears the gain. The points pill now keeps its own gain (PointsPill); this stays for the level-up flow and its tests. */
export function shownGain() {
  if (news.gained) set({ ...news, gained: 0 });
}

/** The saved data was replaced or erased (sign in, a sync from another device, erase everything): the next look
 *  only remembers the score. Points that arrived that way were not just earned here, so nothing is celebrated. */
export function forgetLevelNews() {
  seen = null;
  epoch++;
  if (news.gained || news.up) set({ gained: 0, burst: news.burst, up: null });
}

/** For tests: forget everything. */
export function resetLevelNews() {
  seen = null;
  news = { gained: 0, burst: 0, up: null };
}
