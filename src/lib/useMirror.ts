import { useMemo } from 'react';
import { mirrorOf, type VoiceKey } from './scenarios';
import { useStore } from './store';

/** The learner's saved mirror: whether they made one, and the AI voice they chose for it. */
export function useMirror(): { made: boolean; voice: VoiceKey | undefined } {
  const raw = useStore().profile?.mirror;
  return useMemo(() => {
    const m = mirrorOf(raw);
    return { made: !!m, voice: m?.voice };
  }, [raw]);
}

