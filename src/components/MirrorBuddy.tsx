// The learner's mirror as a small living face for a page: the same cartoon they made in "My mirror"
// (src/components/MirrorBuilder.tsx), in a round frame. It breathes and blinks, tilts its head while the learner
// talks, moves its mouth with an AI line being said (the caller says which one) or with the loudness of the
// learner's own mic, and gives a short pop when something good happens.
// It is only a drawing of what is already on screen: it calls nothing, records nothing and plays nothing itself.
// The drawing (CallCharacter) loads as its own file, after the page, so it is never part of the first download.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused } from 'expo-router';
import { T } from './ui';
import type { CallMood } from './CallCharacter';
import { DEFAULT_LOOK, VOICES, mirrorOf, type VoiceKey } from '@/lib/scenarios';
import { useStore } from '@/lib/store';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { colors } from '@/lib/theme';

type Face = typeof import('./CallCharacter');
function useFace(): Face | null {
  const [face, setFace] = useState<Face | null>(null);
  useEffect(() => {
    // After the page has painted and the browser is idle, so the drawing never competes with the page itself.
    let on = true;
    const load = () => { import('./CallCharacter').then((m) => { if (on) setFace(m); }, () => {}); };
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const timer = idle ? null : setTimeout(load, 150);
    if (idle) idle(load, { timeout: 1200 });
    return () => { on = false; if (timer) clearTimeout(timer); };
  }, []);
  return face;
}

/** The learner's saved mirror: whether they made one, and the AI voice they chose for it. */
export function useMirror(): { made: boolean; voice: VoiceKey | undefined } {
  const raw = useStore().profile?.mirror;
  return useMemo(() => {
    const m = mirrorOf(raw);
    return { made: !!m, voice: m?.voice };
  }, [raw]);
}

export function MirrorBuddy({ size = 64, mood = 'idle', line, lineKey, echo, cheer = 0, ai, ring = colors.white, onPress, label, stage = 0, still }: {
  size?: number;
  mood?: CallMood;
  /** The AI line being said right now and its speech key, for the mouth. */
  line?: string;
  lineKey?: string;
  /** The loudness of the learner's own mic (0 to 1): while the mood is "listening" the mouth moves with it. */
  echo?: Animated.Value;
  /** Any change of this number gives a short pop. */
  cheer?: number;
  /** Shows the AI tag: for the places where it speaks with an AI voice. */
  ai?: boolean;
  ring?: string;
  onPress?: () => void;
  label?: string;
  /** How far the mirror has grown (`growth` in src/lib/mirrorDay.ts): from 1 on, a small gold star with the number. */
  stage?: number;
  /** A second face on the same page stays still. */
  still?: boolean;
}) {
  const { profile } = useStore();
  const face = useFace();
  const focused = useIsFocused();
  // On phones the face stops moving while another screen covers it. In a browser a hidden screen's CSS animations
  // cost nothing, so the drawing is left alone there instead of being redrawn at every change of tab.
  const reduced = useReducedMotion() || !!still || (Platform.OS !== 'web' && !focused);
  const mirrorRaw = profile?.mirror;
  const saved = useMemo(() => mirrorOf(mirrorRaw), [mirrorRaw]);
  // As everywhere the mirror is drawn: the gender chosen on My mirror, else the one of its voice.
  const gender = saved?.gender || VOICES.find((v) => v.key === (saved?.voice || 'maya'))?.gender || 'female';
  const name = profile?.name || '';
  const look = useMemo(() => (face ? face.fullLook({ ...DEFAULT_LOOK, ...(saved ? null : { hair: gender === 'female' ? 'long' : 'short' }), ...(saved?.look || null), mood: 'friendly' }, name, gender) : null), [face, saved, name, gender]);

  // It arrives with a small spring once its drawing has loaded, and pops again on every cheer.
  const [pop] = useState(() => new Animated.Value(0));
  const shown = useRef(false);
  const lastCheer = useRef(cheer);
  const reducedNow = useRef(reduced);
  useEffect(() => { reducedNow.current = reduced; }, [reduced]);
  useEffect(() => {
    if (!look) return;
    const first = !shown.current;
    if (!first && lastCheer.current === cheer) return;
    shown.current = true;
    lastCheer.current = cheer;
    if (reducedNow.current) { pop.setValue(1); return; }
    pop.setValue(first ? 0.6 : 0.86);
    const a = Animated.spring(pop, { toValue: 1, friction: 4, tension: 150, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [look, cheer, pop]);

  // The drawing is 240 wide with the middle of the face at 116 from its top: the frame shows the head and shoulders.
  const w = size * 1.22;
  const frame = (
    <Animated.View style={[styles.frame, { width: size, height: size, borderRadius: size / 2, borderColor: ring, opacity: look ? 1 : 0, transform: [{ scale: pop }] }]}>
      <View style={[styles.in, { borderRadius: size / 2, backgroundColor: face && look ? face.ROOM[look.outfit][0] : colors.brandSoft }]}>
        {face && look ? (
          <View style={{ position: 'absolute', left: (size - 6 - w) / 2, top: (size - 6) * 0.54 - w * (116 / 240) }}>
            <face.CallCharacter look={look} gender={gender} size={w} mood={mood} line={line} lineKey={lineKey} echo={echo} reduced={reduced} />
          </View>
        ) : null}
      </View>
      {stage > 0 ? <View style={styles.star}><Ionicons name="star" size={9} color="#7A5200" /><T w="bold" size={9} color="#7A5200">{stage}</T></View> : null}
      {ai ? <View style={styles.ai}><T w="bold" size={9} color={colors.white}>AI</T></View> : null}
    </Animated.View>
  );
  if (!onPress) return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{frame}</View>;
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      {frame}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 3, backgroundColor: colors.white },
  in: { flex: 1, overflow: 'hidden' },
  star: { position: 'absolute', left: -4, bottom: -2, flexDirection: 'row', alignItems: 'center', gap: 1, backgroundColor: '#FFD66B', borderRadius: 7, paddingHorizontal: 4, paddingVertical: 1, borderWidth: 1.5, borderColor: colors.white },
  ai: { position: 'absolute', right: -4, bottom: -2, backgroundColor: colors.ink, borderRadius: 7, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1.5, borderColor: colors.white },
});
