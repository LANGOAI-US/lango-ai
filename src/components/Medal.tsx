// The medal of a level, and the ring around it that shows how far the next level is. One drawing for every page
// that shows points, so the level looks the same everywhere. Only shapes: nothing here loads or calls the network.
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import type { League } from '@/lib/score';
import { colors } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';

const NATIVE = Platform.OS !== 'web';
const Arc = Animated.createAnimatedComponent(Circle);

/** The two colours of each medal, light to dark. */
export const MEDAL: Record<League, [string, string]> = {
  Bronze: ['#E0A070', '#B8743E'],
  Silver: ['#C9CFDB', '#8E97AB'],
  Gold: ['#FFD95A', '#E8A800'],
  Platinum: ['#8FDDE2', '#3E9FA9'],
  Diamond: ['#9FB0FF', '#5B6FE6'],
};

export function Medal({ league, size, locked }: { league: League; size: number; locked?: boolean }) {
  return (
    <LinearGradient colors={MEDAL[league]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={locked ? 'lock-closed' : 'star'} size={Math.round(size * (locked ? 0.4 : 0.5))} color={colors.white} />
    </LinearGradient>
  );
}

/**
 * The medal inside its ring. `part` is how far the next level is (0 to 1). When `part` or the level changes after
 * the first drawing, the ring fills to the new place, the medal gives one small jump and a light crosses it: that
 * is the moment points were earned. A new level starts its ring from empty. With motion reduced nothing moves.
 */
export function LevelRing({ league, part, size = 36, stroke = 3, track = colors.line, color }: { league: League; part: number; size?: number; stroke?: number; track?: string; color?: string }) {
  const reduced = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const inner = size - stroke * 2 - 4;
  const [fill] = useState(() => new Animated.Value(part));
  const [jump] = useState(() => new Animated.Value(0));
  const [shine] = useState(() => new Animated.Value(0));
  const was = useRef({ league, part });
  useEffect(() => {
    const old = was.current;
    was.current = { league, part };
    if (old.league === league && old.part === part) return;
    if (reduced) { fill.setValue(part); return; }
    if (old.league !== league) fill.setValue(0);
    // The ring is an SVG stroke, which the native thread cannot drive: one short run, never a loop.
    const grow = Animated.timing(fill, { toValue: part, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    jump.setValue(0);
    shine.setValue(0);
    const hop = Animated.spring(jump, { toValue: 1, friction: 5, tension: 120, useNativeDriver: NATIVE });
    const pass = Animated.timing(shine, { toValue: 1, duration: 800, delay: 150, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE });
    grow.start(); hop.start(); pass.start();
    return () => { grow.stop(); hop.stop(); pass.stop(); fill.setValue(part); };
  }, [league, part, reduced, fill, jump, shine]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Arc cx={size / 2} cy={size / 2} r={r} stroke={color || MEDAL[league][1]} strokeWidth={stroke} fill="none" strokeDasharray={`${c} ${c}`} strokeDashoffset={fill.interpolate({ inputRange: [0, 1], outputRange: [c, 0] })} strokeLinecap="round" />
      </Svg>
      <Animated.View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden', transform: [{ scale: jump.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.28, 1] }) }] }}>
        <Medal league={league} size={inner} />
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -inner * 0.2, left: 0, width: inner * 0.34, height: inner * 1.4, backgroundColor: 'rgba(255,255,255,0.55)', opacity: shine.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-inner * 0.6, inner * 1.3] }) }, { rotate: '20deg' }] }} />
      </Animated.View>
    </View>
  );
}

/** How much of the ring to draw: a first point is always visible, and the top level is a full ring. */
export const ringPart = (s: { next: League | null; progress: number }, points: number) => (s.next ? Math.max(points ? 0.04 : 0, s.progress) : 1);
