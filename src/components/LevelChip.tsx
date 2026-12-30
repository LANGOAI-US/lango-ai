// The learner's points, drawn the same way on every page that shows them: the medal of their level inside a ring
// that fills as points come in, and the number beside it. A tap opens the levels (LevelSheet). When points were
// earned since this pill was last in sight, it shows it once: the old number rolls away, the ring fills to its new
// place, a light crosses the medal and a note says how many. Counted from saved practice only: nothing here loads,
// records or calls the network.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { usePathname } from 'expo-router';
import { T, tap } from './ui';
import { LevelRing, ringPart } from './Medal';
import { newsEpoch } from '@/lib/levelNews';
import { standingAt, type Score } from '@/lib/score';
import { colors, radius, shadow, shadowLg } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

export { Medal, MEDAL } from './Medal';

const NATIVE = Platform.OS !== 'web';
// The levels open only on a tap, so their code is fetched on that tap and stays out of the first download.
const LevelSheet = lazy(() => import('./LevelSheet').then((m) => ({ default: m.LevelSheet })));

/** A line of words that changes by rolling: when `roll` changes, the words from before leave upwards and the new
 *  ones come in from below. Any other change (a new language) is simply shown. */
export function Ticker({ text, roll, size, color, w = 'bold' }: { text: string; roll: number; size: number; color: string; w?: 'semibold' | 'bold' | 'extrabold' }) {
  const reduced = useReducedMotion();
  const [a] = useState(() => new Animated.Value(1));
  const [old, setOld] = useState<string | null>(null);
  const last = useRef({ text, roll });
  useEffect(() => {
    const was = last.current;
    last.current = { text, roll };
    if (was.roll === roll || was.text === text || reduced) return;
    setOld(was.text);
    a.setValue(0);
    const run = Animated.timing(a, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    run.start(() => setOld(null));
    return () => { run.stop(); a.setValue(1); setOld(null); };
  }, [text, roll, reduced, a]);
  const h = Math.round(size * 1.1);
  return (
    <View style={{ flexShrink: 1, minWidth: 0 }}>
      {old != null ? (
        <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" aria-hidden style={{ position: 'absolute', top: 0, start: 0, opacity: a.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0, 0] }), transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, -h] }) }] }}>
          <T w={w} size={size} color={color} numberOfLines={1}>{old}</T>
        </Animated.View>
      ) : null}
      <Animated.View style={{ opacity: a.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0.2, 1] }), transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [h, 0] }) }] }}>
        <T w={w} size={size} color={color} numberOfLines={1}>{text}</T>
      </Animated.View>
    </View>
  );
}

type Tone = 'card' | 'onColor' | 'soft';
const TONE: Record<Tone, { bg: string; ink: string; track: string; ring?: string }> = {
  card: { bg: colors.card, ink: colors.ink, track: colors.line },
  // On the red top of a page.
  onColor: { bg: 'rgba(255,255,255,0.2)', ink: colors.white, track: 'rgba(255,255,255,0.35)', ring: colors.white },
  soft: { bg: colors.goldSoft, ink: colors.ink, track: '#F1E3B0' },
};

/**
 * `target` is the language the points belong to. `full` writes the level and the word "points" beside the number.
 * `hold` keeps a gain waiting (while the screen for a new level covers the page), so it is seen when it plays.
 */
export function PointsPill({ score, target, tone = 'card', full, hold, style }: { score: Score; target: string; tone?: Tone; full?: boolean; hold?: boolean; style?: StyleProp<ViewStyle> }) {
  const { t } = useT();
  const reduced = useReducedMotion();
  // The pill stays mounted under the page a practice opens. What was earned there plays when this page is back in sight.
  const path = usePathname();
  const [home] = useState(path);
  const inSight = path === home && !hold;
  const [shown, setShown] = useState({ points: score.points, target, epoch: newsEpoch(), gained: 0, roll: 0 });
  const [open, setOpen] = useState(false);
  const [note] = useState(() => new Animated.Value(0));
  // Checked while drawing (React draws again at once with the new state): no effect, no extra frame.
  const epoch = newsEpoch();
  if (inSight && (shown.points !== score.points || shown.target !== target || shown.epoch !== epoch)) {
    // Another language, data that came from a sync, or fewer points: only remember. Nothing was just earned here.
    const earned = shown.target === target && shown.epoch === epoch && score.points > shown.points;
    setShown({ points: score.points, target, epoch, gained: earned ? score.points - shown.points : 0, roll: shown.roll + (earned ? 1 : 0) });
  }
  useEffect(() => {
    if (!shown.roll) return;
    tap('light');
    note.setValue(0);
    const run = Animated.sequence([
      reduced ? Animated.timing(note, { toValue: 1, duration: 1, useNativeDriver: NATIVE }) : Animated.spring(note, { toValue: 1, friction: 6, tension: 130, useNativeDriver: NATIVE }),
      Animated.timing(note, { toValue: 0, duration: 400, delay: 2800, useNativeDriver: NATIVE }),
    ]);
    // Once it has faded it is taken away: coming back to the page does not show the same gain again.
    run.start(({ finished }) => { if (finished) setShown((s) => (s.gained ? { ...s, gained: 0 } : s)); });
    return () => run.stop();
  }, [shown.roll, note, reduced]);
  // Drawn from the number in sight, so the ring and the number always agree.
  const at = standingAt(shown.points);
  const c = TONE[tone];
  const words = full ? `${t(at.league)} · ${t('{n} points', { n: shown.points })}` : String(shown.points);
  return (
    <View style={style}>
      <Pressable
        onPress={() => { tap(); setOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel={t('{league} level, {n} points. See your levels', { league: t(at.league), n: shown.points })}
        style={({ pressed }) => [styles.chip, { backgroundColor: c.bg, transform: [{ scale: pressed ? 0.95 : 1 }] }, tone === 'card' ? shadow : null]}
      >
        <LevelRing league={at.league} part={ringPart(at, shown.points)} track={c.track} color={c.ring} />
        <Ticker text={words} roll={shown.roll} size={full ? 14 : 16} color={c.ink} />
      </Pressable>
      {shown.gained ? (
        <Animated.View style={[styles.note, { opacity: note, transform: [{ translateY: note.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }, { scale: note.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]} pointerEvents="none" accessibilityLiveRegion="polite">
          <T w="bold" size={13} color={colors.white} numberOfLines={1}>{t('+{n} points', { n: shown.gained })}</T>
        </Animated.View>
      ) : null}
      {open ? <Suspense fallback={null}><LevelSheet score={score} onClose={() => setOpen(false)} /></Suspense> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingStart: 4, paddingEnd: 14, borderRadius: radius.pill },
  // Dark green: white words on it are easy to read.
  note: { position: 'absolute', top: 50, end: 0, zIndex: 2, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#17823F', ...shadowLg },
});
