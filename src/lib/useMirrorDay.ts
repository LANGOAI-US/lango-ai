// Today's sentence and this week's few mistakes (src/lib/mirrorDay.ts), worked out once for the saved profile and
// not on every render.
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useStore } from './store';
import { usePracticeLanguage } from './usePractice';
import { priority, statusOf } from './skills';
import { daysAgo, mirrorDay, type MirrorDay } from './mirrorDay';

const RANK = { priority, statusOf };

export function useMirrorDay(): MirrorDay {
  const { learning } = useStore();
  const { target } = usePracticeLanguage();
  // The day is looked at again when the screen comes back in front, so a page left open past midnight moves on.
  // Nothing is redrawn while the day is the same.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow((was) => (daysAgo(was, Date.now()) ? Date.now() : was)); }, []));
  const skills = learning?.skills;
  return useMemo(() => mirrorDay(skills, target, now, RANK), [skills, target, now]);
}

