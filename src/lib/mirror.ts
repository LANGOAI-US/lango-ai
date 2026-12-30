// The learner's mirror: their own cartoon (src/components/CallCharacter.tsx), drawn from parts picked from a
// photo they chose to send, or by hand, that talks with them on a call like the rehearsal call. It replaces
// Santa as the first conversation when Santa is out of season (src/lib/season.ts). The cartoon is a drawing,
// never a picture of the person, and it speaks with one of the app's AI voices, never the learner's own voice.
import type { Profile } from './types';
import type { Scenario, VoiceKey } from './scenarios';
import { VOICES } from './scenarios';
import { cleanLook, type LookHint } from './look';

export type Mirror = NonNullable<Profile['mirror']>;

/** The saved mirror, read safely from data of any version. Null when there is none. */
export function mirrorOf(profile: Profile | null | undefined): Mirror | null {
  const m = profile?.mirror;
  if (!m || typeof m !== 'object') return null;
  const look = cleanLook(m.look);
  if (!look) return null;
  const voice: VoiceKey = VOICES.some((v) => v.key === m.voice) ? m.voice : 'maya';
  return { look, voice, at: Number(m.at) || 0, ...(m.fromPhoto ? { fromPhoto: true } : null) };
}

/** A starting look before the learner has chosen anything. */
export const DEFAULT_LOOK: LookHint = { skin: 3, hair: 'short', hairColor: 'black', beard: 'none', glasses: false, age: 'adult', outfit: 'casual', mood: 'friendly' };

/**
 * The mirror as the other person of a call: a warm coach who looks like the learner and gets to know them.
 * The text is written in English for the AI; the call itself is in the language being learned.
 */
export function mirrorScenario(m: Mirror): Scenario {
  return {
    id: 'mirror',
    at: m.at,
    voice: m.voice,
    look: { ...m.look, outfit: m.look.outfit || 'casual', mood: 'friendly' },
    kind: 'call',
    title: 'Talking with my mirror',
    name: 'Mirror',
    role: "the learner's mirror: a friendly speaking coach drawn to look like them",
    traits: 'warm, curious and encouraging; short, simple sentences at the learner level; one question at a time',
    topic: 'getting to know the learner: their day, what they want to get better at when they speak, and what they find hard',
    wants: 'to hear the learner talk as much as possible about themselves, and to keep them talking with friendly follow-up questions',
    goal: 'speak freely about myself and my goals',
    notes: 'You are a cartoon that looks like the learner, not a real person. Never pretend to be the learner or to have their voice.',
  };
}
