// Drive Mode: the conversation of one drive. It keeps what was said, asks the coach for each next line
// (one short AI call per answer, api/agent.js "drive"), follows what the learner asked for in their own words
// (slower, easier, another topic, another kind of practice, the end), keeps every correction for the report,
// and turns the finished drive into a session in the learner's history, so the learning profile, the Practice
// tab and the records all get it like any other conversation.
// It says nothing and hears nothing itself: the car screen (src/components/CarScreen.tsx) owns the voice and
// the microphone, and asks this for the next line.
import { agentDrive, agentWrap, type ChatLine, type DriveTurn, type Level, type Wrap } from './api';
import { DRIVE_LINES, PREP_MODES, driveLang, isDriveMode, saidRight, type DriveFix, type DriveFix1, type DriveFocus, type DriveMode, type DriveNote, type TalkMode } from './driveCoach';
import { talkSession, type TalkMsg } from './talkSession';
import type { Target, Variety } from './target';
import type { Session } from './types';

/** Lines of the conversation sent with each turn. Older ones are left out (the first lines of a preparation stay). */
const SENT = 14;
/** The first lines of a preparation drive that stay in view: what the meeting or the talk is. */
const SETUP = 8;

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
    return coachSays(L.open[mode]);
  }

  function switchTo(next: DriveMode) {
    mode = next;
    from = msgs.length;
    asked = null;
  }

  /** The learner said something: the coach's next line, and what follows from it. */
  async function answer(said: string): Promise<DriveStep> {
    const before = [...msgs].reverse().find((m) => m.role === 'coach')?.text || '';
    const mine: Extract<TalkMsg, { role: 'me' }> = { id: id(), role: 'me', text: said };
    const history = [...msgs, mine];
    const inMenu = mode === 'menu';
    const prep = !inMenu && PREP_MODES.includes(mode as DriveMode);
    const setup = prep ? history.slice(from, from + SETUP) : [];
    const recent = history.slice(Math.max(prep ? from + SETUP : 0, history.length - SENT));
    // When this fails nothing was kept, so asking for the answer again does not send it twice.
    const got: DriveTurn = await agentDrive(base, level, { drive: mode, focus: focus.map((f) => ({ label: f.label, wrong: f.wrong, right: f.right })), fix, ease, notes: opts.notes, setup: lines(setup), history: lines(recent.length ? recent : [mine]) });
    // The menu is not practice: what was said there is not part of the report.
    if (!inMenu) msgs = [...history];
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
      mine.turn = { reply: got.reply, correction: got.correction, pronunciation: got.pronunciation, phrase: null };
      if (got.weight === 'repeat') asked = c;
    } else if (got.pronunciation) {
      mine.turn = { reply: got.reply, correction: null, pronunciation: got.pronunciation, phrase: null };
    }
    for (const i of got.used) if (focus[i]) { focus[i].used++; step.attempts.push({ skillId: focus[i].skillId, ok: true, prompt: before, answer: said }); }
    for (const i of got.missed) if (focus[i]) { focus[i].missed++; step.attempts.push({ skillId: focus[i].skillId, ok: false, prompt: before, answer: said }); }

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
  /** The kind of drive that was really practised (the last one, when it was changed on the way). */
  const kind = (): DriveMode => (mode === 'menu' ? 'daily' : mode);

  function note(spokeSec: number, totalSec: number, ended?: DriveNote['ended']): DriveNote {
    return {
      mode: kind(),
      spokeSec: Math.round(spokeSec),
      totalSec: Math.round(totalSec),
      turns: turns(),
      corrections: corrections.map((c) => ({ ...c })),
      focus: focus.map((f) => ({ ...f })),
      ...(ended ? { ended } : null),
    };
  }

  /**
   * The finished drive as a session. The summary is asked from the coach once; when that cannot be had (no
   * connection at the end of a drive), the session is saved all the same with what was counted on the phone.
   */
  async function session(n: DriveNote, savedLevel: Level | null): Promise<{ session: Session; wrap: Wrap | null }> {
    let wrap: Wrap | null = null;
    try { wrap = await agentWrap(base, level, lines(msgs.slice(-24))); } catch {}
    const s = talkSession(msgs, wrap || { summary: '', wins: [], next: [], practice: [] }, savedLevel, base.target, base.variety, n.spokeSec);
    return { session: { ...s, drive: n }, wrap };
  }

  return { open, answer, turns, kind, note, session, last: () => [...msgs].reverse().find((m) => m.role === 'coach')?.text || '', mode: () => mode as DriveMode | 'menu', fix: () => fix, talkMode: (): TalkMode | null => (mode === 'menu' || mode === 'cards' ? null : mode) };
}
export type DriveTalk = ReturnType<typeof createDriveTalk>;
