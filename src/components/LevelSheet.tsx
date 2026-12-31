// What the medal on Practice opens: the levels as a path with the learner's place on it, how far the next one
// is, and what earns points. LevelUp is the screen shown once when the learner has reached a new level.
// Only words, shapes and saved numbers: nothing here loads a recording or calls the network.
import { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, tap } from './ui';
import { LevelRing, Medal, MEDAL, ringPart } from './Medal';
import { LEAGUES, POINTS_MASTERED, POINTS_RIGHT, type League, type Score } from '@/lib/score';
import { colors, radius, shadowLg } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';

export function LevelSheet({ score, onClose }: { score: Score; onClose: () => void }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const at = LEAGUES.findIndex((l) => l.name === score.league);
  const along = (at + (score.next ? score.progress : 0)) / (LEAGUES.length - 1);
  // The level the learner tapped on the path: the line under it says what that one takes.
  const [pick, setPick] = useState(at);
  // One run when the sheet opens: the line grows to the learner's place and the bars to their share.
  const [grow] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) { grow.setValue(1); pop.setValue(1); return; }
    // Widths are layout, which the native thread cannot drive: one short run, never a loop.
    const a = Animated.timing(grow, { toValue: 1, duration: 900, delay: 250, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    const b = Animated.timing(pop, { toValue: 1, duration: 700, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [grow, pop, reduced]);
  const fromRight = score.right * POINTS_RIGHT;
  const fromFixed = score.mastered * POINTS_MASTERED;
  const picked = LEAGUES[pick];
  const about = pick === at
    ? (score.next ? t('{n} more points and you reach {league}.', { n: score.toNext, league: t(score.next) }) : t('This is the top level.'))
    : pick < at
      ? (pick === 0 ? t('This is where everyone starts.') : t('You reached {league} at {n} points.', { league: t(picked.name), n: picked.from }))
      : t('{league} starts at {n} points. {m} more to go.', { league: t(picked.name), n: picked.from, m: picked.from - score.points });
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={onClose} accessible={false} tabIndex={-1} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 10 }]} accessibilityViewIsModal role="dialog" aria-modal aria-label={t('Your level')}>
          <View style={styles.grab} />
          {/* The words scroll on a short phone; the button under them is always on screen. */}
          <ScrollView style={styles.scroll} bounces={false} showsVerticalScrollIndicator={false}>
          <View style={styles.head}>
            <LevelRing league={score.league} part={ringPart(score, score.points)} size={64} stroke={4} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13} color={colors.inkSoft}>{t('Your level')}</T>
              <T w="bold" size={24} style={{ lineHeight: 32 }} numberOfLines={1} accessibilityRole="header">{t(score.league)}</T>
            </View>
            <T w="bold" size={17} numberOfLines={1}>{t('{n} points', { n: score.points })}</T>
          </View>

          {/* The path. Every level is drawn in its own colour; the ones not reached yet carry a lock. A tap on one says what it takes. */}
          <View style={{ marginTop: 18 }}>
            <View style={styles.path}>
              <View style={styles.rail}>
                <Animated.View style={[styles.railDone, { backgroundColor: MEDAL[score.league][1], width: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${Math.round(along * 100)}%`] }) }]} />
              </View>
              {LEAGUES.map((l, k) => (
                <Pressable key={l.name} onPress={() => { tap(); setPick(k); }} accessibilityRole="button" accessibilityState={{ selected: k === pick }} accessibilityLabel={`${t(l.name)}, ${t('{n} points', { n: l.from })}`} style={[styles.stop, styles.stopTap]} hitSlop={{ top: 8, bottom: 30 }}>
                  <Animated.View style={[k === pick ? styles.here : styles.notHere, { opacity: k > at ? 0.6 : 1, transform: [{ scale: pop.interpolate({ inputRange: [0, Math.min(0.9, 0.15 + k * 0.17), 1], outputRange: [0.4, 0.4, 1], extrapolate: 'clamp' }) }] }]}>
                    <Medal league={l.name} size={k === at ? 38 : 30} locked={k > at} />
                  </Animated.View>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', marginTop: 6 }}>
              {LEAGUES.map((l, k) => (
                <View key={l.name} style={styles.stop}>
                  <T w={k === pick ? 'bold' : 'medium'} size={11} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(l.name)}</T>
                  <T size={11} color={colors.inkSoft}>{l.from}</T>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.next} accessibilityLiveRegion="polite">
            <T w="semibold" size={14}>{about}</T>
          </View>

          <T w="bold" size={15} style={{ marginTop: 16 }}>{t('How you earn points')}</T>
          <Earn n={POINTS_RIGHT} bg={colors.goodSoft} color="#146C3A" bar={colors.good} share={score.points ? fromRight / score.points : 0} grow={grow} title={t('A sentence you say right')} sub={t('Each new sentence counts once.')} sofar={t('So far: {n} sentences, {p} points', { n: score.right, p: fromRight })} />
          <Earn n={POINTS_MASTERED} bg={colors.goldSoft} color={colors.ink} bar={colors.gold} share={score.points ? fromFixed / score.points : 0} grow={grow} title={t('A mistake that stays fixed')} sub={t('You said it right on different days.')} sofar={t('So far: {n} mistakes, {p} points', { n: score.mastered, p: fromFixed })} />
          <T size={12} color={colors.inkSoft} style={{ marginTop: 12 }}>{t('No points for opening the app or repeating the same sentence. Every point is something you really said.')}</T>
          </ScrollView>

          <Pressable onPress={() => { tap(); onClose(); }} accessibilityRole="button" style={({ pressed }) => [styles.ok, { opacity: pressed ? 0.9 : 1 }]}>
            <T w="semibold" size={15} color={colors.white}>{t('Got it')}</T>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** One way to earn points, with what the learner has really earned that way and its share of all their points as a bar. */
function Earn({ n, bg, color, bar, share, grow, title, sub, sofar }: { n: number; bg: string; color: string; bar: string; share: number; grow: Animated.Value; title: string; sub: string; sofar: string }) {
  return (
    <View style={styles.earn}>
      <View style={[styles.plus, { backgroundColor: bg }]}><T w="bold" size={15} color={color}>+{n}</T></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" size={14}>{title}</T>
        <T size={12} color={colors.inkSoft}>{sub}</T>
        <View style={styles.bar}>
          <Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: bar, width: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${Math.round(share * 100)}%`] }) }} />
        </View>
        <T w="semibold" size={12}>{sofar}</T>
      </View>
    </View>
  );
}

// Confetti at the two edges only, so no piece ever lies on the words. Fixed places: no random numbers in render.
const BITS = Array.from({ length: 14 }, (_, k) => {
  const f = (n: number) => Math.abs(Math.sin((k + 1) * 12.9898 * n) * 43758.5453) % 1;
  return { side: k % 2 ? 'start' : 'end', off: 6 + f(1) * 26, top: 8 + f(2) * 46, round: f(3) > 0.5, turn: `${Math.round(f(4) * 180)}deg`, color: [colors.brand, colors.gold, colors.good, '#5B6FE6', colors.white, colors.filler][k % 6] } as const;
});

/** Shown once, when the points have just carried the learner into `league`. */
export function LevelUp({ league, onClose, onHear }: { league: League; onClose: () => void; onHear: () => void }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => { tap('success'); }, []);
  // A short phone gets a smaller medal, and the middle scrolls if it still does not fit.
  const short = useWindowDimensions().height < 620;
  useEffect(() => {
    if (reduced) { a.setValue(1); return; }
    const anim = Animated.timing(a, { toValue: 1, duration: 700, easing: Easing.out(Easing.back(1.6)), useNativeDriver: NATIVE });
    anim.start();
    return () => anim.stop();
  }, [a, reduced]);
  const k = LEAGUES.findIndex((l) => l.name === league);
  const from = LEAGUES[k].from;
  const after = LEAGUES[k + 1];
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.up, { paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 12) + 16 }]} accessibilityViewIsModal>
        {BITS.map((b, i) => (
          <Animated.View key={i} style={[b.round ? styles.dot : styles.strip, { backgroundColor: b.color, top: `${b.top}%`, [b.side]: b.off, opacity: a, transform: [{ scale: a }, { rotate: b.turn }] }]} />
        ))}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.upMid} bounces={false} showsVerticalScrollIndicator={false} accessibilityLiveRegion="polite">
          <T w="bold" size={13} color="#D9DBEA" style={{ letterSpacing: 1 }}>{t('You moved up')}</T>
          <Animated.View style={[styles.big, { transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
            <Medal league={league} size={short ? 96 : 136} />
          </Animated.View>
          <T w="extrabold" size={34} color={colors.white} style={{ lineHeight: 44, textAlign: 'center' }} accessibilityRole="header">{t(league)}</T>
          <T size={15} color="#D9DBEA" style={{ textAlign: 'center' }}>{t('{n} points, and every one of them is something you really said.', { n: from })}</T>
          {after ? <T size={13} color="#D9DBEA" style={{ textAlign: 'center', marginTop: 8 }}>{t('Next: {league} at {n} points', { league: t(after.name), n: after.from })}</T> : null}
        </ScrollView>
        <Pressable onPress={() => { tap(); onHear(); }} accessibilityRole="button" style={({ pressed }) => [styles.hear, { opacity: pressed ? 0.85 : 1 }]}>
          <Ionicons name="pulse" size={18} color={colors.white} />
          <T w="semibold" size={15} color={colors.white} style={{ flexShrink: 1, textAlign: 'center' }}>{t('Hear yourself then and now')}</T>
        </Pressable>
        <Pressable onPress={() => { tap(); onClose(); }} accessibilityRole="button" style={({ pressed }) => [styles.go, { opacity: pressed ? 0.9 : 1 }]}>
          <T w="bold" size={16}>{t('Keep going')}</T>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(14,16,32,0.6)' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  sheet: { maxHeight: '92%', backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: 22, paddingTop: 10, ...shadowLg },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 },
  path: { flexDirection: 'row', alignItems: 'center', height: 46 },
  // The rail runs from the middle of the first medal to the middle of the last: a tenth of the row in from each side.
  rail: { position: 'absolute', start: '10%', end: '10%', top: 21, height: 4, borderRadius: 2, backgroundColor: colors.line },
  railDone: { height: 4, borderRadius: 2 },
  stop: { flex: 1, alignItems: 'center', minWidth: 0 },
  // The whole height of the row answers a tap (a browser has no hitSlop).
  stopTap: { alignSelf: 'stretch', justifyContent: 'center', minHeight: 46 },
  notHere: { padding: 2, borderRadius: 24, borderWidth: 2, borderColor: 'transparent' },
  here: { padding: 2, borderRadius: 24, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card },
  next: { marginTop: 14, backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12 },
  earn: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 12 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 6, marginBottom: 4, overflow: 'hidden' },
  plus: { width: 52, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  ok: { marginTop: 16, minHeight: 50, borderRadius: radius.pill, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  up: { flex: 1, backgroundColor: colors.ink, paddingHorizontal: 24, gap: 10 },
  upMid: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 24 },
  big: { padding: 6, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.3)', marginVertical: 8 },
  dot: { position: 'absolute', width: 10, height: 10, borderRadius: 5 },
  strip: { position: 'absolute', width: 8, height: 16, borderRadius: 3 },
  hear: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 54, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.14)' },
  go: { minHeight: 54, borderRadius: radius.pill, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
