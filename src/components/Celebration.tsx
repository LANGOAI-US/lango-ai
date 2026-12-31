// The moment something is said right: the screen glows green, a ring of light opens and a badge says so. When points
// were really earned, the badge shows them the way every page does: the learner's medal, its ring filling to the new
// place, the number rolling up, and what the points were for. With motion reduced only the badge shows.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { Ticker } from './LevelChip';
import { LevelRing, MEDAL, ringPart } from './Medal';
import { newsEpoch } from '@/lib/levelNews';
import { standingAt, type Score } from '@/lib/score';
import { colors, radius, shadow } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';
// Sparks leave the badge in a ring, in the colours of the learner's medal and the green of a right answer.
const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2 + 0.2;
  const far = 165 + (i % 3) * 30;
  return { x: Math.cos(angle) * far, y: Math.sin(angle) * far, size: 6 + (i % 3) * 3, tint: i % 3 };
});
const CHEERS = ['You said it right!', 'Great, that one is fixed!', 'Yes! Keep going.'];

/** `burst` counts the good moments; each new number plays once. `score` is the learner's score now. */
export function useCelebration(score: Score) {
  const reduced = useReducedMotion();
  const [burst, setBurst] = useState(0);
  const [shake] = useState(() => new Animated.Value(0));
  const [run] = useState(() => new Animated.Value(0));
  const [gain, setGain] = useState<Gain>({ from: score, to: score });
  const [on, setOn] = useState(false);
  // The score at the last good moment (or when the screen opened): only what was added since is shown.
  const before = useRef(score);
  const now = useRef(score);
  // Data that arrived from a sync or a sign-in while this screen is open was not earned here: start counting from it.
  const epoch = useRef(newsEpoch());
  useEffect(() => {
    if (newsEpoch() !== epoch.current) { epoch.current = newsEpoch(); before.current = score; }
    now.current = score;
  }, [score]);
  // Small while the learner is still reading aloud: nothing covers the words.
  const [small, setSmall] = useState(false);
  const [finish, setFinish] = useState(false);
  const celebrate = useCallback((quiet?: boolean, whole?: boolean) => { setSmall(quiet === true); setFinish(whole === true); setBurst((n) => n + 1); }, []);
  useEffect(() => {
    if (!burst) return;
    tap('success');
    // In a browser the phone buzzes where the browser allows it (Android); an iPhone browser cannot, so there the shake is on screen only.
    if (!NATIVE && !reduced) { try { (globalThis.navigator as { vibrate?: (p: number[]) => boolean } | undefined)?.vibrate?.([30, 50, 70]); } catch {} }
    // Read after the render that saved the new attempt, so the points are the real ones.
    setGain({ from: before.current, to: now.current });
    before.current = now.current;
    setOn(true);
    run.setValue(0);
    const anim = Animated.timing(run, { toValue: 1, duration: finish ? 2800 : 2100, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    anim.start(({ finished }) => { if (finished) setOn(false); });
    if (!reduced) {
      const to = (x: number) => Animated.timing(shake, { toValue: x, duration: 55, useNativeDriver: NATIVE });
      // A small settle, not a rattle.
      Animated.sequence([to(5), to(-4), to(2), to(0)]).start();
    }
    return () => anim.stop();
  }, [burst, run, shake, reduced, finish]);
  return { celebrate, shake, overlay: on ? <Overlay run={run} burst={burst} gain={gain} reduced={reduced} small={small} finish={finish} /> : null };
}

type Gain = { from: Score; to: Score };

/** The points just earned, drawn like the pill on every page: the ring fills from where it was, the number rolls. */
function Earned({ gain, reduced }: { gain: Gain; reduced: boolean }) {
  const { t } = useT();
  // One step after the badge has landed, so the learner sees the ring move from the old place to the new one.
  const [done, setDone] = useState(reduced);
  useEffect(() => {
    if (reduced) return;
    const id = setTimeout(() => setDone(true), 420);
    return () => clearTimeout(id);
  }, [reduced]);
  const points = done ? gain.to.points : gain.from.points;
  const at = standingAt(points);
  const sentences = gain.to.right - gain.from.right;
  const fixed = gain.to.mastered - gain.from.mastered;
  return (
    <View style={styles.earned}>
      <LevelRing league={at.league} part={ringPart(at, points)} size={52} stroke={4} />
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ticker text={t('{n} points', { n: points })} roll={done ? 1 : 0} size={17} color={colors.ink} w="extrabold" />
          <View style={styles.plus}><T w="bold" size={12} color={colors.white}>+{gain.to.points - gain.from.points}</T></View>
        </View>
        {sentences > 0 || fixed <= 0 ? <T size={12} color={colors.inkSoft}>{t('A sentence you say right')}</T> : null}
        {fixed > 0 ? <T size={12} color={colors.inkSoft}>{t('A mistake that stays fixed')}</T> : null}
        {done && gain.to.next ? <T size={12} color={colors.inkSoft}>{t('{n} points to {league}', { n: gain.to.toNext, league: t(gain.to.next) })}</T> : null}
      </View>
    </View>
  );
}

function Overlay({ run, burst, gain, reduced, small, finish }: { run: Animated.Value; burst: number; gain: Gain; reduced: boolean; small: boolean; finish: boolean }) {
  const { t } = useT();
  const gained = gain.to.points - gain.from.points;
  const opacity = run.interpolate({ inputRange: [0, 0.06, 0.86, 1], outputRange: [0, 1, 1, 0] });
  if (small) {
    return (
      <View style={[styles.overlay, styles.top]} pointerEvents="none">
        {/* A soft green flash behind the words: it tells the reader a fix landed without covering what they read. */}
        {reduced ? null : <Animated.View style={[styles.glow, { opacity: run.interpolate({ inputRange: [0, 0.1, 0.5, 1], outputRange: [0, 0.2, 0, 0] }) }]} />}
        <Animated.View style={[styles.pill, { opacity }]} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={20} color={colors.good} />
          <T w="bold" size={14}>{t(CHEERS[(burst - 1) % CHEERS.length])}</T>
        </Animated.View>
      </View>
    );
  }
  const tints = [colors.good, MEDAL[gain.to.league][0], MEDAL[gain.to.league][1]];
  return (
    <View style={styles.overlay} pointerEvents="none">
      {reduced ? null : <Animated.View style={[styles.glow, { opacity: run.interpolate({ inputRange: [0, 0.06, 0.4, 1], outputRange: [0, 0.22, 0, 0] }) }]} />}
      {/* A ring of light opens from behind the badge, then the sparks follow it out. */}
      {reduced ? null : <Animated.View style={[styles.halo, { opacity: run.interpolate({ inputRange: [0, 0.05, 0.35, 1], outputRange: [0, 0.7, 0, 0] }), transform: [{ scale: run.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.4, 2.2, 2.2] }) }] }]} />}
      {reduced ? null : SPARKS.map((p, i) => (
        <Animated.View
          key={i}
          style={[styles.spark, { width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: tints[p.tint], opacity: run.interpolate({ inputRange: [0, 0.04, 0.32, 0.5, 1], outputRange: [0, 1, 1, 0, 0] }), transform: [
            { translateX: run.interpolate({ inputRange: [0, 0.14, 0.5, 1], outputRange: [0, p.x * 0.72, p.x, p.x] }) },
            { translateY: run.interpolate({ inputRange: [0, 0.14, 0.5, 1], outputRange: [0, p.y * 0.72, p.y, p.y] }) },
            { scale: run.interpolate({ inputRange: [0, 0.2, 0.5, 1], outputRange: [0.4, 1, 0.3, 0.3] }) },
          ] }]}
        />
      ))}
      <Animated.View style={[styles.badge, { opacity, transform: [{ scale: reduced ? 1 : run.interpolate({ inputRange: [0, 0.09, 0.16, 1], outputRange: [0.6, 1.06, 1, 1] }) }, { translateY: reduced ? 0 : run.interpolate({ inputRange: [0, 0.86, 1], outputRange: [0, 0, -14] }) }] }]} accessibilityLiveRegion="assertive">
        <View style={[styles.tick, finish && { backgroundColor: colors.gold }]}><Ionicons name={finish ? 'trophy' : 'checkmark'} size={30} color={colors.white} /></View>
        <T w="extrabold" size={finish ? 22 : 17} style={{ textAlign: 'center' }}>{finish ? t('Congratulations!') : t(CHEERS[(burst - 1) % CHEERS.length])}</T>
        {finish ? <T size={14} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t('You said the whole paragraph right.')}</T> : null}
        {gained > 0 ? <Earned key={burst} gain={gain} reduced={reduced} /> : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 20 },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.good },
  top: { justifyContent: 'flex-start', paddingTop: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16, ...shadow },
  badge: { alignItems: 'center', gap: 6, backgroundColor: colors.white, borderRadius: radius.lg, paddingVertical: 18, paddingHorizontal: 22, maxWidth: 300, ...shadow },
  tick: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.good, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute' },
  halo: { position: 'absolute', width: 180, height: 180, borderRadius: 90, borderWidth: 3, borderColor: colors.good },
  earned: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line, alignSelf: 'stretch' },
  plus: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: '#17823F' },
});
