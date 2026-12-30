// Noticing a call, from one fact only: which other apps have the microphone open right now.
// It reads no sound, no window title and no calendar. Pure, so it can be tested: no timers, no system calls.
//  - An app that holds the microphone for a few seconds is treated as a call (a short blip is not).
//  - When no other app has held it for a few seconds, the call is over.
// Noticing a call never turns the Live Coach on. It only lets the app ask.

/** How long another app must hold the microphone before it counts as a call. */
const START_MS = 5000;
/** How long the microphone must be free of other apps before the call counts as over. */
const END_MS = 8000;

/** Parts of the system that open the microphone for themselves (Siri, dictation, sound effects). Never a call. */
const SYSTEM = ['/System/Library/', '/usr/libexec/', '/usr/sbin/', '/usr/bin/', '/Library/Apple/', '/System/Volumes/Preboot/'];
/** Safari's calls run in this part of the system, so it is the one exception. */
const SAFARI = 'com.apple.WebKit.GPU';
const NAMES = { 'zoom.us': 'Zoom', 'Microsoft Teams': 'Teams', 'Microsoft Teams (work or school)': 'Teams', 'Microsoft Teams classic': 'Teams', 'Google Chrome': 'Chrome', 'Microsoft Edge': 'Edge', 'Webex': 'Webex', 'Cisco Webex Meetings': 'Webex', 'FaceTime': 'FaceTime' };

/** The app a program belongs to, from where it is on disk: the outermost ".app" folder. '' when it has none. */
function appOf(file) {
  const p = String(file || '');
  if (p.includes(SAFARI)) return 'Safari';
  const m = /\/([^/]+)\.app(\/|$)/.exec(p);
  if (!m) return '';
  return NAMES[m[1]] || m[1];
}

/**
 * The other apps that have the microphone open: without Lango itself (`ownRoot` is where this app is on
 * disk), without the system's own listeners, and each app once.
 */
function others(users, ownRoot) {
  const seen = new Set();
  const out = [];
  for (const u of Array.isArray(users) ? users : []) {
    const p = String((u && u.path) || '');
    if (!p) continue;
    if (ownRoot && p.startsWith(ownRoot)) continue;
    if (!p.includes(SAFARI) && SYSTEM.some((s) => p.startsWith(s))) continue;
    const name = appOf(p);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

const idle = () => ({ phase: 'idle', since: 0, app: '' });

/**
 * One look at the microphone. `apps` is what `others` returned, `now` is the time in milliseconds.
 * Returns the next state and, at most, one thing that just happened: a call started or a call ended.
 */
function step(state, apps, now) {
  const busy = apps.length > 0;
  switch (state.phase) {
    case 'idle':
      return { state: busy ? { phase: 'maybe', since: now, app: apps[0] } : state, event: null };
    case 'maybe':
      if (!busy) return { state: idle(), event: null };
      if (now - state.since >= START_MS) { const app = apps.includes(state.app) ? state.app : apps[0]; return { state: { phase: 'call', since: now, app }, event: { type: 'start', app } }; }
      return { state, event: null };
    case 'call':
      return { state: busy ? state : { phase: 'ending', since: now, app: state.app }, event: null };
    case 'ending':
      if (busy) return { state: { phase: 'call', since: state.since, app: state.app }, event: null };
      if (now - state.since >= END_MS) return { state: idle(), event: { type: 'end', app: state.app } };
      return { state, event: null };
    default:
      return { state: idle(), event: null };
  }
}

module.exports = { START_MS, END_MS, appOf, others, idle, step };
