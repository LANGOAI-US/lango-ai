// Drive Mode: what the talking coach of car mode needs to know that is not the conversation itself. Which
// kinds of drive there are, what the coach says to open each one (fixed lines in the language being learned,
// so opening a drive asks no AI), which of the learner's own mistakes a drive works on, what is said out loud
// at the end, and what goes into the report. Pure, with no runtime imports, so the unit tests run it directly:
// callers pass in `statusOf` and `priority` from skills.ts.
import type { Learning, Session, Skill, SkillStatus } from './types';

export type DriveLang = 'en' | 'ar' | 'fr' | 'es' | 'de';
/** `cards`: the mistake cards said back one by one, checked on the phone with no AI (src/lib/carScript.ts). */
export type DriveMode = 'cards' | 'mistakes' | 'daily' | 'free' | 'business' | 'fluency' | 'presentation' | 'meeting' | 'interview';
/** Every kind of drive with a conversation in it. */
export type TalkMode = Exclude<DriveMode, 'cards'>;
export const DRIVE_MODES: DriveMode[] = ['daily', 'mistakes', 'cards', 'meeting', 'presentation', 'interview', 'business', 'fluency', 'free'];
export const isDriveMode = (v: unknown): v is DriveMode => DRIVE_MODES.includes(v as DriveMode);
/** Drives that first ask what the meeting or the talk is: those first lines stay in view for the whole drive. */
export const PREP_MODES: DriveMode[] = ['presentation', 'meeting', 'interview'];

/** How much the coach corrects out loud. The learner can set it before driving, or say it during the drive. */
export type DriveFix = 'now' | 'after' | 'big';
export const DRIVE_FIXES: DriveFix[] = ['after', 'now', 'big'];
/** What the learner chose for Drive Mode, kept in their profile. Every field is optional: older profiles have none. A slower voice is the app's own setting (`slowVoice`). */
export type DriveSettings = { mode?: DriveMode | 'ask'; fix?: DriveFix };

/** A conversation drive ends by itself after this long: voice is the app's largest cost, and a commute is not endless. */
export const DRIVE_MAX_MS = 20 * 60 * 1000;
/** The longest one answer may be, in seconds. A presentation opening is asked for "in about a minute". */
export const answerMaxSec = (mode: DriveMode) => (mode === 'cards' ? 15 : mode === 'presentation' || mode === 'fluency' ? 75 : 45);
/**
 * On a phone that reports no loudness the end of an answer cannot be noticed, so the take ends after this long
 * and is written down. A conversation gets more than one sentence said back does, so it is not cut short.
 */
export const answerBlindMs = (mode: DriveMode) => (mode === 'cards' ? 8000 : mode === 'presentation' || mode === 'fluency' ? 45000 : 20000);
/** How long a silence ends an answer, in milliseconds: a conversation needs more patience than saying one sentence back. */
export const answerQuietMs = (mode: DriveMode) => (mode === 'cards' ? undefined : mode === 'presentation' || mode === 'fluency' ? 3200 : 2600);

/** One of the learner's own repeated mistakes that a drive works on. */
export type DriveFocus = { skillId: string; label: string; wrong: string; right: string };
type By = { statusOf: (s: Skill) => SkillStatus; priority: (s: Skill, now: number) => number };

/**
 * The three mistakes that matter most now: the learner's own, not mastered, in the language being practised,
 * in the order the Practice tab uses. Filler words are left out: the fluency drive is for those.
 */
export function driveFocus(l: Learning | undefined, target: string, now: number, by: By, max = 3): DriveFocus[] {
  const out: { f: DriveFocus; p: number }[] = [];
  for (const s of l?.skills || []) {
    if (s.target !== target || s.category === 'filler' || by.statusOf(s) === 'mastered') continue;
    const e = s.examples.find((x) => x.quote && x.fix && x.quote.trim().toLowerCase() !== x.fix.trim().toLowerCase());
    if (e) out.push({ f: { skillId: s.id, label: s.label || '', wrong: e.quote, right: e.fix }, p: by.priority(s, now) });
  }
  return out.sort((a, b) => b.p - a.p).slice(0, max).map((x) => x.f);
}

type Lines = {
  /** The spoken menu, when the learner did not choose a drive before starting. */
  menu: (name: string) => string;
  /** Said when the answer to the menu could not be understood twice: an everyday conversation starts. */
  menuDefault: string;
  /** The first line of each kind of drive. It ends with the first question. */
  open: Record<TalkMode, string>;
  /** Said before the first line: nothing has to be touched, and how to stop. */
  hello: (name: string) => string;
  /** The opening of a preparation when the learner wrote notes before driving: it does not ask what they wrote. */
  openNotes: string;
  /** Nothing was heard after the coach spoke: the coach asks once more. */
  unheard: string;
  endQuiet: string;
  endTrouble: string;
  back: string;
  /** The drive reached its time limit. */
  timeUp: string;
  /** The end, said out loud: minutes talked, then what to remember. */
  bye: (minutes: number) => string;
  fixed: (n: number) => string;
  remember: (wrong: string, right: string) => string;
  report: string;
};

const hi = (word: string, name: string) => (name ? `${word} ${name}. ` : '');

export const DRIVE_LINES: Record<DriveLang, Lines> = {
  en: {
    hello: (n) => `${hi('Hi', n)}Drive mode is on. Keep your eyes on the road, you only talk. Say end the session when you want to stop.`,
    openNotes: 'I have the notes you wrote for this. Tell me when you are ready, and we begin.',
    menu: () => 'What would you like to do? We can just talk, work on your mistakes, or get you ready for a meeting, a presentation or an interview.',
    menuDefault: "Let's just talk then. How is your day going so far?",
    open: {
      daily: "Let's have an easy chat. How is your day going so far?",
      free: 'We can talk about anything you like. What would you like to talk about?',
      mistakes: "Let's work on your own mistakes, in a normal conversation. First, tell me, what did you do yesterday?",
      business: "Let's practise English for work. First, tell me in two sentences what your job is.",
      fluency: "Let's work on speaking smoothly. Talk for about half a minute about your morning. Go ahead.",
      presentation: "Let's get your presentation ready. What is it about?",
      meeting: "Let's get you ready for your meeting. Who are you meeting?",
      interview: "Let's practise your interview. What job is it for?",
    },
    unheard: 'I did not hear you. Take your time, and answer when you can.',
    endQuiet: 'I still cannot hear you, so I am ending the drive here. Your report is saved for when you park.',
    endTrouble: 'I cannot go on right now, so I am ending the drive here. Drive safely.',
    back: 'Welcome back. Let us go on.',
    timeUp: 'That is twenty minutes, so we stop here for today.',
    bye: (m) => (m >= 2 ? `We talked for ${m} minutes. Well done.` : 'Well done.'),
    fixed: (n) => (n === 1 ? 'You said one corrected sentence again, and got it right.' : `You said ${n} corrected sentences again, and got them right.`),
    remember: (w, r) => `One thing to remember. Say: ${r}. Not: ${w}.`,
    report: 'Your report is in Lango for when you park. Drive safely.',
  },
  ar: {
    hello: (n) => `${hi('مرحباً', n)}وضع القيادة يعمل. أبقِ عينيك على الطريق، أنت تتكلم فقط. قل أنهِ الجلسة عندما تريد التوقف.`,
    openNotes: 'معي الملاحظات التي كتبتها. قل لي متى تكون جاهزاً لنبدأ.',
    menu: () => 'ماذا تريد أن نفعل؟ يمكن أن نتحدث فقط، أو نعمل على أخطائك، أو نجهزك لاجتماع أو عرض أو مقابلة.',
    menuDefault: 'لنتحدث إذن. كيف يومك حتى الآن؟',
    open: {
      daily: 'لنتحدث حديثاً سهلاً. كيف يومك حتى الآن؟',
      free: 'يمكن أن نتحدث عن أي شيء تحبه. عن ماذا تريد أن نتحدث؟',
      mistakes: 'لنعمل على أخطائك أنت، في حديث عادي. أولاً، قل لي، ماذا فعلت أمس؟',
      business: 'لنتدرب على لغة العمل. أولاً، قل لي في جملتين ما هو عملك.',
      fluency: 'لنعمل على الكلام بسلاسة. تكلم نصف دقيقة تقريباً عن صباحك. تفضل.',
      presentation: 'لنجهز عرضك. ما موضوعه؟',
      meeting: 'لنجهزك لاجتماعك. مع من ستجتمع؟',
      interview: 'لنتدرب على مقابلتك. ما الوظيفة؟',
    },
    unheard: 'لم أسمعك. خذ وقتك، وأجب عندما تستطيع.',
    endQuiet: 'ما زلت لا أسمعك، لذلك أنهي الجلسة هنا. تقريرك محفوظ لتقرأه عندما تتوقف.',
    endTrouble: 'لا أستطيع المتابعة الآن، لذلك أنهي الجلسة هنا. قيادة آمنة.',
    back: 'أهلاً بعودتك. لنكمل.',
    timeUp: 'مرت عشرون دقيقة، لذلك نتوقف هنا اليوم.',
    bye: (m) => (m >= 2 ? `تحدثنا ${m} دقائق. أحسنت.` : 'أحسنت.'),
    fixed: (n) => (n === 1 ? 'أعدت جملة مصححة واحدة، وقلتها صحيحة.' : `أعدت ${n} جمل مصححة، وقلتها صحيحة.`),
    remember: (w, r) => `شيء واحد لتتذكره. قل: ${r}. وليس: ${w}.`,
    report: 'تقريرك في لانجو لتقرأه عندما تتوقف. قيادة آمنة.',
  },
  fr: {
    hello: (n) => `${hi('Bonjour', n)}Le mode conduite est lancé. Garde les yeux sur la route, tu ne fais que parler. Dis termine la séance quand tu veux arrêter.`,
    openNotes: "J'ai les notes que tu as écrites. Dis-moi quand tu es prêt, et on commence.",
    menu: () => "Qu'est-ce que tu veux faire ? On peut simplement parler, travailler tes erreurs, ou te préparer à une réunion, une présentation ou un entretien.",
    menuDefault: 'Alors parlons simplement. Comment se passe ta journée ?',
    open: {
      daily: 'On va discuter tranquillement. Comment se passe ta journée ?',
      free: 'On peut parler de ce que tu veux. De quoi veux-tu parler ?',
      mistakes: "On va travailler tes propres erreurs, dans une conversation normale. D'abord, dis-moi, qu'est-ce que tu as fait hier ?",
      business: "On va travailler le français du travail. D'abord, dis-moi en deux phrases quel est ton métier.",
      fluency: 'On va travailler la fluidité. Parle environ trente secondes de ta matinée. Vas-y.',
      presentation: 'Préparons ta présentation. De quoi parle-t-elle ?',
      meeting: 'Préparons ta réunion. Avec qui as-tu rendez-vous ?',
      interview: "Préparons ton entretien. C'est pour quel poste ?",
    },
    unheard: "Je ne t'ai pas entendu. Prends ton temps, et réponds quand tu peux.",
    endQuiet: "Je ne t'entends toujours pas, alors j'arrête la séance ici. Ton bilan est enregistré pour quand tu seras garé.",
    endTrouble: "Je ne peux pas continuer pour le moment, alors j'arrête la séance ici. Bonne route.",
    back: 'Te revoilà. On continue.',
    timeUp: "Ça fait vingt minutes, alors on s'arrête là pour aujourd'hui.",
    bye: (m) => (m >= 2 ? `On a parlé ${m} minutes. Bravo.` : 'Bravo.'),
    fixed: (n) => (n === 1 ? 'Tu as redit une phrase corrigée, et elle était juste.' : `Tu as redit ${n} phrases corrigées, et elles étaient justes.`),
    remember: (w, r) => `Une chose à retenir. Dis : ${r}. Et non : ${w}.`,
    report: 'Ton bilan est dans Lango pour quand tu seras garé. Bonne route.',
  },
  es: {
    hello: (n) => `${hi('Hola', n)}El modo conducción está activo. Mantén la vista en la carretera, tú solo hablas. Di termina la sesión cuando quieras parar.`,
    openNotes: 'Tengo las notas que escribiste. Dime cuando estés listo y empezamos.',
    menu: () => '¿Qué quieres hacer? Podemos simplemente hablar, trabajar tus errores, o prepararte para una reunión, una presentación o una entrevista.',
    menuDefault: 'Entonces hablemos. ¿Cómo va tu día?',
    open: {
      daily: 'Vamos a charlar tranquilamente. ¿Cómo va tu día?',
      free: 'Podemos hablar de lo que quieras. ¿De qué quieres hablar?',
      mistakes: 'Vamos a trabajar tus propios errores, en una conversación normal. Primero, dime, ¿qué hiciste ayer?',
      business: 'Vamos a practicar el español del trabajo. Primero, dime en dos frases cuál es tu trabajo.',
      fluency: 'Vamos a trabajar la fluidez. Habla medio minuto sobre tu mañana. Adelante.',
      presentation: 'Preparemos tu presentación. ¿De qué trata?',
      meeting: 'Preparemos tu reunión. ¿Con quién te reúnes?',
      interview: 'Practiquemos tu entrevista. ¿Para qué puesto es?',
    },
    unheard: 'No te he oído. Tómate tu tiempo, y responde cuando puedas.',
    endQuiet: 'Sigo sin oírte, así que termino la sesión aquí. Tu informe queda guardado para cuando aparques.',
    endTrouble: 'Ahora no puedo seguir, así que termino la sesión aquí. Buen viaje.',
    back: 'Bienvenido de nuevo. Seguimos.',
    timeUp: 'Ya son veinte minutos, así que paramos aquí por hoy.',
    bye: (m) => (m >= 2 ? `Hemos hablado ${m} minutos. Muy bien.` : 'Muy bien.'),
    fixed: (n) => (n === 1 ? 'Repetiste una frase corregida, y te salió bien.' : `Repetiste ${n} frases corregidas, y te salieron bien.`),
    remember: (w, r) => `Una cosa para recordar. Di: ${r}. Y no: ${w}.`,
    report: 'Tu informe está en Lango para cuando aparques. Buen viaje.',
  },
  de: {
    hello: (n) => `${hi('Hallo', n)}Der Fahrmodus läuft. Lass die Augen auf der Straße, du sprichst nur. Sag Sitzung beenden, wenn du aufhören willst.`,
    openNotes: 'Ich habe deine Notizen dazu. Sag mir, wenn du bereit bist, dann fangen wir an.',
    menu: () => 'Was möchtest du machen? Wir können einfach reden, an deinen Fehlern arbeiten, oder dich auf ein Meeting, eine Präsentation oder ein Vorstellungsgespräch vorbereiten.',
    menuDefault: 'Dann reden wir einfach. Wie läuft dein Tag bisher?',
    open: {
      daily: 'Wir plaudern ganz entspannt. Wie läuft dein Tag bisher?',
      free: 'Wir können über alles reden, was du willst. Worüber möchtest du sprechen?',
      mistakes: 'Wir arbeiten an deinen eigenen Fehlern, in einem normalen Gespräch. Zuerst, sag mir, was hast du gestern gemacht?',
      business: 'Wir üben Deutsch für die Arbeit. Zuerst, sag mir in zwei Sätzen, was dein Beruf ist.',
      fluency: 'Wir arbeiten am flüssigen Sprechen. Sprich etwa eine halbe Minute über deinen Morgen. Los geht es.',
      presentation: 'Bereiten wir deine Präsentation vor. Worum geht es?',
      meeting: 'Bereiten wir dein Meeting vor. Mit wem triffst du dich?',
      interview: 'Üben wir dein Vorstellungsgespräch. Für welche Stelle ist es?',
    },
    unheard: 'Ich habe dich nicht gehört. Lass dir Zeit, und antworte, wenn du kannst.',
    endQuiet: 'Ich höre dich immer noch nicht, deshalb beende ich die Fahrt hier. Dein Bericht ist gespeichert, bis du parkst.',
    endTrouble: 'Ich kann gerade nicht weitermachen, deshalb beende ich die Fahrt hier. Gute Fahrt.',
    back: 'Willkommen zurück. Wir machen weiter.',
    timeUp: 'Das waren zwanzig Minuten, deshalb hören wir für heute hier auf.',
    bye: (m) => (m >= 2 ? `Wir haben ${m} Minuten gesprochen. Gut gemacht.` : 'Gut gemacht.'),
    fixed: (n) => (n === 1 ? 'Du hast einen korrigierten Satz noch einmal gesagt, und er war richtig.' : `Du hast ${n} korrigierte Sätze noch einmal gesagt, und sie waren richtig.`),
    remember: (w, r) => `Eine Sache zum Merken. Sag: ${r}. Und nicht: ${w}.`,
    report: 'Dein Bericht ist in Lango, wenn du parkst. Gute Fahrt.',
  },
};

export const driveLang = (target: string): DriveLang => (target in DRIVE_LINES ? (target as DriveLang) : 'en');

/** One correction made during a drive. `weight` is how it was handled: asked again, fixed in passing, or kept for the report. */
export type DriveFix1 = { said: string; better: string; why: string; issue?: string; weight: 'repeat' | 'recast' | 'later'; /** They said it again and got it right. */ fixed?: boolean };

/** What a drive leaves behind, kept inside its session. Every field is from what really happened in it. */
export type DriveNote = {
  mode: DriveMode;
  /** How much was corrected out loud. Optional: the first drives saved have none. */
  fix?: DriveFix;
  /** Seconds of the learner's answers, without the silence that ended each one. */
  spokeSec: number;
  /** Seconds from Start to the end. */
  totalSec: number;
  turns: number;
  corrections: DriveFix1[];
  /** Per focus point: times used right and wrong in sentences of their own. */
  focus: { skillId: string; label: string; wrong: string; right: string; used: number; missed: number }[];
  /** Why it ended, when not by the learner: shown on the report. */
  ended?: 'time' | 'quiet' | 'trouble' | 'left';
};

/**
 * Whether a sentence asked for again came back right: every word of the right way is in what they said.
 * From the transcript alone, so it says nothing about how it sounded.
 */
export function saidRight(heard: string, better: string): boolean {
  const norm = (v: string) => String(v || '').toLowerCase().normalize('NFC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[\u2019\u2018`]/g, "'").replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);
  const want = norm(better);
  const got = ` ${norm(heard).join(' ')} `;
  return want.length > 0 && got.includes(` ${want.join(' ')} `);
}

/** What the coach says at the very end. At most one thing to remember: the most important correction not yet fixed. */
export function driveGoodbye(note: DriveNote, target: string): string[] {
  const L = DRIVE_LINES[driveLang(target)];
  const out = [L.bye(Math.round(note.totalSec / 60))];
  const fixed = note.corrections.filter((c) => c.fixed).length;
  if (fixed) out.push(L.fixed(fixed));
  const open = note.corrections.find((c) => c.weight === 'repeat' && !c.fixed) || note.corrections.find((c) => c.weight === 'recast');
  if (open) out.push(L.remember(open.said, open.better));
  out.push(L.report);
  return out;
}

/** Corrections per hundred words the learner said: the one number two drives can be compared by. */
export const perHundred = (corrections: number, words: number) => (words > 0 ? Math.round((corrections / words) * 1000) / 10 : null);

export type DriveCompare = { now: number; before: number; drives: number; better: boolean; same: boolean };
/**
 * This drive against the learner's last drives (three at most) in the same language. Null when there is no
 * earlier drive with enough words to compare with: nothing is shown then.
 */
export function compareDrives(current: Pick<Session, 'id' | 'wordCount' | 'drive'>, all: Pick<Session, 'id' | 'wordCount' | 'drive' | 'target' | 'createdAt'>[], target: string): DriveCompare | null {
  const MIN_WORDS = 40;
  if (!current.drive || current.wordCount < MIN_WORDS) return null;
  const earlier = all
    .filter((s) => s.drive && s.drive.mode !== 'cards' && s.id !== current.id && (s.target || 'en') === target && s.wordCount >= MIN_WORDS)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 3);
  if (!earlier.length) return null;
  const now = perHundred(current.drive.corrections.length, current.wordCount);
  const words = earlier.reduce((n, s) => n + s.wordCount, 0);
  const before = perHundred(earlier.reduce((n, s) => n + (s.drive?.corrections.length || 0), 0), words);
  if (now == null || before == null) return null;
  return { now, before, drives: earlier.length, better: now < before - 0.5, same: Math.abs(now - before) <= 0.5 };
}
