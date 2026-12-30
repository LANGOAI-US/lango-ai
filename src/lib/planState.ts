// The subscription as this device knows it. Read from the device's own storage when the app opens (no
// network): the server's word arrives with the account sync that already runs for signed-in people, after a
// payment, and when the Pro page asks. Nothing here calls the server by itself.
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FREE_LIVE_SEC_PER_DAY, PAYWALL_SETTING, addLiveSec, allowed, levelOf, liveSecToday, recordingMaxSec, recordingsToday, trialDaysLeft, trialNote, type Feature, type Level, type PlanState, type ServerPlan } from './plan';
import type { Session } from './types';

/**
 * Payment runs on the website (Stripe). The phone store apps would need Apple's and Google's own purchase
 * systems, which are not built, so there the paywall stays off and nothing is locked.
 */
export const PAYWALL_ON = PAYWALL_SETTING && Platform.OS === 'web';

const KEY = 'lango:pro';
let state: PlanState = {};
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
// What usePlan hands out, worked out when something changes (not while a screen is drawing). The gates
// below read the clock themselves, so free days that end while the app is open still end.
type View = {
  plan: PlanState; on: boolean; level: Level; daysLeft: number;
  /** false until the device's storage was read: show no plan before that, it would be a guess. */
  ready: boolean;
  /** A note about the free days for Home, or null. */
  note: 'soon' | 'week' | null;
  /** The renewal date is in the future and the last payment went through, so it can be shown as a fact. */
  dateKnown: boolean;
};
const viewOf = (): View => {
  const now = Date.now();
  const s = state.server;
  return {
    plan: state, on: PAYWALL_ON, ready: loaded, level: PAYWALL_ON ? levelOf(state, now) : 'pro', daysLeft: trialDaysLeft(state, now),
    note: PAYWALL_ON && loaded ? trialNote(state, now) : null,
    dateKnown: !!s?.pro && !!s.until && s.until > now && s.status !== 'past_due',
  };
};
let view: View = { plan: state, on: PAYWALL_ON, ready: false, level: PAYWALL_ON ? 'free' : 'pro', daysLeft: 0, note: null, dateKnown: false };
const emit = () => { view = viewOf(); listeners.forEach((l) => l()); };
// The free days can end, or a note can become due, while the app stays open. Coming back to the app is when
// that is looked at again: no timer, and screens are told only when something they show really changed.
if (PAYWALL_ON && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !loaded) return;
    const next = viewOf();
    if (next.level !== view.level || next.daysLeft !== view.daysLeft || next.note !== view.note || next.dateKnown !== view.dateKnown) emit();
  });
}
const persist = () => { AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {}); };

export function loadPlan(): Promise<void> {
  if (loaded) return Promise.resolve();
  return (loading ??= (async () => {
    let saved: PlanState = {};
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) saved = JSON.parse(raw) || {};
    } catch {}
    // Whatever the server said while this was loading wins over the saved copy.
    const early = state.server !== undefined;
    state = { ...saved, ...state };
    const first = PAYWALL_ON && state.firstSeen == null;
    if (first) state = { ...state, firstSeen: Date.now() };
    if (first || early) persist();
    loaded = true;
    emit();
  })());
}

let newestAsk = 0;
/**
 * The server's answer about this account (null: no subscription, or signed out). `askedAt` is when the
 * question was sent: an answer to an older question never replaces the answer to a newer one. Coming back
 * from the payment page, the app's opening sync and the payment check run side by side, and the sync may
 * have been answered from before the payment was stored.
 */
export function notePlan(server: ServerPlan | null | undefined, askedAt = Date.now()) {
  if (server === undefined || askedAt < newestAsk) return;
  newestAsk = askedAt;
  const next = server ? { pro: !!server.pro, until: server.until, renews: server.renews, status: server.status } : null;
  const was = state.server;
  const same = was !== undefined && (next === null ? was === null : !!was && was.pro === next.pro && was.until === next.until && was.renews === next.renews && was.status === next.status);
  if (same) return;
  state = { ...state, server: next, checkedAt: Date.now() };
  if (loaded) persist();
  emit();
}

export const getPlan = () => state;
export const currentLevel = (now = Date.now()): Level => (PAYWALL_ON ? levelOf(state, now) : 'pro');

const sub = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snap = () => view;

export function usePlan(): View {
  useEffect(() => { loadPlan(); }, []);
  return useSyncExternalStore(sub, snap, snap);
}

/**
 * Call inside the tap that starts a paid feature. True: go on. False: the caller opens the Pro page.
 * With the paywall off this is always true. It waits for nothing, so the microphone can still open inside the tap.
 */
export function mayUse(feature: Feature, sessions: Pick<Session, 'createdAt' | 'source' | 'live'>[] = []): boolean {
  // Not read from storage yet (the first instant after the app opens): never lock on a guess.
  if (!PAYWALL_ON || !loaded) return true;
  const now = Date.now();
  const level = levelOf(state, now);
  if (level !== 'free') return true;
  return allowed(feature, level, feature === 'record' ? recordingsToday(sessions, now) : feature === 'live' ? liveSecToday(state, now) : 0);
}

/**
 * How long the take that starts now may run. Like `mayUse`, it never shortens on a guess: before the
 * device's storage is read, and with the paywall off, it is the technical limit.
 */
export function takeMaxSec(technicalMaxSec: number): number {
  if (!PAYWALL_ON || !loaded) return technicalMaxSec;
  return recordingMaxSec(levelOf(state, Date.now()), technicalMaxSec);
}

/**
 * The Live Coach listened for `sec` seconds (called by its engine when a part ends, never from a screen).
 * Only counted on the free plan, where the minutes are limited.
 */
export function noteLiveListened(sec: number) {
  if (!PAYWALL_ON || !loaded || !(sec > 0)) return;
  const now = Date.now();
  if (levelOf(state, now) !== 'free') return;
  state = addLiveSec(state, sec, now);
  persist();
}

/** Seconds of Live Coach left today. Infinity when nothing limits it. */
export function liveLeftSec(): number {
  if (!PAYWALL_ON || !loaded) return Infinity;
  const now = Date.now();
  if (levelOf(state, now) !== 'free') return Infinity;
  return Math.max(0, FREE_LIVE_SEC_PER_DAY - liveSecToday(state, now));
}

/** The person closed a note about the free days (or opened what it pointed to): it is not shown again. */
export function closeNote(which: 'soon' | 'week') {
  if (!loaded || state.notes?.[which]) return;
  state = { ...state, notes: { ...state.notes, [which]: true } };
  persist();
  emit();
}
