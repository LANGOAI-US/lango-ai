// Car mode: the mistake cards by voice alone, for the time a person spends driving. The learner taps Start
// once, before driving. From then on nothing is tapped and nothing has to be read: for each of their own
// mistakes the coach plays what they said (their own recording when there is one), says the right way, and the
// learner says it. The answer is checked on the phone from what was written down (src/lib/carScript.ts), so no
// AI is asked: a card costs the coach's two lines and one or two short transcriptions.
// It follows the same rules as the two calls: the microphone opens by itself on the learner's turn and closes
// after they have gone quiet (src/lib/turnEnd.ts), never while the coach is talking or while the app is not in
// front; the screen always shows when it is on; End is always there; a take with no voice in it is never sent
// (a phone that reports no loudness cannot show that, so there a take of eight seconds is written down to find out).
// It asks ten cards at most and then ends by itself. Opening this screen starts nothing.
// After Start it never asks for a tap: whatever happens (nothing heard, no connection, the app left for a
// moment) the coach says it out loud, and the drive either goes on or ends by itself.
// On an iPhone or iPad browser it keeps one microphone connection, muted between turns (src/lib/callAudio.ts).
// A web page cannot listen once the phone is locked or the app is left: the start screen says so.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecordingPresets, requestRecordingPermissionsAsync } from 'expo-audio';
import { AudioButton } from '@/components/AudioButton';
import { Button, T, tap } from '@/components/ui';
import { FriendlyError, hasApi, transcribe, type Level, type Wrap } from '@/lib/api';
import { countWords } from '@/lib/analysis';
import { keepRecording } from '@/lib/audioStore';
import { callRecorder, closeCallMic, isApplePhoneWeb, openCallMic } from '@/lib/callAudio';
import { hear, newTurn, openCallMeter, restCallMeter, spoke, wakeCallMeter } from '@/lib/callMeter';
import { CAR_LINES, CAR_TRIES, carDeck, carJudge, carLang, carMinutes, heardCommand, type CarCard } from '@/lib/carScript';
import { playClip, stopClip, useClip } from '@/lib/clips';
import { ensureAiConsent } from '@/lib/consent';
import { DRIVE_FIXES, DRIVE_LINES, DRIVE_MAX_MS, DRIVE_MODES, PREP_MODES, answerBlindMs, answerMaxSec, answerQuietMs, compareDrives, driveFocus, driveGoodbye, driveLang, isDriveMode, type DriveFix, type DriveMode, type DriveNote } from '@/lib/driveCoach';
import { createDriveTalk, type DriveTalk } from '@/lib/driveTalk';
import { dirIcon, getNative, ltr } from '@/lib/i18n';
import { useMicHold } from '@/lib/liveCoach';
import { grow, levelOf } from '@/lib/recorderMeter';
import { VOICES } from '@/lib/scenarios';
import { scoreOf } from '@/lib/score';
import { priority, statusOf } from '@/lib/skills';
import { clipFor, type Clip } from '@/lib/skillText';
import { useStore } from '@/lib/store';
import { colors, radius, shadow } from '@/lib/theme';
import type { Session } from '@/lib/types';
import { useMic } from '@/lib/useMic';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useT } from '@/lib/useT';
import { preloadSpeech, speakAndWait, stopSpeaking } from '@/lib/voice';
import { checkFix } from '@/lib/words';

/** The learner's own recording is played only from a take this short (seconds). */
const OWN_MAX_SEC = 90;
/** Back in the app within this long, the drive goes on by itself. After longer it has ended. */
const AWAY_MAX_MS = 2 * 60 * 1000;
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: 96000 } };
const BY = { statusOf, priority };

type Phase = 'hello' | 'drive' | 'done';
type Busy = null | 'speaking' | 'listening' | 'hearing';
type Outcome = 'right' | 'wrong' | 'skipped';
/** What a finished conversation drive shows once the car is parked. */
type Report = { session: Session; wrap: Wrap | null; note: DriveNote };
type Result = { card: CarCard; outcome: Outcome; /** The learner's own recording of the right sentence, kept on this device. */ audio: string | null; /** Where the mistake is in their earlier recording, found once when the card was answered. */ before: Clip | null };

/** What each kind of drive is called, and its picture. The names are translated where they are shown. */
const MODE_UI: Record<DriveMode | 'ask', { name: string; about: string; icon: keyof typeof Ionicons.glyphMap }> = {
  ask: { name: 'Ask me when I start', about: 'You say what you want, in your own words', icon: 'chatbubble-ellipses' },
  daily: { name: 'Everyday conversation', about: 'An easy talk about your day', icon: 'cafe' },
  mistakes: { name: 'My mistakes', about: 'A conversation built around your own mistakes', icon: 'construct' },
  cards: { name: 'Mistake cards', about: 'Hear your sentence, then say it the right way', icon: 'albums' },
  meeting: { name: 'Prepare a meeting', about: 'Lango plays the person you will meet', icon: 'people' },
  presentation: { name: 'Prepare a presentation', about: 'Say your opening, then answer hard questions', icon: 'easel' },
  interview: { name: 'Job interview', about: 'Real interview questions, one at a time', icon: 'briefcase' },
  business: { name: 'Business English', about: 'Short situations from work', icon: 'business' },
  fluency: { name: 'Fluency', about: 'Speak smoothly, with fewer filler words', icon: 'pulse' },
  free: { name: 'Free conversation', about: 'Any subject you choose', icon: 'chatbubbles' },
};
const FIX_UI: Record<DriveFix, string> = { after: 'The mistakes that matter', now: 'Every mistake', big: 'Only my biggest mistakes' };
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

let seq = 0;
const newId = () => `car-${Date.now().toString(36)}${seq++}`;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The screen stays lit during a drive, where the browser can do that. The browser lets go of it whenever the page is hidden. */
type Lit = { released?: boolean; release: () => Promise<void> };
let lit: Lit | null = null;
let wantLit = false;
async function keepLit(on: boolean) {
  if (Platform.OS !== 'web') return;
  wantLit = on;
  try {
    if (!on) { const was = lit; lit = null; await was?.release(); return; }
    if (lit && !lit.released) return;
    const lock = (navigator as unknown as { wakeLock?: { request: (kind: 'screen') => Promise<Lit> } }).wakeLock;
    const got = (await lock?.request('screen')) || null;
    // Ended while the browser was still answering: nothing stays lit.
    if (!wantLit) { await got?.release(); return; }
    lit = got;
  } catch {}
}

export default function CarScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const { profile, patchProfile, learning, sessions, recordSkill, addSession, draftSession, updateSession, verifySaved } = useStore();
  const { target, variety } = usePracticeLanguage();
  const L = CAR_LINES[carLang(target)];
  const D = DRIVE_LINES[driveLang(target)];
  const savedLevel = profile?.levels?.[target];
  const level: Level = savedLevel || (profile?.santa?.level?.cefr as Level | null | undefined) || 'B1';
  const voice = VOICES.find((v) => v.key === profile?.coach) || VOICES[0];

  const [phase, setPhase] = useState<Phase>('hello');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState('');
  // What was chosen before driving: the kind of drive, how much is corrected, and notes for a meeting or a talk.
  const saved = profile?.drive;
  const [choice, setChoice] = useState<DriveMode | 'ask'>(saved?.mode === 'ask' || isDriveMode(saved?.mode) ? saved!.mode! : 'ask');
  const [fix, setFix] = useState<DriveFix>(saved?.fix && DRIVE_FIXES.includes(saved.fix) ? saved.fix : 'after');
  const [notes, setNotes] = useState('');
  // The kind of drive under way, for the screen. `cards` is the card drill; anything else is a conversation.
  const [kind, setKind] = useState<DriveMode | 'menu'>('cards');
  const kindNow = useRef<DriveMode | 'menu'>('cards');
  const talk = useRef<DriveTalk | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [saving, setSaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [online, setOnline] = useState(true);
  const startedAt = useRef(0);
  const spokeSec = useRef(0);
  // Why a conversation drive ended, when it was not the learner who ended it. And whether it was saved: once only.
  const endWhy = useRef<DriveNote['ended']>(undefined);
  const kept = useRef(false);
  // The length of the last answer, taken back when that answer has to be said again.
  const lastTake = useRef(0);
  // The answer under way ended by going quiet, so its last moments were silence and not speech.
  const endedQuiet = useRef(false);
  // The cards of this drive, fixed when it starts: answering one must not reorder the rest.
  const [now] = useState(() => Date.now());
  const ready = useMemo(() => carDeck(learning, target, now, BY), [learning, target, now]);
  const focus = useMemo(() => driveFocus(learning, target, now, BY), [learning, target, now]);
  const setMode = (k: DriveMode | 'menu') => { kindNow.current = k; setKind(k); };
  const talking = () => kindNow.current !== 'cards';
  const [deck, setDeck] = useState<CarCard[]>([]);
  const cards = useRef<CarCard[]>([]);
  const [at, setAt] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const done_ = useRef<Result[]>([]);
  const cardAt = useRef(0);
  const tries = useRef(0);
  const points = useMemo(() => scoreOf(learning, statusOf, target).points, [learning, target]);
  const pointsAtStart = useRef(0);
  // The latest saved data, for the steps that run long after the render that started them.
  const data = useRef({ learning, sessions });
  useEffect(() => { data.current = { learning, sessions }; });

  const live = useRef(true);
  const lock = useRef(false);
  const ended = useRef(true);
  const misses = useRef(0);
  // Times nothing was heard on this card, cards in a row with nothing heard, right answers in a row, and lines in a row that could not be said.
  const unheard = useRef(0);
  const quietRow = useRef(0);
  const streak = useRef(0);
  const mute = useRef(0);
  const onlyNoise = useRef(false);
  // Which drive this is. A step of a drive that was ended never touches the next one ("Another drive").
  const gen = useRef(0);
  const same = (g: number) => live.current && !ended.current && gen.current === g;
  // The app was left during the drive: nothing is said, asked or heard until the person is back.
  const away = useRef(false);
  const leftAt = useRef(0);

  const [ownRecorder] = useState(callRecorder);
  const mic = useMic(PRESET, { recorder: ownRecorder });
  const { meter } = mic;
  const listening = busy === 'listening';
  const seconds = meter.status.seconds;
  useMicHold(phase === 'drive'); // no Live Coach during a drive, so it never records the coach or the answers
  const keepRef = useRef<() => void>(() => {});
  const clip = useClip();
  const clipNow = useRef(clip);
  useEffect(() => { clipNow.current = clip; });
  useEffect(() => () => {
    live.current = false;
    // The screen was left in the middle of a conversation: what was said is still saved.
    if (!ended.current) keepRef.current();
    stopSpeaking();
    stopClip();
    restCallMeter();
    keepLit(false);
  }, []);

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/learn'));
  /** A take is not kept once it has been written down (or thrown away). */
  const release = (uri: string | null | undefined) => {
    if (Platform.OS === 'web' && uri?.startsWith('blob:')) { try { URL.revokeObjectURL(uri); } catch {} }
  };
  const clipOf = (c: CarCard) => clipFor(data.current.sessions.find((s) => s.id === c.sessionId), c.span, c.quote);

  /** Asks for the microphone while the tap on Start is still fresh, without recording anything. */
  async function askForMic(): Promise<boolean> {
    try {
      if (Platform.OS !== 'web') return (await requestRecordingPermissionsAsync()).granted;
      if (isApplePhoneWeb()) { await openCallMic(); return true; }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((x) => x.stop());
      return true;
    } catch {
      return false;
    }
  }

  /** The coach says one line. Nothing is shown to read. A drive that cannot be heard is no use at the wheel: it ends. */
  async function say(text: string, g: number) {
    if (!same(g)) return;
    setBusy('speaking');
    const how = await speakAndWait(newId(), text, target, voice.key, () => same(g)).catch(() => 'silent' as const);
    if (!same(g)) return;
    setBusy(null);
    mute.current = how === 'silent' ? mute.current + 1 : 0;
    if (mute.current >= 2) { setError(t('The voice could not be played, so the drive ended.')); finish(); }
  }

  /** The learner's own recording of the mistake. False when there is none to play here: the coach then quotes it. */
  async function playOwn(c: CarCard, g: number): Promise<boolean> {
    // During a drive an iPhone browser plays through the call's one output; another player there can be turned down.
    if (ownRecorder) return false;
    const from = data.current.sessions.find((s) => s.id === c.sessionId);
    // A browser has to unpack a whole recording to play a part of it, and a long one is far too heavy to
    // unpack card after card with nobody looking: the coach quotes the words then.
    if (!from || (from.durationSec ?? OWN_MAX_SEC + 1) > OWN_MAX_SEC) return false;
    const own = clipFor(from, c.span, c.quote);
    // The whole recording is never played at the wheel: only the words, or the sentence they were in.
    if (!own || own.exact === 'full' || own.start == null || own.end == null) return false;
    await say(L.youSaidThis, g);
    if (!same(g)) return true;
    const key = newId();
    setBusy('speaking');
    // Storage that does not answer must not leave the drive silent.
    const ok = await Promise.race([playClip(key, own.audio, own.start, own.end, { restart: true, exact: own.exact === 'words' }), wait(4000).then(() => false)]);
    if (!ok) { stopClip(); if (same(g)) setBusy(null); return false; }
    const until = Date.now() + (own.end - own.start + 4) * 1000;
    await wait(300);
    while (same(g) && (clipNow.current.playing === key || clipNow.current.loading === key) && Date.now() < until) await wait(120);
    if (clipNow.current.playing === key || clipNow.current.loading === key) stopClip();
    if (same(g)) setBusy(null);
    return true;
  }

  /** A card: what they said, then the right way, then their turn. */
  async function present(i: number, g: number) {
    const c = cards.current[i];
    if (!c || !same(g)) return;
    cardAt.current = i;
    tries.current = 0;
    unheard.current = 0;
    setAt(i);
    preloadSpeech(L.sayIt(c.fix), target, voice.key);
    if (!(await playOwn(c, g))) await say(L.youSaid(c.quote), g);
    await say(L.sayIt(c.fix), g);
    if (same(g)) yourTurn(g);
  }

  function note(card: CarCard, outcome: Outcome, audio: string | null = null) {
    const before = clipOf(card);
    done_.current = [...done_.current, { card, outcome, audio, before: before && before.exact !== 'full' ? before : null }];
    setResults(done_.current);
  }

  /** After a card: the next one, or the end of the drive. */
  async function next(g: number) {
    if (!same(g)) return;
    const i = cardAt.current + 1;
    if (i < cards.current.length) return present(i, g);
    const right = done_.current.filter((r) => r.outcome === 'right').length;
    await say(L.done(right, cards.current.length), g);
    if (same(g)) finish();
  }

  async function start() {
    if (lock.current || (choice === 'cards' && !ready.length)) return;
    wakeCallMeter(); // inside the tap, before anything is awaited
    lock.current = true;
    try {
      // Nothing the person says goes anywhere before they agree.
      if (!(await ensureAiConsent(profile, patchProfile))) { restCallMeter(); return; }
      tap('medium');
      setError('');
      if (!(await askForMic())) { restCallMeter(); setError(t('Car mode needs the microphone. Allow it and try again.')); return; }
      if (!live.current) return;
      keepLit(true);
      ended.current = false;
      away.current = false;
      gen.current++;
      misses.current = 0;
      quietRow.current = 0;
      streak.current = 0;
      mute.current = 0;
      done_.current = [];
      cards.current = ready;
      cardAt.current = 0;
      pointsAtStart.current = points;
      startedAt.current = Date.now();
      spokeSec.current = 0;
      endWhy.current = undefined;
      kept.current = false;
      talk.current = null;
      setReport(null);
      setElapsed(0);
      setResults([]);
      setDeck(ready);
      setAt(0);
      setMode(choice === 'ask' ? 'menu' : choice);
      // The choice is remembered for the next drive. Notes are not kept: they are for this drive only.
      if (saved?.mode !== choice || saved?.fix !== fix) patchProfile({ drive: { mode: choice, fix } });
      setPhase('drive');
    } finally {
      lock.current = false;
    }
    const g = gen.current;
    const name = (profile?.name || '').trim().split(/\s+/)[0] || '';
    if (choice === 'cards') {
      preloadSpeech(L.right[0], target, voice.key);
      await say(L.intro(name), g);
      await present(0, g);
      return;
    }
    // A conversation: the coach talks with them. The first line is fixed, so opening a drive asks no AI.
    const tk = createDriveTalk({ target, lang: getNative(), variety, coach: voice.name, name }, level, { mode: choice, fix, focus, notes: PREP_MODES.includes(choice as DriveMode) ? notes.trim() : '' });
    talk.current = tk;
    const first = tk.open(name);
    preloadSpeech(first, target, voice.key);
    await say(D.hello(name), g);
    await say(first, g);
    if (same(g)) yourTurn(g);
  }

  /** The mistake cards, asked for in the middle of a conversation. With no card to ask, the conversation goes on. */
  async function beginCards(g: number) {
    if (!cards.current.length) { const line = talk.current!.fallback(); setMode('daily'); await say(line, g); if (same(g)) yourTurn(g); return; }
    setMode('cards');
    await say(L.intro(''), g);
    await present(0, g);
  }

  /**
   * One answer in a conversation: the coach's next line is asked for (one short AI call), what the learner
   * asked for in their own words is followed, and the microphone opens again when the coach has spoken.
   */
  async function converse(g: number, said: string) {
    const tk = talk.current;
    if (!tk || !same(g)) return;
    setBusy('hearing');
    let step;
    try { step = await tk.answer(said); } catch (e) {
      if (!same(g)) return;
      // One lost answer does not end the drive: the coach asks for it once more. Not when the server asks to wait.
      const limited = e instanceof FriendlyError && e.code === 'rate_limited';
      // The answer will be said again and takes the place of this one: its time is not counted twice.
      if (!limited && misses.current < 1) { misses.current++; spokeSec.current = Math.max(0, spokeSec.current - lastTake.current); await say(D.unheard, g); if (same(g)) yourTurn(g); return; }
      endWhy.current = 'trouble';
      return giveUp(g, D.endTrouble, e instanceof FriendlyError ? e.message : t('Lango could not answer, so the drive ended.'));
    }
    // Overtaken (the app was left, or the drive ended, before the coach answered): it changed nothing.
    if (!step) return;
    // What this answer showed about the learner's own mistakes goes into the learning profile.
    for (const a of step.attempts) {
      if (data.current.learning.skills.some((x) => x.id === a.skillId)) recordSkill(a.skillId, { id: newId(), at: Date.now(), via: 'voice', ok: a.ok, prompt: a.prompt, answer: a.answer, audio: null });
    }
    if (step.slow != null && (profile?.slowVoice === true) !== step.slow) patchProfile({ slowVoice: step.slow });
    if (!same(g)) return;
    misses.current = 0;
    const now = tk.mode();
    if (now !== kindNow.current && now !== 'cards') setMode(now);
    await say(step.say, g);
    if (!same(g)) return;
    if (step.cards) return beginCards(g);
    if (step.end) return endTalk(g);
    if (Date.now() - startedAt.current > DRIVE_MAX_MS) { endWhy.current = 'time'; await say(D.timeUp, g); return endTalk(g); }
    yourTurn(g);
  }

  const noteNow = () => talk.current!.note(spokeSec.current, (Date.now() - startedAt.current) / 1000, endWhy.current);

  /** The end of a conversation, said out loud: how long, what was fixed, one thing to remember. Then the report is made. */
  async function endTalk(g: number) {
    if (!talk.current || !same(g)) return;
    await say(driveGoodbye(noteNow(), target).join(' '), g);
    if (same(g)) finish();
  }

  /**
   * The conversation is written to the learner's history from what is on the phone, at once. It is the same
   * session each time (one id for the drive), so writing it again replaces it. While the drive is under way it
   * is only kept (`draft`); the finished drive is read into the learning profile, once.
   * With no answer in it there is nothing to save.
   */
  function saveNow(draft: boolean): { session: Session; note: DriveNote } | null {
    const tk = talk.current;
    if (!tk || !tk.turns()) return null;
    const n = noteNow();
    const session = tk.snapshot(n, savedLevel ? level : null);
    if (draft) draftSession(session); else addSession(session);
    return { session, note: n };
  }

  /** The end of a conversation drive: it is saved first, then the coach's summary is asked for once and added to it. */
  function keep() {
    const tk = talk.current;
    if (!tk || kept.current) return;
    kept.current = true;
    tk.cancel();
    const now = saveNow(false);
    if (!now) return;
    // Only this drive's own screen is touched: "Another drive" may have started a new one meanwhile.
    const mine = () => live.current && talk.current === tk;
    if (mine()) { setReport({ ...now, wrap: null }); setSaving(true); }
    // A phone with no room left: the report then says that it is not saved.
    verifySaved(() => true).then((ok) => { if (!ok && mine()) setError(t('This drive could not be saved on this phone.')); });
    tk.summary().then((wrap) => {
      if (!wrap) return;
      const session = tk.snapshot(now.note, savedLevel ? level : null, wrap);
      // Only when the session is still there: a report the learner deleted meanwhile is not brought back.
      updateSession(session.id, session);
      if (mine()) setReport({ session, wrap, note: now.note });
    }).finally(() => { if (mine()) setSaving(false); });
  }

  /** The learner's turn: the microphone opens a moment after the coach stops talking. */
  function yourTurn(g: number, after = 150) {
    setTimeout(() => { if (same(g)) listenRef.current(g); }, after);
  }

  async function listen(g: number) {
    if (lock.current || !same(g)) return;
    // It never opens the microphone while the app is not in front.
    if (AppState.currentState !== 'active') return;
    const r = await mic.start();
    if (!live.current) return;
    if (r === 'recording') {
      // Ended, or the app left, while it was starting: close it, send nothing.
      if (!same(g) || AppState.currentState !== 'active') { release((await mic.stop())?.uri); return; }
      setBusy('listening');
      tap('medium');
    } else if (!same(g)) return;
    // Right after the voice a phone can refuse the microphone for a moment: it tries once more.
    // Or it is still putting the last take away ('busy').
    else if ((r === 'failed' || r === 'busy') && misses.current < 2) { misses.current++; yourTurn(g, 900); }
    else { endWhy.current = 'trouble'; giveUp(g, talking() ? D.endTrouble : L.endTrouble, t('The microphone could not be turned on again, so the drive ended.')); }
  }

  /** The drive cannot go on. It says so out loud and ends by itself: the driver is never asked to touch the phone. */
  async function giveUp(g: number, line: string, why: string) {
    if (!same(g)) return;
    setBusy(null);
    setError(why); // shown on the summary, for when the car is parked
    await say(line, g);
    if (same(g)) finish();
  }

  /**
   * Nothing was heard. The coach says the sentence once more and listens again; the second time the card is left
   * for another day. Two cards in a row like that and the drive ends by itself, so the microphone never stays
   * open in a car where nobody is answering.
   */
  async function missed(g: number) {
    if (!same(g) || away.current) return;
    setBusy(null);
    streak.current = 0;
    if (talking()) {
      // In a conversation: the coach asks once more, in the same words. Silent again, and the drive ends by itself.
      if (++quietRow.current >= 2) { endWhy.current = 'quiet'; return giveUp(g, D.endQuiet, t('Lango could not hear you, so the drive ended.')); }
      await say(D.unheard, g);
      const again = talk.current?.last();
      if (again) await say(again, g);
      if (same(g)) yourTurn(g);
      return;
    }
    const c = cards.current[cardAt.current];
    if (++unheard.current < 2) { await say(L.unheard(c.fix), g); if (same(g)) yourTurn(g); return; }
    note(c, 'skipped');
    if (++quietRow.current >= 2) return giveUp(g, L.endQuiet, t('Lango could not hear you, so the drive ended.'));
    // On the last card there is no next one to announce.
    if (cardAt.current + 1 < cards.current.length) await say(L.unheardNext, g);
    await next(g);
  }

  /** The answer is over (silence, the time limit, or a tap): it is written down and checked on the phone. */
  async function done() {
    const g = gen.current;
    if (lock.current || !same(g)) return;
    lock.current = true;
    let uri: string | null = null;
    // What follows the answer, run once the take has been put away.
    let then: (() => Promise<void> | void) | null = null;
    try { run: {
      const take = await mic.stop();
      uri = take?.uri ?? null;
      if (!take || !same(g)) return;
      if (!uri || take.duration < 0.6) { then = () => missed(g); break run; }
      setBusy('hearing');
      const res = await transcribe(uri, target, true);
      if (!same(g)) return;
      const said = res.text.trim();
      if (countWords(said) < 1) { then = () => missed(g); break run; }
      quietRow.current = 0;
      if (talking()) {
        // The silence that ended the answer is not speaking time.
        const tail = endedQuiet.current ? (answerQuietMs(kindNow.current === 'menu' ? 'daily' : kindNow.current) || 0) / 1000 : 0;
        lastTake.current = Math.max(0.5, take.duration - tail);
        spokeSec.current += lastTake.current;
        // "Stop" is followed at once, on the phone. Everything else they ask for is understood by the coach.
        if (heardCommand(said, target) === 'stop') then = () => endTalk(g);
        else then = () => converse(g, said);
        break run;
      }
      misses.current = 0;
      const c = cards.current[cardAt.current];
      const v = carJudge(c, said, target, checkFix);
      if (v.kind === 'command') {
        if (v.command === 'stop') then = async () => { await say(L.stopped, g); if (same(g)) finish(); };
        else if (v.command === 'skip') then = async () => { note(c, 'skipped'); await say(L.skipped, g); await next(g); };
        else then = async () => { await say(L.sayIt(c.fix), g); if (same(g)) yourTurn(g); };
      } else if (v.kind === 'right') {
        // Kept with the card, so before and after can be heard once the car is parked. Only while the card
        // is still in the profile (another device may have changed it), so no file is left with no owner.
        const known = data.current.learning.skills.some((s) => s.id === c.skillId);
        const audio = known ? await keepRecording(uri, `skill-${newId()}`) : null;
        if (known) recordSkill(c.skillId, { id: newId(), at: Date.now(), via: 'voice', ok: true, prompt: c.fix, answer: said, audio });
        // Saved, so it is on the summary too, even if the app was left in this moment: the card is not asked again.
        if (known && live.current && !ended.current) note(c, 'right', audio);
        if (!same(g)) return;
        if (!known) note(c, 'right', audio);
        tap('success');
        const row = ++streak.current;
        then = async () => { await say(row === 3 ? L.streak : L.right[done_.current.length % L.right.length], g); await next(g); };
      } else if (++tries.current < CAR_TRIES) {
        streak.current = 0;
        then = async () => { await say(L.again(c.fix), g); if (same(g)) yourTurn(g); };
      } else {
        recordSkill(c.skillId, { id: newId(), at: Date.now(), via: 'voice', ok: false, prompt: c.fix, answer: said, audio: null });
        note(c, 'wrong');
        then = async () => { await say(L.later, g); await next(g); };
      }
    } } catch (e) {
      // One lost answer does not end the drive: the coach asks for it once more. Not when the server asks to wait.
      const limited = e instanceof FriendlyError && e.code === 'rate_limited';
      const c = cards.current[cardAt.current];
      const conv = talking();
      if (!limited && misses.current < 1) then = async () => { misses.current++; await say(conv ? D.unheard : L.unheard(c.fix), g); if (same(g)) yourTurn(g); };
      else then = () => giveUp(g, conv ? ((endWhy.current = 'trouble'), D.endTrouble) : L.endTrouble, e instanceof FriendlyError ? e.message : t('Lango could not check your answers, so the drive ended.'));
    } finally {
      release(uri);
      if (gen.current === g) lock.current = false;
    }
    if (then && same(g)) await then();
  }

  /** Closes the microphone and throws the take away: nothing is sent. */
  async function micOff() {
    const g = gen.current;
    if (lock.current) return;
    lock.current = true;
    let take;
    try { take = await mic.stop(); release(take?.uri); } finally { if (gen.current === g) lock.current = false; }
    // Nothing was recording any more (the app was just left): there is no turn to speak of.
    if (take) missed(g);
  }

  /** The phone took the microphone away in the middle of an answer (Siri, a phone call, a headset). */
  async function lost() {
    const g = gen.current;
    if (lock.current) return;
    if (!onlyNoise.current) { done(); return; }
    lock.current = true;
    let take;
    try { take = await mic.stop(); release(take?.uri); } finally { if (gen.current === g) lock.current = false; }
    if (take) missed(g);
  }

  /** The end of the drive, by itself or with End: everything is closed and the summary is shown. */
  function finish() {
    if (ended.current) return;
    ended.current = true;
    gen.current++;
    // A step of this drive that is still waiting for an answer no longer holds anything.
    lock.current = false;
    stopSpeaking();
    stopClip();
    mic.cancel();
    if (mic.live()) mic.stop().then((x) => release(x?.uri), () => {});
    restCallMeter();
    keepLit(false);
    setBusy(null);
    keep();
    if (live.current) setPhase('done');
  }

  const listenRef = useRef(listen);
  const lostRef = useRef(lost);
  const doneRef = useRef(done);
  const micOffRef = useRef(micOff);
  const finishRef = useRef(finish);
  const backRef = useRef(back);
  useEffect(() => { keepRef.current = keep; });
  useEffect(() => { listenRef.current = listen; doneRef.current = done; micOffRef.current = micOff; lostRef.current = lost; finishRef.current = finish; backRef.current = back; });

  // It notices when the answer is over: a voice, then a silence. The loudness is read five times a second into
  // plain variables, so the screen is not redrawn by it.
  useEffect(() => {
    if (!listening) return;
    const began = Date.now();
    const turnState = newTurn(began, answerQuietMs(kindNow.current === 'menu' ? 'daily' : kindNow.current));
    let peak = 0;
    let gone = 0;
    let blind = 0;
    const blindMs = answerBlindMs(kindNow.current === 'menu' ? 'daily' : kindNow.current);
    endedQuiet.current = false;
    onlyNoise.current = false;
    const own = openCallMeter(mic.recorder);
    const id = setInterval(() => {
      // A phone that reports no loudness cannot show whether anything was said. So that nothing has to be
      // tapped at the wheel, the take then ends after a fixed time and is written down to find out.
      const dark = () => { if (++blind >= 15 && Date.now() - began >= blindMs) { clearInterval(id); doneRef.current(); } };
      let st;
      try { st = mic.recorder.getStatus(); } catch { dark(); return; }
      if (ownRecorder) {
        gone = st.isRecording ? 0 : gone + 1;
        if (gone >= 8) { clearInterval(id); onlyNoise.current = !spoke(turnState); lostRef.current(); return; }
      }
      const a = own?.read() ?? null;
      const b = st.metering ?? null;
      const db = a == null ? b : b == null ? a : Math.max(a, b);
      if (db == null || db <= -159) { dark(); return; }
      blind = 0;
      const lv = levelOf(db);
      peak = Math.max(peak, lv);
      const heardNow = hear(turnState, lv, Date.now());
      onlyNoise.current = !spoke(turnState);
      if (heardNow === 'done') { clearInterval(id); endedQuiet.current = true; doneRef.current(); }
      // Nothing like a voice for a long while: the microphone is closed and nothing is sent. With a faint
      // sound, which may be a quiet voice over the road, it stays on until the time limit.
      else if (heardNow === 'nothing' && peak < 0.14) { clearInterval(id); micOffRef.current(); }
    }, 200);
    return () => { clearInterval(id); own?.close(); };
  }, [listening, mic.recorder, ownRecorder]);

  /** Back in the app: the coach says so, says the sentence again and listens. Nothing has to be tapped. */
  async function back() {
    if (ended.current || !away.current) return;
    // Gone for long: the drive is over, and nothing starts talking or listening by itself.
    if (Date.now() - leftAt.current > AWAY_MAX_MS) { endWhy.current = 'left'; finish(); return; }
    // Each return is a new step: one that was still under way from a moment ago is dropped.
    const g = ++gen.current;
    if (ownRecorder) {
      try { await openCallMic(); } catch {
        // Left again while the phone was still connecting it: the next return tries again.
        if (gen.current !== g || AppState.currentState !== 'active') return;
        setError(t('The microphone could not be turned on again, so the drive ended.'));
        finish();
        return;
      }
    }
    if (!same(g) || AppState.currentState !== 'active') return;
    away.current = false;
    keepLit(true);
    misses.current = 0;
    unheard.current = 0;
    if (talking()) {
      await say(D.back, g);
      const again = talk.current?.last();
      if (again) await say(again, g);
      if (same(g)) yourTurn(g);
      return;
    }
    await say(L.back, g);
    const c = cards.current[cardAt.current];
    // The card was already answered when the app was left: the next one.
    if (done_.current.some((r) => r.card === c)) return next(g);
    await say(L.sayIt(c.fix), g);
    if (same(g)) yourTurn(g);
  }

  // The length of a conversation drive, once a second. And whether the phone has a connection (web tells us).
  useEffect(() => {
    if (phase !== 'drive') return;
    const id = setInterval(() => { if (kindNow.current !== 'cards' && !away.current) setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)); }, 1000);
    return () => clearInterval(id);
  }, [phase]);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const set = () => setOnline(navigator.onLine !== false);
    set();
    window.addEventListener('online', set);
    window.addEventListener('offline', set);
    return () => { window.removeEventListener('online', set); window.removeEventListener('offline', set); };
  }, []);

  // Leaving the app during a drive stops it at once: the voice and any recording stop, the microphone is closed
  // and that take is thrown away, and every step that was under way is dropped. Nothing is heard while the app is
  // not in front. Back within two minutes, the drive goes on by itself; after longer, it has ended.
  useEffect(() => {
    if (phase !== 'drive') return;
    const sub = AppState.addEventListener('change', (s) => {
      if (ended.current) return;
      if (s === 'active') { backRef.current(); return; }
      // A phone can tell this twice (inactive, then background): the drive is saved on the first.
      const first = !away.current;
      if (first) leftAt.current = Date.now();
      away.current = true;
      gen.current++;
      lock.current = false;
      // A phone may never show this page again: what was said so far is saved now, and an answer on its way is dropped.
      talk.current?.cancel();
      if (first && !kept.current) saveNow(true);
      stopSpeaking();
      stopClip();
      mic.cancel();
      if (mic.live()) mic.stop().then((x) => release(x?.uri), () => {});
      closeCallMic();
      setBusy(null);
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // A drive left for good (the phone locked, another app in front) ends after two minutes, so nothing stays awake.
  useEffect(() => {
    if (phase !== 'drive') return;
    const id = setInterval(() => { if (away.current && Date.now() - leftAt.current > AWAY_MAX_MS) { endWhy.current = 'left'; finishRef.current(); } }, 30000);
    return () => clearInterval(id);
  }, [phase]);

  // An answer that reaches the time limit ends by itself, and is handled like one ended with a tap.
  useEffect(() => {
    if (listening && seconds >= answerMaxSec(kindNow.current === 'menu' ? 'daily' : kindNow.current)) {
      if (onlyNoise.current) micOff();
      else done();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, listening]);

  if (phase === 'done' && (report || (talk.current && !results.length))) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 28 }} showsVerticalScrollIndicator={false}>
          <View style={styles.page}>
            <T w="extrabold" size={26} style={{ lineHeight: 34 }} accessibilityRole="header">{t('Your drive')}</T>
            {error ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{error}</T> : null}
            {results.length ? <T w="semibold" size={14} style={{ marginTop: 6 }}>{t('Mistake cards')}: {t('{right} of {n} said right', { right: results.filter((r) => r.outcome === 'right').length, n: results.length })}</T> : null}
            {report ? <DriveReport report={report} sessions={sessions} target={target} writing={saving} /> : <T size={14} color={colors.inkSoft} style={{ marginTop: 6 }}>{t('Lango heard no answer in this drive, so there is no report.')}</T>}
            {report ? <Button label={t('Open the full report')} icon="arrow-forward" onPress={() => router.replace(`/session/${report.session.id}`)} style={{ marginTop: 18 }} /> : null}
            <Button label={t('Open Practice')} variant={report ? 'secondary' : 'primary'} onPress={() => router.replace('/learn')} style={{ marginTop: 8 }} />
            <Button label={t('Another drive')} variant="secondary" onPress={() => { stopClip(); setError(''); talk.current = null; setReport(null); setPhase('hello'); }} style={{ marginTop: 8 }} />
          </View>
        </ScrollView>
      </View>
    );
  }

  if (phase === 'done') {
    const right = results.filter((r) => r.outcome === 'right').length;
    const gained = Math.max(0, points - pointsAtStart.current);
    return (
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 28 }} showsVerticalScrollIndicator={false}>
          <View style={styles.page}>
            <T w="extrabold" size={26} style={{ lineHeight: 34 }} accessibilityRole="header">{t('Your drive')}</T>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 2 }}>
              {results.length ? t('{right} of {n} said right', { right, n: results.length }) : t('No card was finished this time.')}
              {gained ? ` · ${t('+{n} points', { n: gained })}` : ''}
            </T>
            {error ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{error}</T> : null}
            {results.map((r, k) => {
              const tone = r.outcome === 'right' ? colors.good : r.outcome === 'wrong' ? colors.grammar : colors.inkFaint;
              return (
                <View key={r.card.skillId} style={styles.row}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name={r.outcome === 'right' ? 'checkmark-circle' : r.outcome === 'wrong' ? 'refresh-circle' : 'play-skip-forward-circle'} size={20} color={tone} />
                    <T w="semibold" size={12} color={colors.inkSoft}>{t(r.outcome === 'right' ? 'Said right' : r.outcome === 'wrong' ? 'Comes back another day' : 'Skipped')}</T>
                  </View>
                  <View style={styles.pair}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={11} w="bold" color={colors.inkFaint}>{t('BEFORE')}</T>
                      <T size={14} color="#A8201F" style={{ textDecorationLine: 'line-through' }} content>{ltr(r.card.quote)}</T>
                    </View>
                    {r.before ? <AudioButton compact id={`car-b-${k}`} audio={r.before.audio} start={r.before.start} end={r.before.end} label={t('Hear your mistake')} tone="bad" /> : null}
                  </View>
                  <View style={styles.pair}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={11} w="bold" color={colors.inkFaint}>{t('AFTER')}</T>
                      <T w="semibold" size={15} color="#146C3A" content>{ltr(r.card.fix)}</T>
                    </View>
                    <AudioButton compact id={`car-a-${k}`} audio={r.audio} label={t('Hear yourself now')} tone="good" />
                  </View>
                </View>
              );
            })}
            {results.length ? <T size={12} color={colors.inkSoft} style={{ marginTop: 12 }}>{t('Checked from what Lango heard you say. A speaker button plays your own voice.')}</T> : null}
            <Button label={t('Open Practice')} icon="arrow-forward" onPress={() => router.replace('/learn')} style={{ marginTop: 18 }} />
            {ready.length ? <Button label={t('Another drive')} variant="secondary" onPress={() => { stopClip(); setError(''); talk.current = null; setPhase('hello'); }} style={{ marginTop: 8 }} /> : null}
          </View>
        </ScrollView>
      </View>
    );
  }

  if (phase === 'hello') {
    const canStart = choice !== 'cards' || ready.length > 0;
    const prep = PREP_MODES.includes(choice as DriveMode);
    return (
      <LinearGradient colors={DARK} style={styles.fill}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.page}>
            <Pressable onPress={() => { tap(); leave(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.topBtn}>
              <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.white} />
            </Pressable>
            <View style={styles.badge}><Ionicons name="car-sport" size={34} color={colors.white} /></View>
            <T w="extrabold" size={28} color={colors.white} style={{ marginTop: 14, lineHeight: 36 }} accessibilityRole="header">{t('Drive Mode')}</T>
            <T size={15} color={SOFT} style={{ marginTop: 4, lineHeight: 22 }}>{t('Your speaking coach for the road. You talk, Lango answers out loud. Nothing to tap and nothing to read.')}</T>

            {!hasApi ? (
              <T size={14} color={colors.white} style={{ marginTop: 20, textAlign: 'center' }}>{t('The AI coach is not connected in this build.')}</T>
            ) : (
              <>
                <T w="bold" size={13} color={SOFT} style={{ marginTop: 20 }}>{t('WHAT TO PRACTISE')}</T>
                <View style={styles.modes} accessibilityRole="radiogroup">
                  {(['ask', ...DRIVE_MODES] as const).map((k) => {
                    const on = choice === k;
                    return (
                      <Pressable key={k} onPress={() => { tap(); setChoice(k); setError(''); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={t(MODE_UI[k].name)} style={[styles.mode, on && styles.modeOn]}>
                        <View style={[styles.stepIcon, on && { backgroundColor: colors.brand }]}><Ionicons name={MODE_UI[k].icon} size={17} color={colors.white} /></View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <T w="bold" size={14} color={colors.white}>{t(MODE_UI[k].name)}</T>
                          <T size={12} color={SOFT} style={{ lineHeight: 17 }}>{t(MODE_UI[k].about)}</T>
                        </View>
                        <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? colors.white : 'rgba(255,255,255,0.5)'} />
                      </Pressable>
                    );
                  })}
                </View>

                {choice === 'cards' && !ready.length ? (
                  <View style={styles.empty}>
                    <T w="semibold" size={15} color={colors.white} style={{ textAlign: 'center' }}>{t('No cards for the car yet')}</T>
                    <T size={13} color={SOFT} style={{ textAlign: 'center', marginTop: 4 }}>{t('Car mode uses the mistakes Lango found in your own recordings. Record a conversation first.')}</T>
                    <Button label={t('Record a practice')} icon="mic" onPress={() => router.replace('/practice')} style={{ marginTop: 14, alignSelf: 'stretch' }} />
                  </View>
                ) : null}

                {prep ? (
                  <>
                    <T w="bold" size={13} color={SOFT} style={{ marginTop: 18 }}>{t('NOTES FOR THE COACH (OPTIONAL)')}</T>
                    <TextInput
                      value={notes}
                      onChangeText={(v) => setNotes(v.slice(0, 900))}
                      placeholder={t('Who you meet, what it is about, what you want. Write it before you drive.')}
                      placeholderTextColor="rgba(255,255,255,0.5)"
                      multiline
                      accessibilityLabel={t('Notes for the coach')}
                      style={styles.notes}
                    />
                  </>
                ) : null}

                {choice !== 'cards' ? (
                  <>
                    <T w="bold" size={13} color={SOFT} style={{ marginTop: 18 }}>{t('LANGO CORRECTS')}</T>
                    <View style={styles.chips} accessibilityRole="radiogroup">
                      {DRIVE_FIXES.map((k) => (
                        <Pressable key={k} onPress={() => { tap(); setFix(k); }} accessibilityRole="radio" accessibilityState={{ selected: fix === k }} style={[styles.chip, fix === k && styles.chipOn]}>
                          <T w="semibold" size={13} color={colors.white}>{t(FIX_UI[k])}</T>
                        </Pressable>
                      ))}
                      <Pressable onPress={() => { tap(); patchProfile({ slowVoice: !(profile?.slowVoice === true) }); }} accessibilityRole="switch" accessibilityState={{ checked: profile?.slowVoice === true }} style={[styles.chip, profile?.slowVoice === true && styles.chipOn]}>
                        <Ionicons name="speedometer" size={14} color={colors.white} />
                        <T w="semibold" size={13} color={colors.white}>{t('Slower voice')}</T>
                      </Pressable>
                    </View>
                    {choice === 'mistakes' || choice === 'ask' || choice === 'daily' ? (
                      <T size={12} color={SOFT} style={{ marginTop: 10, lineHeight: 18 }}>
                        {focus.length ? t('From your own recordings, Lango will work on: {list}', { list: focus.map((f) => f.label || f.right).join(', ') }) : t('Lango knows no mistakes of yours yet. It will note the ones it hears in this drive.')}
                      </T>
                    ) : null}
                  </>
                ) : null}

              </>
            )}
            {error ? <T size={13} color="#FFD3DC" style={{ textAlign: 'center', marginTop: 10 }} accessibilityLiveRegion="polite">{error}</T> : null}

            <View style={styles.rules}>
              <Rule icon="shield-checkmark" text={t('Choose and tap Start before you drive. After that, keep your eyes on the road. Lango cannot know whether you are driving.')} />
              <Rule icon="mic" text={t('After Start, the microphone turns on by itself on your turn and off when you stop talking. The screen shows when it is on.')} />
              {ownRecorder ? <Rule icon="phone-portrait" text={t('Your phone shows its microphone sign for the whole drive, but Lango can only hear you on your turn.')} /> : null}
              {choice !== 'cards' ? <Rule icon="cloud-upload" text={t('What you say is written down and sent to the AI coach to answer you. The sound is not kept. The conversation is saved in your records.')} /> : null}
              <Rule icon="hand-left" text={t('You never have to touch the phone. If Lango cannot hear you or cannot check an answer, it says so and ends by itself.')} />
              <Rule icon="sunny" text={t('Keep Lango open on the screen. It cannot listen when the phone is locked or another app is in front. Back within two minutes, it goes on by itself.')} />
              {choice === 'cards'
                ? <Rule icon="chatbubble-ellipses" text={t('On your turn you can also say "{skip}", "{repeat}" or "{stop}".', { skip: L.commands.skip[0], repeat: L.commands.repeat[0], stop: L.commands.stop[0] })} />
                : <Rule icon="chatbubble-ellipses" text={t('Ask in your own words, on your turn: speak slower, make it easier, change the topic, correct me more, or end the session. Lango listens only after it has finished talking.')} />}
            </View>
          </View>
        </ScrollView>
        {hasApi && canStart ? (
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.page}>
              <Pressable onPress={start} accessibilityRole="button" accessibilityLabel={t('Start the drive')} style={({ pressed }) => [styles.startBtn, { opacity: pressed ? 0.9 : 1 }]}>
                <Ionicons name={dirIcon('play')} size={20} color={colors.white} />
                <T w="bold" size={17} color={colors.white}>{t('Start the drive')}</T>
              </Pressable>
              <T w="semibold" size={12} color={colors.white} style={{ textAlign: 'center', marginTop: 6 }}>
                {choice === 'cards'
                  ? (ready.length === 1 ? t('1 card, about 1 minute') : carMinutes(ready.length) === 1 ? t('{n} cards, about 1 minute', { n: ready.length }) : t('{n} cards, about {m} minutes', { n: ready.length, m: carMinutes(ready.length) }))
                  : t('Up to 20 minutes')} · {t('Voice: {name} (AI)', { name: voice.name })}
              </T>
            </View>
          </View>
        ) : null}
      </LinearGradient>
    );
  }

  const conv = kind !== 'cards';
  const status = t(listening ? 'Your turn' : busy === 'hearing' ? (conv ? 'Thinking...' : 'Checking...') : busy === 'speaking' ? 'Listen' : 'Get ready');
  const hint = listening ? t(conv ? 'The microphone is on. Answer when you are ready.' : 'The microphone is on. Say the sentence.') : busy === 'speaking' ? t('{name} is talking (AI voice)', { name: voice.name }) : '';
  return (
    <LinearGradient colors={DARK} style={styles.fill}>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="car-sport" size={20} color={colors.white} />
          <T w="bold" size={16} color={colors.white} numberOfLines={1}>{conv ? t(MODE_UI[kind === 'menu' ? 'ask' : kind].name) : t('Car mode')}</T>
        </View>
        {conv
          ? <T w="bold" size={16} color={colors.white} accessibilityLabel={t('Length of the drive')}>{clock(elapsed)}</T>
          : <T w="bold" size={16} color={colors.white} accessibilityLabel={t('Card {i} of {n}', { i: at + 1, n: deck.length })}>{at + 1} / {deck.length}</T>}
      </View>
      {conv
        ? <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.min(100, (elapsed * 1000 / DRIVE_MAX_MS) * 100)}%` }]} /></View>
        : <View style={styles.bar}><View style={[styles.barFill, { width: `${(results.length / Math.max(1, deck.length)) * 100}%` }]} /></View>}
      {!online ? (
        <View style={styles.offline} accessibilityLiveRegion="polite"><Ionicons name="cloud-offline" size={14} color={colors.white} /><T w="semibold" size={12} color={colors.white}>{t('No connection')}</T></View>
      ) : null}

      <View style={[styles.fill, styles.center, { paddingHorizontal: 20 }]}>
        <Pressable
          onPress={() => { if (listening) done(); }}
          disabled={!listening}
          accessibilityRole="button"
          accessibilityLabel={t(listening ? 'Done talking' : 'Drive Mode')}
          style={styles.center}
        >
          {listening ? <Animated.View style={[styles.pulse, { transform: [{ scale: grow(meter.level, 0.35) }] }]} /> : null}
          <View style={[styles.circle, listening && styles.circleOn]}>
            {busy === 'hearing' ? <ActivityIndicator size="large" color={colors.white} /> : <Ionicons name={listening ? 'mic' : 'volume-high'} size={76} color={colors.white} />}
          </View>
        </Pressable>
        <T w="extrabold" size={34} color={colors.white} style={{ marginTop: 26, textAlign: 'center', lineHeight: 44 }} accessibilityLiveRegion="polite">{status}</T>
        <View style={{ minHeight: 44, marginTop: 4, alignItems: 'center' }}>
          {listening ? (
            <View style={styles.sign}><View style={styles.dot} /><T w="semibold" size={14} color={colors.white}>{hint}</T></View>
          ) : hint ? <T w="semibold" size={14} color={SOFT} style={{ textAlign: 'center' }}>{hint}</T> : null}
        </View>
        {error ? <T size={13} color="#FFD3DC" style={{ textAlign: 'center', marginTop: 6 }} numberOfLines={3} accessibilityLiveRegion="polite">{error}</T> : null}
        {conv ? <T size={13} color={SOFT} style={{ textAlign: 'center', marginTop: 10 }}>{t('Say "end the session" to stop')}</T> : null}
      </View>

      <View style={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 20 }}>
        <Pressable onPress={() => { tap('medium'); finish(); }} accessibilityRole="button" accessibilityLabel={t('End the drive')} style={({ pressed }) => [styles.endBtn, { opacity: pressed ? 0.88 : 1 }]}>
          <Ionicons name="stop" size={24} color={colors.white} />
          <T w="bold" size={19} color={colors.white}>{t('End the drive')}</T>
        </Pressable>
      </View>
    </LinearGradient>
  );
}

/** What a conversation drive left behind, for when the car is parked. Every number is from this drive or from saved ones. */
function DriveReport({ report, sessions, target, writing }: { report: Report; sessions: Session[]; target: string; writing: boolean }) {
  const { t } = useT();
  const { session: s, wrap, note } = report;
  const cmp = useMemo(() => compareDrives(s, sessions, target), [s, sessions, target]);
  const fillers = s.analysis.fillers.reduce((n, f) => n + f.count, 0);
  const said = note.corrections.filter((c) => c.weight !== 'later');
  const later = note.corrections.filter((c) => c.weight === 'later');
  const worked = note.focus.filter((f) => f.used || f.missed);
  const why = note.ended === 'time' ? t('It reached 20 minutes and ended by itself.') : note.ended === 'left' ? t('The app was left for more than two minutes, so it ended.') : '';
  return (
    <View>
      <T size={14} color={colors.inkSoft} style={{ marginTop: 2 }}>{t(MODE_UI[note.mode].name)} · {t('{n} min', { n: Math.max(1, Math.round(note.totalSec / 60)) })}</T>
      {why ? <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{why}</T> : null}
      <View style={styles.stats}>
        <Stat n={clock(note.spokeSec)} label={t('Your answers')} />
        <Stat n={String(s.wordCount)} label={t('Words')} />
        <Stat n={String(note.turns)} label={t('Answers')} />
        <Stat n={String(fillers)} label={t('Filler words')} />
      </View>
      {wrap?.summary ? <T size={14} style={{ marginTop: 14, lineHeight: 21 }} content>{wrap.summary}</T> : writing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 }}><ActivityIndicator size="small" color={colors.brand} /><T size={13} color={colors.inkSoft}>{t('The coach is writing its summary...')}</T></View>
      ) : !wrap ? <T size={13} color={colors.inkSoft} style={{ marginTop: 14 }}>{t('The coach could not write a summary (no connection), but the drive is saved.')}</T> : null}
      {wrap?.wins.length ? (
        <View style={styles.row}>
          <T w="bold" size={12} color={colors.inkFaint}>{t('WHAT WENT WELL')}</T>
          {wrap.wins.map((w) => <T key={w} size={14} style={{ marginTop: 4, lineHeight: 20 }} content>{w}</T>)}
        </View>
      ) : null}
      {worked.length ? (
        <View style={styles.row}>
          <T w="bold" size={12} color={colors.inkFaint}>{t('YOUR OWN MISTAKES, IN THIS DRIVE')}</T>
          {worked.map((f) => (
            <View key={f.skillId} style={{ marginTop: 8 }}>
              <T w="semibold" size={14} content>{ltr(f.right)}</T>
              <T size={12} color={colors.inkSoft}>{t('In your own sentences: right {a}, wrong {b}', { a: f.used, b: f.missed })}</T>
            </View>
          ))}
        </View>
      ) : null}
      {said.length ? (
        <View style={styles.row}>
          <T w="bold" size={12} color={colors.inkFaint}>{t('CORRECTED DURING THE DRIVE')}</T>
          {said.map((c, k) => <Fix key={k} said={c.said} better={c.better} why={c.why} good={c.fixed ? t('You said it again, right') : ''} />)}
        </View>
      ) : null}
      {later.length ? (
        <View style={styles.row}>
          <T w="bold" size={12} color={colors.inkFaint}>{t('SMALLER THINGS, KEPT FOR NOW')}</T>
          {later.map((c, k) => <Fix key={k} said={c.said} better={c.better} why={c.why} good="" />)}
        </View>
      ) : null}
      {!note.corrections.length ? <T size={13} color={colors.inkSoft} style={{ marginTop: 14 }}>{t('Lango found nothing to correct in what it heard.')}</T> : null}
      {cmp ? (
        <View style={styles.row}>
          <T w="bold" size={12} color={colors.inkFaint}>{t('COMPARED WITH YOUR LAST DRIVES')}</T>
          <T size={14} style={{ marginTop: 4, lineHeight: 20 }}>
            {t(cmp.better ? 'Fewer corrections than before: {now} for every 100 words, against {before} in your last {n} drives.' : cmp.same ? 'About the same as before: {now} corrections for every 100 words, against {before} in your last {n} drives.' : 'More corrections than before: {now} for every 100 words, against {before} in your last {n} drives.', { now: cmp.now, before: cmp.before, n: cmp.drives })}
          </T>
        </View>
      ) : null}
      {wrap?.next.length ? (
        <View style={styles.row}>
          <T w="bold" size={12} color={colors.inkFaint}>{t('NEXT')}</T>
          {wrap.next.map((w) => <T key={w} size={14} style={{ marginTop: 4, lineHeight: 20 }} content>{w}</T>)}
        </View>
      ) : null}
      <T size={12} color={colors.inkSoft} style={{ marginTop: 12, lineHeight: 18 }}>{t('From what Lango heard you say, written down by a machine in a car. It cannot judge your accent. Your mistakes are now in Practice as cards.')}</T>
    </View>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <View style={styles.stat}>
      <T w="extrabold" size={18}>{n}</T>
      <T size={11} color={colors.inkSoft} style={{ textAlign: 'center' }}>{label}</T>
    </View>
  );
}

function Fix({ said, better, why, good }: { said: string; better: string; why: string; good: string }) {
  return (
    <View style={{ marginTop: 10 }}>
      <T size={14} color="#A8201F" style={{ textDecorationLine: 'line-through' }} content>{ltr(said)}</T>
      <T w="semibold" size={15} color="#146C3A" content>{ltr(better)}</T>
      {why ? <T size={12} color={colors.inkSoft} style={{ lineHeight: 17 }} content>{why}</T> : null}
      {good ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}><Ionicons name="checkmark-circle" size={14} color={colors.good} /><T w="semibold" size={12} color={colors.good}>{good}</T></View> : null}
    </View>
  );
}

function Rule({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={16} color={SOFT} style={{ marginTop: 2 }} />
      <T size={12} color={SOFT} style={{ flex: 1, minWidth: 0, lineHeight: 18 }}>{text}</T>
    </View>
  );
}

const DARK: [string, string] = ['#232849', '#0D0F1F'];
/** Words on the dark background that are not the main ones. Light enough to read there. */
const SOFT = '#D5D8EC';

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  page: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  topBtn: { width: 48, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.16)', marginHorizontal: 20, marginTop: 12, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.good },
  badge: { width: 68, height: 68, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  steps: { marginTop: 18, gap: 10 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12 },
  stepIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  startBtn: { height: 58, borderRadius: radius.pill, backgroundColor: '#15803D', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  footer: { paddingHorizontal: 20, paddingTop: 12, backgroundColor: '#0D0F1F', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  empty: { marginTop: 20, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: radius.lg, padding: 18 },
  rules: { marginTop: 22, gap: 10 },
  modes: { marginTop: 8, gap: 6 },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1.5, borderColor: 'transparent', minHeight: 52 },
  modeOn: { backgroundColor: 'rgba(255,255,255,0.16)', borderColor: colors.white },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1.5, borderColor: 'transparent' },
  chipOn: { backgroundColor: 'rgba(255,255,255,0.2)', borderColor: colors.white },
  notes: { marginTop: 8, minHeight: 84, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.1)', color: colors.white, padding: 12, fontSize: 14, textAlignVertical: 'top' },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 10, paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: 'rgba(168,32,31,0.85)' },
  stats: { flexDirection: 'row', gap: 8, marginTop: 14 },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 4 },
  circle: { width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 3, borderColor: 'rgba(255,255,255,0.4)', alignItems: 'center', justifyContent: 'center' },
  circleOn: { backgroundColor: colors.brand, borderColor: colors.white },
  pulse: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(236,45,94,0.4)' },
  sign: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF5A7E' },
  endBtn: { height: 68, borderRadius: radius.pill, backgroundColor: '#C62828', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  row: { marginTop: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 8, ...shadow },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
