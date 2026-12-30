// Lango Pro: what is free, what is paid, and what one person may do right now. Pure and unit tested.
// Everything that decides the offer is in this file, so the price or the free allowance can be changed in
// one place. The server charges the same price (api/_lib/billing.js reads the same setting).
import type { Session } from './types';

const num = (v: string | undefined, fallback: number, max: number) => {
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) && n >= 0 && n <= max ? n : fallback;
};

/** Price for one month, in US dollars. Change EXPO_PUBLIC_PRO_PRICE_USD to change it everywhere. */
export const PRICE_USD = num(process.env.EXPO_PUBLIC_PRO_PRICE_USD, 19.99, 500) || 19.99;
/**
 * Price for one year, paid once, in US dollars. Change EXPO_PUBLIC_PRO_YEAR_USD to change it everywhere; 0 means
 * there is no yearly plan. 180 is 15 a month (the owner's decision, 30 December 2026).
 */
export const YEAR_USD = num(process.env.EXPO_PUBLIC_PRO_YEAR_USD, 180, 5000);
export const HAS_YEAR = YEAR_USD > 0;
/** What the yearly plan comes to for one month. */
export const YEAR_MONTH_USD = YEAR_USD / 12;
/** How much less a year costs than twelve months, in whole percent. 0 when it is not less: then nothing is claimed. */
export const YEAR_SAVE_PCT = HAS_YEAR ? Math.max(0, Math.round((1 - YEAR_USD / (PRICE_USD * 12)) * 100)) : 0;
export type Period = 'month' | 'year';
/** Days of everything, free and without a card, counted from the first day the app is used. 0 turns it off. */
export const TRIAL_DAYS = Math.floor(num(process.env.EXPO_PUBLIC_PRO_TRIAL_DAYS, 7, 90));
/** Recordings a day on the free plan. Practising your own mistakes is never counted. */
// Both limits are checked on the device only. The server does not count yet (see docs/SUBSCRIPTION.md).
export const FREE_RECORDINGS_PER_DAY = 5;
/** The longest one recording may be on the free plan, in seconds. The free days and Pro keep the technical limit. */
export const FREE_RECORDING_MAX_SEC = 300;
export const FREE_RECORDING_MAX_MIN = Math.round(FREE_RECORDING_MAX_SEC / 60);
/** The paywall is off unless this is "on": until then nothing is locked and nothing about Pro is shown. */
export const PAYWALL_SETTING = process.env.EXPO_PUBLIC_PAYWALL === 'on';

export const priceLabel = (usd = PRICE_USD) => `$${Number.isInteger(usd) ? usd : usd.toFixed(2)}`;

/** Minutes of Live Coach a day on the free plan, in seconds. */
export const FREE_LIVE_SEC_PER_DAY = 15 * 60;
export const FREE_LIVE_MIN_PER_DAY = Math.round(FREE_LIVE_SEC_PER_DAY / 60);

/**
 * What the plans decide. On the free plan `record` is counted per day and `live` in seconds per day;
 * `call` (a rehearsal as a call) and `meeting` (Lango in an online meeting) are Pro only.
 */
export type Feature = 'record' | 'call' | 'live' | 'meeting';

/** What the server last said about this account's subscription. */
export type ServerPlan = {
  pro: boolean;
  /** When the paid time ends (ms). */
  until?: number;
  /** false once the person cancelled: Pro stays until `until`, then stops. */
  renews?: boolean;
  status?: string;
};

/** Kept on the device. Every field is optional so an older copy still loads. */
export type PlanState = {
  /** First day this device saw the paywall: the free days count from here. */
  firstSeen?: number;
  server?: ServerPlan | null;
  /** When `server` was last heard from. */
  checkedAt?: number;
  /** Seconds the Live Coach listened on one day (`day` is that day on this device, as 2026-12-30). */
  live?: { day: string; sec: number };
  /** Notes about the free days that the person closed, so they are not shown again. */
  notes?: { soon?: boolean; week?: boolean };
};

const DAY = 86400000;
/** A phone that was offline when the month renewed keeps Pro this long before it has to ask again. */
export const GRACE_MS = 3 * DAY;

export type Level = 'pro' | 'trial' | 'free';

export function levelOf(plan: PlanState | null | undefined, now: number): Level {
  const s = plan?.server;
  if (s?.pro && (s.until == null || s.until + GRACE_MS > now)) return 'pro';
  if (TRIAL_DAYS > 0 && plan?.firstSeen != null && now - plan.firstSeen < TRIAL_DAYS * DAY) return 'trial';
  return 'free';
}

/** Whole free days left, at least 1 while the free days run, 0 after. */
export function trialDaysLeft(plan: PlanState | null | undefined, now: number): number {
  if (TRIAL_DAYS <= 0 || plan?.firstSeen == null) return 0;
  const left = plan.firstSeen + TRIAL_DAYS * DAY - now;
  return left > 0 ? Math.ceil(left / DAY) : 0;
}

/**
 * Voice recordings made today (the Record button and a presentation; not what the Live Coach heard, not
 * practice answers). Sessions are stored newest first, so this stops at the
 * first one from before today. Call it on a tap, not during render.
 */
export function recordingsToday(sessions: Pick<Session, 'createdAt' | 'source' | 'live'>[], now: number): number {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  let n = 0;
  for (const s of sessions) {
    if (s.createdAt < start) break;
    if (s.source === 'voice' && !s.live) n++;
  }
  return n;
}

export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Seconds the Live Coach has listened today. Another day's count is not today's. */
export function liveSecToday(plan: PlanState | null | undefined, now: number): number {
  return plan?.live && plan.live.day === dayKey(now) ? Math.max(0, plan.live.sec) : 0;
}

/** The count after the Live Coach listened `sec` more seconds. */
export function addLiveSec(plan: PlanState, sec: number, now: number): PlanState {
  return { ...plan, live: { day: dayKey(now), sec: Math.round(liveSecToday(plan, now) + Math.max(0, sec)) } };
}

/**
 * May this person use the feature now? `usedToday`: recordings made today for `record`, seconds listened
 * today for `live`.
 */
export function allowed(feature: Feature, level: Level, usedToday = 0): boolean {
  if (level !== 'free') return true;
  if (feature === 'record') return usedToday < FREE_RECORDINGS_PER_DAY;
  if (feature === 'live') return usedToday < FREE_LIVE_SEC_PER_DAY;
  return false;
}

/** How long one recording may run: the free plan's own limit, never more than what one upload can carry. */
export function recordingMaxSec(level: Level, technicalMaxSec: number): number {
  return level === 'free' ? Math.min(FREE_RECORDING_MAX_SEC, technicalMaxSec) : technicalMaxSec;
}

/** How many days before the free days end the reminder starts. */
export const REMIND_DAYS = 2;
/**
 * Which note about the free days Home may show. `soon`: two days are left. `week`: the last free day and the
 * week after it, an invitation to look back at the first week. Each is shown until the person closes it.
 */
export function trialNote(plan: PlanState | null | undefined, now: number): 'soon' | 'week' | null {
  if (TRIAL_DAYS <= 0 || plan?.firstSeen == null || plan.server?.pro) return null;
  const end = plan.firstSeen + TRIAL_DAYS * DAY;
  const left = trialDaysLeft(plan, now);
  if (left === 1 || (left === 0 && now - end < 7 * DAY)) return plan.notes?.week ? null : 'week';
  if (left > 1 && left <= REMIND_DAYS) return plan.notes?.soon ? null : 'soon';
  return null;
}
