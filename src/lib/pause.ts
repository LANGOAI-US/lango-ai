// The pause challenge for filler words: the learner's mirror asks one simple question, the learner talks for
// up to 30 seconds and pauses where they would say "um". The filler words are counted on the device, with the
// same rules as every recording (`countFillers`, done by the screen, src/components/PauseChallenge.tsx), so the
// number is exact and free; no AI reads the answer.
// A challenge long enough to count is saved as a practice answer on each filler word being learned: right when
// that word came at most once. Different questions on different days are what a filler needs to be mastered
// (`statusOf` in src/lib/skills.ts), as for any other mistake. Pure, with no runtime imports, so it is unit tested.
import type { Target } from './target';
import type { Learning, Skill, SkillAttempt } from './types';

/** The longest a challenge can be, and the least that counts. */
export const PAUSE_MAX_SEC = 30;
export const PAUSE_MIN_SEC = 12;
export const PAUSE_MIN_WORDS = 20;
/** A filler word said this often or less in one challenge is a right answer for it. */
export const PAUSE_OK = 1;

/** Simple questions anyone can talk about for half a minute, in the language being learned. */
export const PAUSE_QUESTIONS: Record<Target, string[]> = {
  en: [
    'Tell me about your day so far.',
    'What did you eat yesterday, and was it good?',
    'Describe the place where you live.',
    'What do you like to do at the weekend?',
    'Tell me about a friend you like spending time with.',
    'What is something you want to learn this year?',
    'Describe your favourite place in your city.',
    'What did you do last holiday?',
  ],
  ar: [
    'احكِ لي عن يومك حتى الآن.',
    'ماذا أكلت أمس، وهل كان لذيذاً؟',
    'صف المكان الذي تسكن فيه.',
    'ماذا تحب أن تفعل في عطلة نهاية الأسبوع؟',
    'احكِ لي عن صديق تحب قضاء الوقت معه.',
    'ما الشيء الذي تريد أن تتعلمه هذه السنة؟',
    'صف مكانك المفضل في مدينتك.',
    'ماذا فعلت في عطلتك الأخيرة؟',
  ],
  fr: [
    "Raconte-moi ta journée jusqu'à maintenant.",
    "Qu'est-ce que tu as mangé hier, et c'était bon ?",
    "Décris l'endroit où tu habites.",
    "Qu'est-ce que tu aimes faire le week-end ?",
    "Parle-moi d'un ami avec qui tu aimes passer du temps.",
    "Qu'est-ce que tu veux apprendre cette année ?",
    'Décris ton endroit préféré dans ta ville.',
    "Qu'est-ce que tu as fait pendant tes dernières vacances ?",
  ],
  es: [
    'Cuéntame cómo ha sido tu día hasta ahora.',
    '¿Qué comiste ayer y estaba bueno?',
    'Describe el lugar donde vives.',
    '¿Qué te gusta hacer el fin de semana?',
    'Háblame de un amigo con quien te gusta pasar tiempo.',
    '¿Qué quieres aprender este año?',
    'Describe tu lugar favorito de tu ciudad.',
    '¿Qué hiciste en tus últimas vacaciones?',
  ],
  de: [
    'Erzähl mir von deinem Tag bis jetzt.',
    'Was hast du gestern gegessen, und war es gut?',
    'Beschreib den Ort, an dem du wohnst.',
    'Was machst du gern am Wochenende?',
    'Erzähl mir von einem Freund, mit dem du gern Zeit verbringst.',
    'Was möchtest du dieses Jahr lernen?',
    'Beschreib deinen Lieblingsort in deiner Stadt.',
    'Was hast du in deinem letzten Urlaub gemacht?',
  ],
};

/** The filler words still being learned in this language, the most frequent first. */
export function fillerSkills(l: Learning | undefined, target: Target): Skill[] {
  return (l?.skills || []).filter((s) => s.target === target && s.category === 'filler').sort((a, b) => (b.count || 0) - (a.count || 0));
}

/** The question to start with: one not asked in the last challenges, so the questions vary. */
export function nextQuestion(target: Target, asked: string[], seed = 0): string {
  const list = PAUSE_QUESTIONS[target] || PAUSE_QUESTIONS.en;
  const fresh = list.filter((q) => !asked.includes(q));
  const from = fresh.length ? fresh : list;
  return from[Math.abs(seed) % from.length];
}

export type PauseResult = {
  /** Every filler word heard, the most frequent first. */
  fillers: { word: string; count: number }[];
  total: number;
  words: number;
  sec: number;
  /** Long enough to count. */
  counts: boolean;
};

/**
 * What was heard in one challenge. `fillers` come from `countFillers` with each word named as the learning
 * profile names it (`normWords(word).join(' ')`), so they match the filler targets exactly.
 */
export function pauseResult(counted: { fillers: { word: string; count: number }[]; total: number }, words: number, sec: number): PauseResult {
  return { fillers: counted.fillers.slice().sort((a, b) => b.count - a.count), total: counted.total, words, sec: Math.round(sec), counts: sec >= PAUSE_MIN_SEC && words >= PAUSE_MIN_WORDS };
}

/**
 * The practice answers one challenge gives: one for each filler word being learned, right when that word was
 * heard at most PAUSE_OK times. Nothing when the challenge was too short to count.
 */
export function pauseAttempts(skills: Skill[], r: PauseResult, question: string, text: string, at: number): { skillId: string; attempt: SkillAttempt }[] {
  if (!r.counts) return [];
  return skills.map((s) => {
    const n = r.fillers.find((f) => f.word === s.before)?.count || 0;
    return {
      skillId: s.id,
      // Only the start of what was said: the counts are what matter, and this is kept on every filler word.
      attempt: { id: `pause-${at}-${s.id}`, at, via: 'voice', ok: n <= PAUSE_OK, prompt: question, answer: text.length > 140 ? `${text.slice(0, 139).trimEnd()}…` : text, pause: { fillers: n, total: r.total, words: r.words, sec: r.sec } },
    };
  });
}

/** The last challenge saved for these filler words, to compare with: how many fillers in how many words. */
export function lastPause(skills: Skill[]): { at: number; total: number; words: number } | null {
  let best: { at: number; total: number; words: number } | null = null;
  for (const s of skills) for (const a of s.attempts) if (a.pause && (!best || a.at > best.at)) best = { at: a.at, total: a.pause.total, words: a.pause.words };
  return best;
}

/** Questions asked in the last challenges, newest first. */
export function askedBefore(skills: Skill[]): string[] {
  const seen = new Map<string, number>();
  for (const s of skills) for (const a of s.attempts) if (a.pause && a.prompt) seen.set(a.prompt, Math.max(seen.get(a.prompt) || 0, a.at));
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([q]) => q).slice(0, 5);
}
