// Only inside Lango's laptop app (the `desktop/` folder): tells the app's frame whether the Live Coach is on,
// so its menu bar sign and the small window on top of a call can show it, and takes "turn on" and "turn off"
// from the buttons there. Those are the person's own taps; the laptop app never turns the coach on itself.
// In a browser or a phone app there is no frame to talk to: nothing is mounted and nothing listens.
// It sends no audio and no text, only: on, listening, how many conversations were saved, what went wrong, and
// whether another part of Lango has the microphone. Its first message is also the hello that tells the frame
// this page can be trusted to say when it listens.
import { useEffect, useRef } from 'react';
import { router } from 'expo-router';
import { getLive, useLiveCoach, type LiveNote } from '@/lib/liveCoach';
import { useLiveSwitch } from '@/lib/useLiveSwitch';
import { useT } from '@/lib/useT';

type Told = { on: boolean; listening: boolean; saved: number; note: LiveNote; busy: boolean; lang: string };
type Shell = { state: (s: Told) => void; switched: (on: boolean, ok: boolean, note: LiveNote) => void; onCommand: (f: (c: 'on' | 'off' | 'report') => void) => () => void };
const shell = (): Shell | null => (typeof window !== 'undefined' ? (window as unknown as { langoDesktop?: Shell }).langoDesktop ?? null : null);

export function DesktopBridge() {
  return shell() ? <Bridge /> : null;
}

function Bridge() {
  const live = useLiveCoach();
  const turn = useLiveSwitch();
  const { lang } = useT();
  const latest = useRef(turn);
  useEffect(() => { latest.current = turn; });

  useEffect(() => {
    shell()?.state({ on: live.on, listening: live.listening, saved: live.saved, note: live.note, busy: live.busy, lang });
  }, [live.on, live.listening, live.saved, live.note, live.busy, lang]);

  useEffect(() => {
    const s = shell();
    if (!s) return;
    return s.onCommand(async (c) => {
      // The report opens without loading the page again: the coach may still be writing up the call.
      if (c === 'report') { router.push('/weekly'); return; }
      const on = c === 'on';
      let ok = false;
      try { ok = await latest.current(on); } catch {}
      s.switched(on, ok, getLive().note);
    });
  }, []);

  return null;
}
