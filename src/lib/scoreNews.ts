// What a new score means next to the learner's own earlier ones: their best so far, or higher than last time.
// Only like is compared with like: real saved sessions in the same language and of the same kind (spoken with
// spoken, written with written), each long enough to judge and each scored by the AI (an on-device estimate made
// when the AI could not be reached is never compared). With no such earlier session, or with a score that is not
// higher, it says nothing: the report never invents good news.
// The screen shows it only on a report that was just made, so an old report never keeps a "best" that was beaten.
// No runtime imports, so the unit tests run it directly.
import type { Session } from './types';

export type ScoreNews = { kind: 'best' } | { kind: 'up'; by: number } | null;

/** The same floor as the comparison in the full report (MIN_WORDS in progress.ts). */
const MIN_WORDS = 30;
const spoken = (x: Session) => x.source === 'voice' || x.source === 'talk';
const fair = (x: Session) => x.source !== 'sample' && x.analysis.engine !== 'offline' && (x.wordCount || 0) >= MIN_WORDS;

export function scoreNews(s: Session, sessions: Session[]): ScoreNews {
  if (!fair(s)) return null;
  const lang = s.target || 'en';
  const kind = spoken(s);
  let best = -1;
  let last: Session | null = null;
  for (const x of sessions) {
    if (x.id === s.id || !fair(x) || spoken(x) !== kind || (x.target || 'en') !== lang || x.createdAt >= s.createdAt) continue;
    if (x.analysis.overall > best) best = x.analysis.overall;
    if (!last || x.createdAt > last.createdAt) last = x;
  }
  if (!last) return null;
  const now = s.analysis.overall;
  if (now > best) return { kind: 'best' };
  const by = Math.round((now - last.analysis.overall) * 10) / 10;
  return by >= 0.1 ? { kind: 'up', by } : null;
}
