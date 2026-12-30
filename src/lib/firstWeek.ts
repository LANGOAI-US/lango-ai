// What one person really did in a stretch of days (their free week), counted from what is stored on this
// device: their sessions and their practice answers. Pure and unit tested. Nothing here is estimated: a number
// that cannot be counted is not shown.
import type { Learning, Session } from './types';

export type FirstWeek = {
  /** Recordings and conversations that were coached (a recording, a talk, or what the Live Coach heard). */
  recordings: number;
  /** Minutes of those, rounded: the length recorded, which for the Live Coach includes other people and pauses. */
  minutes: number;
  /** Corrections the coach gave in them (counted by the caller's `corrections`, in the app `mistakesIn` of skills.ts). */
  corrections: number;
  /** Practice answers given, and how many of them were right. */
  answers: number;
  right: number;
};

export function firstWeek(sessions: Session[], learning: Learning | undefined, from: number, to: number, corrections: (s: Session) => number): FirstWeek {
  const out: FirstWeek = { recordings: 0, minutes: 0, corrections: 0, answers: 0, right: 0 };
  let sec = 0;
  for (const s of sessions) {
    if (s.createdAt < from) break; // stored newest first
    if (s.createdAt >= to || s.source === 'sample') continue;
    out.corrections += corrections(s);
    if (s.source === 'text') continue;
    out.recordings += 1;
    sec += s.durationSec || 0;
  }
  out.minutes = Math.round(sec / 60);
  for (const k of learning?.skills || []) {
    for (const a of k.attempts || []) {
      if (a.at < from || a.at >= to || a.via === 'recording') continue;
      out.answers += 1;
      if (a.ok) out.right += 1;
    }
  }
  return out;
}
