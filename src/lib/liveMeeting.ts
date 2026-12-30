// Meeting mode, as the rest of the app sees it: can this browser keep a small window on top of a call, and was
// the Live Coach turned on from the meeting card. A few lines, so Home can ask without loading the window's
// own code (liveFloat), which is fetched only where the meeting card is shown.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { getLive, onLive } from './liveCoach';

type Pip = { requestWindow: (o: { width: number; height: number }) => Promise<Window>; window: Window | null };
/** The browser's way to open a window that stays on top (Document Picture-in-Picture: Chrome and Edge on a laptop). */
export const pip = (): Pip | null => (Platform.OS === 'web' && typeof window !== 'undefined' ? (window as unknown as { documentPictureInPicture?: Pip }).documentPictureInPicture ?? null : null);

/** A laptop or desktop browser that can do it. A touch-first device is left out: the card is written for a laptop. */
export const canFloat = () => {
  if (!pip()) return false;
  try { return !window.matchMedia || window.matchMedia('(pointer: fine)').matches; } catch { return true; }
};

const never = () => () => {};
/** The same for components. False in a page prepared ahead of the browser, so both draw the same first. */
export const useCanFloat = () => useSyncExternalStore(never, canFloat, () => false);

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
/** Told when meeting mode starts or ends, until the returned function is called. */
export const onMeeting = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

// It ends when the coach is turned off, from anywhere: the bar, the small window, a lost microphone.
let meeting = false;
let watching = false;
export const inMeeting = () => meeting;
export const useMeeting = () => useSyncExternalStore(onMeeting, inMeeting, () => false);
export function setMeeting(on: boolean) {
  if (!watching) { watching = true; onLive(() => { if (!getLive().on && meeting) { meeting = false; tell(); } }); }
  if (meeting === on) return;
  meeting = on;
  tell();
}
