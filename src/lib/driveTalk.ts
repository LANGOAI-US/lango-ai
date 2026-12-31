// Drive Mode: the conversation of one drive. It keeps what was said, asks the coach for each next line
// (one short AI call per answer, api/agent.js "drive"), follows what the learner asked for in their own words
// (slower, easier, another topic, another kind of practice, the end), keeps every correction for the report,
// and turns the finished drive into a session in the learner's history, so the learning profile, the Practice
// tab and the records all get it like any other conversation.
// It says nothing and hears nothing itself: the car screen (src/components/CarScreen.tsx) owns the voice and
// the microphone, and asks this for the next line.
import { agentWrap, post, type AgentBase, type ChatLine, type CoachTurn, type Level, type Wrap } from './api';
import { DRIVE_LINES, PREP_MODES, driveLang, isDriveMode, saidRight, type DriveFix, type DriveFix1, type DriveFocus, type DriveMode, type DriveNote, type TalkMode } from './driveCoach';
import { talkSession, type TalkMsg } from './talkSession';
import type { Target, Variety } from './target';
import type { Session } from './types';

/** One turn of Drive Mode: what the coach says, what the learner asked for in their own words, and the coaching for their line. */
type DriveIntent = 'none' | 'end' | 'slower' | 'faster' | 'easier' | 'harder' | 'again' | 'topic' | 'mistakes' | 'fix_more' | 'fix_less' | 'fix_big' | 'mode';
type DriveTurn = {
  reply: string;
  intent: DriveIntent;
  mode: string | null;
  correction: CoachTurn['correction'];
  weight: 'repeat' | 'recast' | 'later' | null;
  /** Places in `focus` that were used right, and wrong, in the learner's last line. */
  used: number[];
  missed: number[];
  done: boolean;
};
function agentDrive(base: AgentBase, level: Level, body: { drive: string; focus: { label: string; wrong: string; right: string }[]; fix: string; ease: number; notes?: string; setup: ChatLine[]; history: ChatLine[] }) {
  // Shorter than a call's turn: a driver waiting in silence does not know what is happening.
  // No second try here: the car screen asks the driver for the answer again, which is one call and a shorter silence.
  return post<DriveTurn>('/api/agent', { mode: 'drive', ...base, level, ...body }, 25000);
}

/** Lines of the conversation sent with each turn. Older ones are left out (the first lines of a preparation stay). */
const SENT = 14;
/** The first lines of a preparation drive that stay in view: what the meeting or the talk is. */
const SETUP = 8;
/** How much of an answer and of the coach's question is kept with a practice attempt in the learning profile. */
const KEPT = 200;

export type DriveBase = { target: Target; lang: string; variety?: Variety; coach: string; name?: string };
/** One answer checked against a focus point: saved to the learning profile by the screen. */
export type DriveAttempt = { skillId: string; ok: boolean; prompt: string; answer: string };
export type DriveStep = {
  /** What the coach says now. */
  say: string;
  /** The drive is over after this line. */
  end: boolean;
  /** The learner asked for the mistake cards: the screen takes over with those. */
  cards: boolean;
  /** The voice speed they asked for, when it changed. */
  slow: boolean | null;
  attempts: DriveAttempt[];
};

let seq = 0;
const id = () => `d${Date.now().toString(36)}${seq++}`;

export function createDriveTalk(base: DriveBase, level: Level, opts: { mode: DriveMode | 'ask'; fix: DriveFix; focus: DriveFocus[]; notes?: string }) {
  const L = DRIVE_LINES[driveLang(base.target)];
  let mode: DriveMode | 'menu' = opts.mode === 'ask' ? 'menu' : opts.mode;
  let fix = opts.fix;
  let ease = 0;
  let menuTries = 0;
  let msgs: TalkMsg[] = [];
  // The learner's line that is still waiting for the coach's answer. It is kept at once, so ending the drive in
  // that moment does not lose it; said again after a failed call, it takes the place of the first.
  let pending: string | null = null;
  // Which answer is the present one. An answer that comes back after the app was left, or after a newer one, changes nothing.
  let token = 0;
  // The last kind of conversation, for a drive that went on to the mistake cards.
  let lastTalk: TalkMode = opts.mode === 'ask' || opts.mode === 'cards' ? 'daily' : opts.mode;
  // The session this drive is saved as: one id for the whole drive, so saving it again replaces it.
  const sid = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const began = Date.now();
  // Where the present kind of drive began in `msgs`: its first lines are the setup of a preparation.
  let from = 0;
  // The sentence the coach asked them to say again, until they answer.
  let asked: DriveFix1 | null = null;
  const corrections: DriveFix1[] = [];
  const focus = opts.focus.map((f) => ({ ...f, used: 0, missed: 0 }));
  const lines = (list: TalkMsg[]): ChatLine[] => list.map((m) => ({ role: m.role, text: m.text }));
  const coachSays = (text: string) => { msgs = [...msgs, { id: id(), role: 'coach', text }]; return text; };

  /** The coach's first line: the menu when nothing was chosen, otherwise the opening of that kind of drive. */
  function open(name: string): string {
    if (mode === 'menu') return coachSays(L.menu(name));
    if (mode === 'cards') return '';
    if (opts.notes && PREP_MODES.includes(mode)) return coachSays(L.openNotes);
    return coachSays(L.open[mode]);
  }

  function switchTo(next: DriveMode) {
    mode = next;
    if (next !== 'cards') lastTalk = next;
    from = msgs.length;
    asked = null;
  }

  /** The app was left, or the drive ended: an answer still on its way from the coach is dropped when it arrives. */
  const cancel = () => { token++; };

  /** The mistake cards were asked for and there is none: an everyday conversation goes on instead. */
  function fallback(): string {
    switchTo('daily');
    return coachSays(L.menuDefault);
  }

  /**
   * The learner said something: the coach's next line, and what follows from it. Null when this answer was
   * overtaken (the app was left meanwhile, or the drive ended): nothing was changed by it then.
   */
  async function answer(said: string): Promise<DriveStep | null> {
    const mine_ = ++token;
    const before = [...msgs].reverse().find((m) => m.role === 'coach')?.text || '';
    const mine: Extract<TalkMsg, { role: 'me' }> = { id: id(), role: 'me', text: said };
    const inMenu = mode === 'menu';
    // The same answer said again after a call that failed: it replaces the first, so it is never counted twice.
    if (pending) msgs = msgs.filter((m) => m.id !== pending);
    pending = null;
    const history = [...msgs, mine];
    // The menu is not practice: what is said there is not part of the report.
    if (!inMenu) { msgs = history; pending = mine.id; }
    const prep = !inMenu && PREP_MODES.includes(mode as DriveMode);
    const setup = prep ? history.slice(from, from + SETUP) : [];
    const recent = history.slice(Math.max(prep ? from + SETUP : 0, history.length - SENT));
    const got: DriveTurn = await agentDrive(base, level, { drive: mode, focus: focus.map((f) => ({ label: f.label, wrong: f.wrong, right: f.right })), fix, ease, notes: opts.notes, setup: lines(setup), history: lines(recent.length ? recent : [mine]) });
    if (mine_ !== token) return null;
    pending = null;
    const step: DriveStep = { say: got.reply, end: false, cards: false, slow: null, attempts: [] };

    if (inMenu) {
      const want = got.intent === 'mode' && isDriveMode(got.mode) ? got.mode : null;
      if (got.intent === 'end') { step.end = true; return step; }
      if (want === 'cards') { switchTo('cards'); step.cards = true; return step; }
      if (want) { switchTo(want); coachSays(got.reply); return step; }
      // Not understood twice: an everyday conversation starts, so the driver is not kept in a menu.
      if (++menuTries >= 2) { switchTo('daily'); step.say = coachSays(L.menuDefault); }
      return step;
    }

    // The sentence they were asked to say again.
    if (asked) {
      if (saidRight(said, asked.better)) asked.fixed = true;
      asked = null;
    }
    if (got.correction && got.weight) {
      const c: DriveFix1 = { ...got.correction, weight: got.weight };
      corrections.push(c);
      // Nothing is said about pronunciation: these words were written down by a machine in a moving car.
      mine.turn = { reply: got.reply, correction: got.correction, pronunciation: null, phrase: null };
      if (got.weight === 'repeat') asked = c;
    }
    for (const i of got.used) if (focus[i]) { focus[i].used++; step.attempts.push({ skillId: focus[i].skillId, ok: true, prompt: before.slice(0, KEPT), answer: said.slice(0, KEPT) }); }
    for (const i of got.missed) if (focus[i]) { focus[i].missed++; step.attempts.push({ skillId: focus[i].skillId, ok: false, prompt: before.slice(0, KEPT), answer: said.slice(0, KEPT) }); }

    switch (got.intent) {
      case 'end': step.end = true; break;
      case 'slower': step.slow = true; break;
      case 'faster': step.slow = false; break;
      case 'easier': ease = -1; break;
      case 'harder': ease = 1; break;
      case 'fix_more': fix = 'now'; break;
      case 'fix_less': fix = 'after'; break;
      case 'fix_big': fix = 'big'; break;
      case 'mode':
        if (got.mode === 'cards') { switchTo('cards'); step.cards = true; }
        else if (isDriveMode(got.mode)) switchTo(got.mode);
        break;
      default: break;
    }
    if (got.done) step.end = true;
    if (!step.cards) coachSays(got.reply);
    return step;
  }

  const turns = () => msgs.filter((m) => m.role === 'me').length;
  /** The kind of conversation that was practised (the last one, when it was changed on the way). */
  const kind = (): TalkMode => lastTalk;

  /** What happened in the drive up to now. Counted from the same lines the session is made of. */
  function note(spokeSec: number, totalSec: number, ended?: DriveNote['ended']): DriveNote {
    return {
      mode: kind(),
      fix,
      spokeSec: Math.round(spokeSec),
      totalSec: Math.round(totalSec),
      turns: turns(),
      corrections: corrections.map((c) => ({ ...c })),
      focus: focus.map((f) => ({ ...f })),
      ...(ended ? { ended } : null),
    };
  }

  /**
   * The drive as a session, from what is on the phone right now. With no summary from the coach it carries the
   * phone's own counts; the same session (same id) is written again when the summary arrives.
   */
  function snapshot(n: DriveNote, savedLevel: Level | null, wrap: Wrap | null = null): Session {
    const s = talkSession(msgs, wrap || { summary: '', wins: [], next: [], practice: [] }, savedLevel, base.target, base.variety, n.spokeSec);
    return { ...s, id: sid, createdAt: began, drive: n };
  }

  /** The coach's summary of the drive, asked for once at its end. Null when it cannot be had. */
  async function summary(): Promise<Wrap | null> {
    try { return await agentWrap(base, level, lines(msgs.slice(-24))); } catch { return null; }
  }

  return { open, answer, cancel, fallback, turns, kind, note, snapshot, summary, last: () => [...msgs].reverse().find((m) => m.role === 'coach')?.text || '', mode: () => mode as DriveMode | 'menu', fix: () => fix, talkMode: (): TalkMode | null => (mode === 'menu' || mode === 'cards' ? null : mode) };
}
export type DriveTalk = ReturnType<typeof createDriveTalk>;
