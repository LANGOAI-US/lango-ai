// The first thing seen after a recording: the score out of 10 in a big ring that sweeps in once, the level,
// and what it was measured on. With motion reduced the ring is simply drawn full.
// When the saved sessions show good news (the best score so far, or higher than last time) a badge says so, and a
// new best opens a ring of sparks once. Nothing is shown when there is nothing to compare with.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import { T } from './ui';
import { colors, radius, shadow } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

const SIZE = 172;
const STROKE = 15;
const R = (SIZE - STROKE) / 2;
const AROUND = 2 * Math.PI * R;
const SWEEP_MS = 900;

export function ScoreHero({ score, level, label, chips, date, news, burst }: {
  score: number;
  level: string | null;
  label: string;
  chips: { icon: keyof typeof Ionicons.glyphMap; text: string }[];
  date: string;
  /** Good news about this score, from the learner's own earlier sessions. */
  news?: { text: string; best?: boolean };
  /** Play the sparks once: a score just earned that is the best so far. */
  burst?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <View style={styles.card}>
      {burst && !reduced ? <Sparks /> : null}
      <Gauge score={score} />
      {news ? (
        <View style={[styles.news, news.best && { backgroundColor: colors.goldSoft }]}>
          <Ionicons name={news.best ? 'trophy' : 'trending-up'} size={15} color={news.best ? BEST_INK : colors.good} />
          <T w="bold" size={13} color={news.best ? BEST_INK : colors.good} style={{ flexShrink: 1, textAlign: 'center' }}>{news.text}</T>
        </View>
      ) : null}
      <T w="extrabold" size={21} style={{ marginTop: 12, textAlign: 'center', lineHeight: 28 }}>{label}</T>
      <Meta level={level} chips={chips} />
      <T size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>{date}</T>
    </View>
  );
}

const NATIVE = Platform.OS !== 'web';
// Dark gold: readable on the soft gold badge.
const BEST_INK = '#7A5800';
const DOTS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 + 0.3;
  const far = 118 + (i % 3) * 22;
  return { x: Math.cos(angle) * far, y: Math.sin(angle) * far, size: 6 + (i % 3) * 3, tint: i % 3 };
});
const TINTS = [colors.gold, colors.brand, colors.good];

/** Sparks leave the ring once, as the score lands. One animated value drives them all; nothing loops. */
function Sparks() {
  const [run] = useState(() => new Animated.Value(0));
  const [on, setOn] = useState(true);
  useEffect(() => {
    const anim = Animated.timing(run, { toValue: 1, duration: 1300, delay: SWEEP_MS - 200, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    anim.start(({ finished }) => { if (finished) setOn(false); });
    return () => anim.stop();
  }, [run]);
  if (!on) return null;
  return (
    <View style={styles.sparks} pointerEvents="none">
      {DOTS.map((d, i) => (
        <Animated.View
          key={i}
          style={{ position: 'absolute', width: d.size, height: d.size, borderRadius: d.size / 2, backgroundColor: TINTS[d.tint], opacity: run.interpolate({ inputRange: [0, 0.05, 0.6, 1], outputRange: [0, 1, 1, 0] }), transform: [
            { translateX: run.interpolate({ inputRange: [0, 1], outputRange: [d.x * 0.55, d.x] }) },
            { translateY: run.interpolate({ inputRange: [0, 1], outputRange: [d.y * 0.55, d.y] }) },
            { scale: run.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1, 0.4] }) },
          ] }}
        />
      ))}
    </View>
  );
}

/** Only the ring redraws while it sweeps. */
function Gauge({ score }: { score: number }) {
  const { t } = useT();
  const reduced = useReducedMotion();
  const [part, setPart] = useState(0);
  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const began = Date.now();
    const step = () => {
      const x = Math.min(1, (Date.now() - began) / SWEEP_MS);
      setPart(1 - (1 - x) ** 3);
      if (x < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reduced]);
  const shownPart = reduced ? 1 : part;
  const full = Math.max(0, Math.min(1, score / 10));
  return (
    <View style={styles.gauge} accessible accessibilityLabel={`${score.toFixed(1)} ${t('out of 10')}`}>
      <Svg width={SIZE} height={SIZE} style={styles.svg}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={colors.brandSoft} strokeWidth={STROKE} fill="none" />
        {full * shownPart > 0 ? <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={colors.brand} strokeWidth={STROKE} fill="none" strokeLinecap="round" strokeDasharray={`${AROUND} ${AROUND}`} strokeDashoffset={AROUND * (1 - full * shownPart)} /> : null}
      </Svg>
      <T w="extrabold" size={52} color={colors.ink} style={{ lineHeight: 62 }}>{(score * shownPart).toFixed(1)}</T>
      <T w="medium" size={13} color={colors.inkFaint}>{t('out of 10')}</T>
    </View>
  );
}

function Meta({ level, chips }: { level: string | null; chips: { icon: keyof typeof Ionicons.glyphMap; text: string }[] }) {
  const { t } = useT();
  return (
    <View style={styles.chips}>
      {level ? (
        <View style={[styles.chip, { backgroundColor: colors.brand }]}>
          <Ionicons name="ribbon" size={13} color={colors.white} />
          <T w="bold" size={13} color={colors.white}>{t('Level {level}', { level })}</T>
        </View>
      ) : null}
      {chips.map((c) => (
        <View key={c.text} style={styles.chip}>
          <Ionicons name={c.icon} size={13} color={colors.inkSoft} />
          <T w="medium" size={13} color={colors.inkSoft}>{c.text}</T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.xl, paddingVertical: 22, paddingHorizontal: 16, ...shadow },
  gauge: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  svg: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  news: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, backgroundColor: colors.goodSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  sparks: { position: 'absolute', top: 22, left: 0, right: 0, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.cardMuted, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
});
