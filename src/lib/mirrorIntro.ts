// The mirror introduces itself once: who it is and why it is on the page. After "Got it" it stays quiet and only
// speaks when a mistake is fixed (the owner's ask, 31 December 2026: it talked too much). Kept on this device only.
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'lango:mirror-intro';
let known: boolean | null = null;

/** `seen` is null until the device's storage has answered, so the introduction never flashes for someone who read it. */
export function useMirrorIntro(): { seen: boolean | null; done: () => void } {
  const [seen, setSeen] = useState<boolean | null>(known);
  useEffect(() => {
    if (known !== null) return;
    let live = true;
    AsyncStorage.getItem(KEY).then((v) => { known = v === '1'; if (live) setSeen(known); }).catch(() => { known = false; if (live) setSeen(false); });
    return () => { live = false; };
  }, []);
  const done = useCallback(() => { known = true; setSeen(true); AsyncStorage.setItem(KEY, '1').catch(() => {}); }, []);
  return { seen, done };
}
