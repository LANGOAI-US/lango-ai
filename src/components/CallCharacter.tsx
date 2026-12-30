// The person on a rehearsal call, drawn in code (no image, video or 3D files) from the look the learner
// described (src/lib/look.ts). Like Santa, every part can move: they breathe, blink, tilt their head when
// they listen and look up when they think, and the mouth follows the real audio of the line being said
// (speechClock). It is a cartoon of an AI role, never a picture of a real person.
// Everything except the mouth runs on the native thread on phones. With reduced motion on, only the mouth moves.
import { memo, useEffect, useMemo, useRef, useState, useId } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { speechClock } from '@/lib/voice';
import type { Look } from '@/lib/look';

// Everything a screen needs to show a face comes from this one file (see `useFace` in the screens).
export { fullLook, HAIR, HAIR_COLOR, BEARD, AGE, EYES, EYE_COLOR, OUTFIT, OUTFIT_COLOR } from '@/lib/look';
/** The wall behind the person, by what they wear. */
const EYE_SHAPE: Record<Look['eyes'], { w: number; h: number; iris: number }> = {
  round: { w: 19, h: 16, iris: 10 },
  almond: { w: 23, h: 12, iris: 10 },
  wide: { w: 22, h: 20, iris: 12 },
  narrow: { w: 21, h: 9, iris: 8 },
};
export const IRIS: Record<Look['eyeColor'], string> = { dark: '#2A2233', brown: '#6B3E22', hazel: '#8F6B2C', green: '#3E7B4C', blue: '#3B6FB3', grey: '#7B8794' };
export const ROOM: Record<Look['outfit'], [string, string]> = {
  suit: ['#C9D4F2', '#8E9DD6'], shirt: ['#FBD9C6', '#F0A98F'], casual: ['#FCE7A8', '#F4B95F'], tshirt: ['#D4F0E4', '#93D3B6'],
  hoodie: ['#E2D9F7', '#B3A2E4'], jacket: ['#D7E6F2', '#9EBBD3'], dress: ['#FAD6E3', '#EFA2BE'], abaya: ['#F3E6CF', '#DDBE8C'],
};

const NATIVE = Platform.OS !== 'web';
export type CallMood = 'idle' | 'speaking' | 'listening' | 'thinking';

// The drawing is 240 x 280; overlays (eyes, brows, mouth) are placed in the same units.
const W = 240;
const H = 280;
export const SKIN = ['#FBDCC4', '#F1C6A2', '#D9A27A', '#B07A52', '#7C4F33'];
const SKIN_SHADE = ['#EDBFA3', '#DDA982', '#BE865F', '#93603D', '#5F3A24'];
export const HAIR_FILL: Record<Look['hairColor'], [string, string]> = {
  black: ['#2B2833', '#15131A'], brown: ['#6B4630', '#43291A'], blond: ['#E5C27C', '#C39A4E'],
  red: ['#C8633A', '#96421F'], grey: ['#A9ABB5', '#7F818C'], white: ['#F1F1F5', '#CFCFD9'],
};
const SCARF: [string, string] = ['#7383E0', '#4C5BB8'];
const OUTFIT_FILL: Record<Look['outfit'], [string, string]> = {
  suit: ['#3A4163', '#1E2238'], shirt: ['#5C8BF5', '#3563D6'], casual: ['#45C596', '#2A9C72'], tshirt: ['#F2F2F6', '#CFD0DA'],
  hoodie: ['#8A6FE0', '#6449C2'], jacket: ['#4F6A84', '#33475C'], dress: ['#E5507E', '#BE2F5C'], abaya: ['#2E2A36', '#17141D'],
};
/** A chosen clothes colour: the light and the dark of it. */
export const CLOTH_COLOR: Record<NonNullable<Look['outfitColor']>, [string, string]> = {
  red: ['#E5484D', '#B42D33'], pink: ['#F07FAA', '#CF4F82'], orange: ['#F59A3C', '#D2741A'], yellow: ['#F5CD47', '#D6A91E'],
  green: ['#45C596', '#2A9C72'], teal: ['#2DB3B0', '#1B8987'], blue: ['#5C8BF5', '#3563D6'], purple: ['#8A6FE0', '#6449C2'],
  black: ['#34313D', '#1A1820'], white: ['#F4F4F8', '#D2D3DD'],
};

/** How open the mouth is for one letter: wide vowels open most, lips closed for m, b and p. */
function openness(ch: string): number {
  const c = ch.toLowerCase();
  if (/[aáàâäoóòôö\u0627]/.test(c)) return 1;
  if (/[eéèêëuúùûü\u0648]/.test(c)) return 0.75;
  if (/[iíìîïy\u064a]/.test(c)) return 0.55;
  if (/[mbp]/.test(c)) return 0.05;
  if (/[fvw]/.test(c)) return 0.2;
  if (/\s/.test(c)) return 0.12;
  if (/[.,!?;:\u060c\u061f]/.test(c)) return 0.05;
  return 0.35;
}

// Memoised: a screen that redraws once a second while the mic is on does not redraw the face with it.
export const CallCharacter = memo(function CallCharacter({ look, gender, mood = 'idle', line, lineKey, echo, size = 240, reduced = false }: {
  look: Look;
  /** From the voice chosen for the person, or chosen on My mirror: the face, shoulders and a tie on a suit. */
  gender: 'female' | 'male';
  mood?: CallMood;
  /** The line being said right now, for the mouth. */
  line?: string;
  /** The speech key of that line (from speakAndWait), so the mouth follows the right audio. */
  lineKey?: string;
  /** The loudness of the learner's own mic, 0 to 1 (the mirror on a practice card): while the mood is "listening"
   *  the mouth opens with it, like a mirror. Only this drawing reads it, so nothing is redrawn. */
  echo?: Animated.Value;
  size?: number;
  reduced?: boolean;
}) {
  const k = size / W;
  const [breath] = useState(() => new Animated.Value(0));
  const [blink] = useState(() => new Animated.Value(1));
  const [tilt] = useState(() => new Animated.Value(0));
  const [brow] = useState(() => new Animated.Value(0));
  const [gaze] = useState(() => new Animated.Value(0));
  const [mouth] = useState(() => new Animated.Value(0.08));

  // On phones the breath runs on the native thread. In a browser it is a CSS animation (see `breathWeb` below):
  // a loop driven from JavaScript would cost script on every frame for as long as the face is on screen.
  useEffect(() => {
    if (reduced || !NATIVE) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      Animated.timing(breath, { toValue: 0, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breath, reduced]);

  useEffect(() => {
    // In a browser the blink is a CSS animation too (`blinkWeb`).
    if (reduced || !NATIVE) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        if (!live) return;
        Animated.sequence([
          Animated.timing(blink, { toValue: 0.1, duration: 80, useNativeDriver: NATIVE }),
          Animated.timing(blink, { toValue: 1, duration: 120, useNativeDriver: NATIVE }),
        ]).start(next);
      }, 2400 + Math.random() * 2600);
    };
    next();
    return () => { live = false; clearTimeout(timer); };
  }, [blink, reduced]);

  useEffect(() => {
    const to = (v: Animated.Value, x: number) => Animated.timing(v, { toValue: x, duration: reduced ? 0 : 380, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    Animated.parallel([
      to(tilt, mood === 'listening' ? 1 : mood === 'thinking' ? -0.6 : 0),
      to(brow, mood === 'listening' ? 1 : mood === 'thinking' ? 0.6 : 0),
      to(gaze, mood === 'thinking' ? 1 : 0),
    ]).start();
  }, [mood, tilt, brow, gaze, reduced]);

  // The mouth: every frame, find the letter the voice is on and ease towards its shape.
  const text = useMemo(() => (line || '').replace(/\s+/g, ' '), [line]);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    let cur = 0.08;
    const stop = () => { if (raf.current != null) cancelAnimationFrame(raf.current); raf.current = null; };
    if (mood !== 'speaking' || !text) {
      // A still drawing (reduced) just sets the mouth: no animation for each of the small pictures on My mirror.
      if (reduced) mouth.setValue(0.08);
      else Animated.timing(mouth, { toValue: 0.08, duration: 160, useNativeDriver: false }).start();
      return stop;
    }
    const started = Date.now();
    const tick = () => {
      const c = speechClock();
      let target = 0.1;
      if (c && (!lineKey || c.key === lineKey)) {
        // Unknown length (still loading): assume about 14 letters a second.
        const dur = c.duration > 0 ? c.duration : text.length / 14;
        const p = Math.min(0.999, Math.max(0, c.at / dur));
        const i = Math.floor(p * text.length);
        target = (openness(text[i] || ' ') + openness(text[i + 1] || ' ')) / 2;
      } else if (!c && Date.now() - started > 30000) {
        raf.current = null;
        return;
      }
      const nextVal = cur + (target - cur) * 0.45;
      // Only touch the view when the shape really changes (not while the voice is still loading).
      if (Math.abs(nextVal - cur) > 0.01) { cur = nextVal; mouth.setValue(cur); }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return stop;
  }, [mood, text, lineKey, mouth, reduced]);

  const skin = SKIN[look.skin - 1];
  const shade = SKIN_SHADE[look.skin - 1];
  const scarf = look.hair === 'scarf';
  const [hairA, hairB] = scarf ? SCARF : HAIR_FILL[look.hairColor];
  const browColor = scarf || look.hair === 'bald' ? '#3D2E28' : look.hairColor === 'blond' ? '#A9823F' : look.hairColor === 'white' ? '#B9BAC4' : hairB;
  const [clothA, clothB] = look.outfitColor ? CLOTH_COLOR[look.outfitColor] : OUTFIT_FILL[look.outfit] || OUTFIT_FILL.casual;
  const woman = gender === 'female';
  // Earrings and lashes only on a woman without a beard (a rehearsal person may be described with one).
  const feminine = woman && look.beard === 'none';
  // Unique for each drawing: two drawings of the same look (the mirror's builder kept behind its call, or the small
  // and large face on one call) must not share gradient ids, or a hidden copy's gradients leave the visible one blank.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = `cc${uid}${look.skin}${look.hairColor}${look.hair}${look.outfit}${look.outfitColor || ''}`;
  // The eye's shape: its size, the iris size, and for almond eyes a leaf shape (the outer corners pointed).
  const eye = EYE_SHAPE[look.eyes] || EYE_SHAPE.round;
  const iris = IRIS[look.eyeColor] || IRIS.dark;
  const eyeRadius = (left: boolean) =>
    look.eyes === 'almond'
      ? left
        ? { borderTopRightRadius: eye.h * k, borderBottomLeftRadius: eye.h * k, borderTopLeftRadius: 3 * k, borderBottomRightRadius: 3 * k }
        : { borderTopLeftRadius: eye.h * k, borderBottomRightRadius: eye.h * k, borderTopRightRadius: 3 * k, borderBottomLeftRadius: 3 * k }
      : { borderRadius: (eye.h / 2 + 1) * k };
  const browH = woman ? 4 : 6.5;
  const browTilt = look.mood === 'serious' ? 9 : look.mood === 'friendly' ? -6 : 0;
  const smile = look.mood === 'friendly' ? 'M103 147 Q120 163 137 147' : look.mood === 'serious' ? 'M106 153 Q120 150 134 153' : 'M105 150 Q120 157 135 150';

  const bob = breath.interpolate({ inputRange: [0, 1], outputRange: [0, -3 * k] });
  const rotate = tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-4deg', '5deg'] });
  const browY = brow.interpolate({ inputRange: [0, 1], outputRange: [0, -4 * k] });
  const eyeY = gaze.interpolate({ inputRange: [0, 1], outputRange: [0, -3 * k] });
  // The learner's own voice (the mirror on a practice card): the mouth takes one of three shapes, and the view is
  // touched only when the shape changes. Room noise stays a closed mouth.
  useEffect(() => {
    if (!echo || mood !== 'listening') return;
    let shape = 0.08;
    const id = echo.addListener(({ value }) => {
      const next = value < 0.3 ? 0.08 : value < 0.6 ? 0.45 : 0.85;
      if (next !== shape) { shape = next; mouth.setValue(next); }
    });
    return () => { echo.removeListener(id); mouth.setValue(0.08); };
  }, [echo, mood, mouth]);
  const lips = mouth;
  const closed = lips.interpolate({ inputRange: [0.08, 0.2], outputRange: [1, 0], extrapolate: 'clamp' });
  const open = lips.interpolate({ inputRange: [0.08, 0.2], outputRange: [0, 1], extrapolate: 'clamp' });
  const at = (x: number, y: number, w: number, h: number) => ({ position: 'absolute' as const, left: (x - w / 2) * k, top: (y - h / 2) * k, width: w * k, height: h * k });

  return (
    <Animated.View style={[{ width: W * k, height: H * k }, NATIVE ? { transform: [{ translateY: bob }] } : reduced ? null : styles.breathWeb]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Shoulders and clothes */}
      <Svg width={W * k} height={H * k} viewBox={`0 0 ${W} ${H}`} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={clothA} />
            <Stop offset="1" stopColor={clothB} />
          </LinearGradient>
        </Defs>
        {look.hair === 'long' ? <Path d="M56 112 Q50 40 120 38 Q190 40 184 112 L190 206 Q164 222 152 196 L88 196 Q76 222 50 206 Z" fill={hairB} /> : null}
        {scarf ? <Path d="M54 118 Q48 36 120 34 Q192 36 186 118 Q194 196 166 226 L74 226 Q46 196 54 118 Z" fill={hairB} /> : null}
        {/* A woman's neck and shoulders are a little narrower. */}
        <Rect x={woman ? 103 : 100} y={160} width={woman ? 34 : 40} height={52} rx={14} fill={shade} />
        {/* The chin's shadow on the neck gives the face some depth. */}
        <Ellipse cx={120} cy={176} rx={woman ? 18 : 21} ry={9} fill="#000000" opacity={0.12} />
        <Path d={woman ? 'M30 280 Q32 220 90 203 L150 203 Q208 220 210 280 Z' : 'M18 280 Q20 214 84 202 L156 202 Q220 214 222 280 Z'} fill={`url(#${id}c)`} />
        {look.outfit === 'suit' ? (
          <G>
            <Path d="M98 202 L120 242 L142 202 Z" fill="#FFFFFF" />
            {!woman ? <Path d="M115 208 L125 208 L129 250 L120 264 L111 250 Z" fill="#EC2D5E" /> : null}
            <Path d="M98 202 L120 242 L100 262 L82 214 Z" fill={clothA} />
            <Path d="M142 202 L120 242 L140 262 L158 214 Z" fill={clothA} />
            <Path d="M98 202 L120 242 L100 262 L82 214 Z" fill="#000000" opacity={0.12} />
          </G>
        ) : look.outfit === 'shirt' ? (
          <G>
            <Path d="M100 202 L120 226 L140 202 Z" fill={skin} />
            <Path d="M96 200 L120 228 L104 240 L84 208 Z" fill="#FFFFFF" opacity={0.92} />
            <Path d="M144 200 L120 228 L136 240 L156 208 Z" fill="#FFFFFF" opacity={0.92} />
            {[244, 260].map((y) => <Circle key={y} cx={120} cy={y} r={2.2} fill="#FFFFFF" opacity={0.8} />)}
          </G>
        ) : look.outfit === 'tshirt' ? (
          // A round neck with a rib.
          <Path d="M98 203 Q120 224 142 203" stroke={clothB} strokeWidth={5} fill="none" strokeLinecap="round" />
        ) : look.outfit === 'hoodie' ? (
          <G>
            {/* The hood lying around the neck, its two strings and the front pocket. */}
            <Path d="M78 208 Q84 192 104 196 Q120 226 136 196 Q156 192 162 208 Q150 232 120 236 Q90 232 78 208 Z" fill={clothB} />
            <Path d="M112 230 L109 258" stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round" />
            <Path d="M128 230 L131 258" stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round" />
            <Path d="M88 266 Q120 260 152 266 L158 280 L82 280 Z" fill={clothB} opacity={0.55} />
          </G>
        ) : look.outfit === 'jacket' ? (
          <G>
            {/* An open jacket over a light top, with a collar. */}
            <Path d="M104 202 L120 222 L136 202 L140 280 L100 280 Z" fill="#F1F1F6" />
            <Path d="M100 202 L84 214 L104 240 L110 212 Z" fill={clothB} />
            <Path d="M140 202 L156 214 L136 240 L130 212 Z" fill={clothB} />
            <Path d="M101 230 L99 280" stroke={clothB} strokeWidth={3} />
            <Path d="M139 230 L141 280" stroke={clothB} strokeWidth={3} />
          </G>
        ) : look.outfit === 'dress' ? (
          <G>
            {/* A soft V neckline and a thin necklace. */}
            <Path d="M96 203 Q120 246 144 203 Z" fill={skin} />
            <Path d="M104 210 Q120 232 136 210" stroke="#F5D37A" strokeWidth={1.6} fill="none" />
            <Circle cx={120} cy={226} r={3} fill="#F5D37A" />
          </G>
        ) : look.outfit === 'abaya' ? (
          <G>
            {/* A long robe: a closed front and a gold trim along the neck and the front. */}
            <Path d="M96 203 Q120 224 144 203" stroke="#E2B65A" strokeWidth={3} fill="none" strokeLinecap="round" />
            <Path d="M120 220 L120 280" stroke="#E2B65A" strokeWidth={2.5} />
            <Path d="M120 220 L120 280" stroke={clothB} strokeWidth={8} opacity={0.25} />
          </G>
        ) : (
          <Path d="M94 202 Q120 226 146 202 Q120 214 94 202 Z" fill={clothB} />
        )}
        {scarf ? <Path d="M78 200 Q120 236 162 200 Q150 226 120 230 Q90 226 78 200 Z" fill={hairA} /> : null}
      </Svg>

      {/* The head turns as one piece */}
      <Animated.View style={[at(120, 110, W, 220), { transform: [{ rotate }] }]}>
        <Svg width={W * k} height={220 * k} viewBox="0 0 240 220">
          <Defs>
            <RadialGradient id={`${id}f`} cx="42%" cy="34%" r="75%">
              <Stop offset="0" stopColor={skin} />
              <Stop offset="1" stopColor={shade} />
            </RadialGradient>
            <LinearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={hairA} />
              <Stop offset="1" stopColor={hairB} />
            </LinearGradient>
          </Defs>
          {look.hair === 'bun' ? <Circle cx={120} cy={42} r={22} fill={`url(#${id}h)`} /> : null}
          {scarf ? null : (
            <G>
              <Ellipse cx={64} cy={122} rx={9} ry={13} fill={shade} />
              <Ellipse cx={176} cy={122} rx={9} ry={13} fill={shade} />
              <Ellipse cx={65} cy={123} rx={4} ry={7} fill="#000000" opacity={0.1} />
              <Ellipse cx={175} cy={123} rx={4} ry={7} fill="#000000" opacity={0.1} />
              {feminine ? (
                <G fill="#F2C94C">
                  <Circle cx={64} cy={137} r={3.4} />
                  <Circle cx={176} cy={137} r={3.4} />
                </G>
              ) : null}
            </G>
          )}
          <Ellipse cx={120} cy={116} rx={woman ? 53 : 56} ry={woman ? 62 : 63} fill={`url(#${id}f)`} />
          {/* A man's jaw is a little squarer. */}
          {!woman ? <Path d="M78 150 Q84 176 120 180 Q156 176 162 150 Q160 172 120 179.5 Q80 172 78 150 Z" fill={shade} opacity={0.35} /> : null}
          {look.mood === 'serious' ? null : (
            <G>
              <Circle cx={86} cy={138} r={11} fill="#F2877E" opacity={0.28} />
              <Circle cx={154} cy={138} r={11} fill="#F2877E" opacity={0.28} />
            </G>
          )}
          <Path d="M115 126 Q119 138 127 132" stroke={shade} strokeWidth={3.5} fill="none" strokeLinecap="round" />
          {look.age === 'older' ? (
            <G stroke={shade} strokeWidth={2} fill="none" strokeLinecap="round" opacity={0.9}>
              <Path d="M98 84 Q120 79 142 84" />
              <Path d="M92 142 Q89 150 93 158" />
              <Path d="M148 142 Q151 150 147 158" />
            </G>
          ) : null}
          {look.beard === 'short' ? <Path d="M67 128 Q70 180 120 181 Q170 180 173 128 Q164 160 138 142 Q120 138 102 142 Q76 160 67 128 Z" fill={hairB} opacity={0.42} /> : null}
          {look.beard === 'full' ? <Path d="M65 122 Q62 190 120 198 Q178 190 175 122 Q166 152 140 140 Q120 134 100 140 Q74 152 65 122 Z" fill={`url(#${id}h)`} /> : null}
          {look.hair === 'short' ? <Path d="M64 112 Q56 48 120 46 Q184 48 176 112 Q170 84 150 72 Q112 86 82 72 Q68 86 64 112 Z" fill={`url(#${id}h)`} /> : null}
          {look.hair === 'long' || look.hair === 'bun' ? <Path d="M63 118 Q54 46 120 44 Q186 46 177 118 Q172 82 142 66 Q116 92 76 92 Q66 100 63 118 Z" fill={`url(#${id}h)`} /> : null}
          {look.hair === 'curly' ? (
            <G fill={`url(#${id}h)`}>
              {[[68, 96], [72, 72], [90, 54], [112, 46], [136, 46], [156, 56], [170, 74], [173, 98], [120, 60], [98, 68], [144, 68]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={17} />)}
            </G>
          ) : null}
          {look.hair === 'bald' ? (
            <G>
              <Path d="M64 110 Q62 92 70 84 Q70 100 68 116 Z" fill={hairB} />
              <Path d="M176 110 Q178 92 170 84 Q170 100 172 116 Z" fill={hairB} />
              <Ellipse cx={102} cy={72} rx={16} ry={8} fill="#FFFFFF" opacity={0.22} />
            </G>
          ) : null}
          {scarf ? <Path fillRule="evenodd" d="M56 118 Q50 40 120 38 Q190 40 184 118 Q188 184 120 190 Q52 184 56 118 Z M120 66 Q76 66 76 122 Q76 176 120 178 Q164 176 164 122 Q164 66 120 66 Z" fill={`url(#${id}h)`} /> : null}
          {/* A soft shine on the hair or headscarf, so it reads as hair and not a flat cap. */}
          {look.hair === 'short' || look.hair === 'long' || look.hair === 'bun' ? <Path d="M84 64 Q110 52 142 58" stroke="#FFFFFF" strokeWidth={6} strokeLinecap="round" fill="none" opacity={0.18} /> : null}
          {look.hair === 'curly' ? <G fill="#FFFFFF" opacity={0.16}>{[[86, 50], [110, 40], [134, 40], [154, 50]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={5} />)}</G> : null}
          {scarf ? <Path d="M74 70 Q100 46 140 48" stroke="#FFFFFF" strokeWidth={7} strokeLinecap="round" fill="none" opacity={0.2} /> : null}
        </Svg>
        {/* Eyebrows: thinner for a woman */}
        <Animated.View style={[at(99, 99, 24, browH), { backgroundColor: browColor, borderRadius: 3 * k, transform: [{ translateY: browY }, { rotate: `${browTilt}deg` }] }]} />
        <Animated.View style={[at(141, 99, 24, browH), { backgroundColor: browColor, borderRadius: 3 * k, transform: [{ translateY: browY }, { rotate: `${-browTilt}deg` }] }]} />
        {/* Eyes */}
        {[99, 141].map((x) => (
          <Animated.View key={x} style={[at(x, 116, eye.w, eye.h), styles.eye, eyeRadius(x < 120), NATIVE ? { transform: [{ scaleY: blink }] } : reduced ? null : styles.blinkWeb]}>
            {/* The coloured iris, its dark pupil and a light spot. */}
            <Animated.View style={{ width: eye.iris * k, height: eye.iris * k, borderRadius: (eye.iris / 2) * k, backgroundColor: iris, alignItems: 'center', justifyContent: 'center', transform: [{ translateY: eyeY }] }}>
              {look.eyeColor !== 'dark' ? <View style={{ width: eye.iris * 0.5 * k, height: eye.iris * 0.5 * k, borderRadius: eye.iris * 0.25 * k, backgroundColor: '#1D1722' }} /> : null}
              <View style={{ position: 'absolute', top: eye.iris * 0.15 * k, left: eye.iris * 0.55 * k, width: 3 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: '#FFFFFF' }} />
            </Animated.View>
          </Animated.View>
        ))}
        {/* A woman's lashes: two short strokes at each eye's outer top corner. They blink with the eyes. */}
        {feminine ? (
          <Animated.View style={[at(120, 116 - eye.h / 2, 80, 10), { pointerEvents: 'none', transform: [{ scaleY: blink }] }]}>
            <Svg width={80 * k} height={10 * k} viewBox={`80 ${111 - eye.h / 2} 80 10`}>
              <G stroke="#2A2233" strokeWidth={2} strokeLinecap="round">
                <Path d={`M${99 - eye.w / 2 + 2} ${116 - eye.h / 2 + 2} l-4 -3`} />
                <Path d={`M${99 - eye.w / 2 + 6} ${116 - eye.h / 2} l-2.5 -4`} />
                <Path d={`M${141 + eye.w / 2 - 2} ${116 - eye.h / 2 + 2} l4 -3`} />
                <Path d={`M${141 + eye.w / 2 - 6} ${116 - eye.h / 2} l2.5 -4`} />
              </G>
            </Svg>
          </Animated.View>
        ) : null}
        {/* The mouth at rest, and open while a line is said */}
        <Animated.View style={[at(120, 150, 44, 24), { opacity: closed }]}>
          <Svg width={44 * k} height={24 * k} viewBox="98 138 44 24">
            <Path d={smile} stroke={woman ? '#C2456A' : '#8A2F3A'} strokeWidth={woman ? 4.4 : 3.6} fill="none" strokeLinecap="round" />
          </Svg>
        </Animated.View>
        <Animated.View style={[at(120, 152, 30, 22), { alignItems: 'center', justifyContent: 'center', opacity: open }]}>
          <Animated.View style={[styles.mouth, { width: 26 * k, height: 20 * k, borderRadius: 11 * k, transform: [{ scaleY: lips }] }]}>
            <View style={[styles.tongue, { width: 14 * k, height: 7 * k, borderRadius: 4 * k }]} />
          </Animated.View>
        </Animated.View>
        {look.glasses ? (
          <View style={at(120, 116, 110, 34)}>
            <Svg width={110 * k} height={34 * k} viewBox="65 99 110 34">
              <Rect x={81} y={102} width={36} height={28} rx={11} fill="#FFFFFF" fillOpacity={0.12} stroke="#22232E" strokeWidth={3.2} />
              <Rect x={123} y={102} width={36} height={28} rx={11} fill="#FFFFFF" fillOpacity={0.12} stroke="#22232E" strokeWidth={3.2} />
              <Path d="M117 113 Q120 110 123 113 M81 112 L68 108 M159 112 L172 108" stroke="#22232E" strokeWidth={3.2} fill="none" strokeLinecap="round" />
            </Svg>
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  // In a browser the breath and the blink are run by the browser itself. They must be made here, with
  // StyleSheet.create: react-native-web gives no keyframes to a plain style object, and the face would stay still.
  // 3 units of the drawing's 280 is 1.07% of its height, at any size.
  breathWeb: { animationKeyframes: [{ '0%': { transform: 'translateY(0%)' }, '100%': { transform: 'translateY(-1.07%)' } }], animationDuration: '1900ms', animationDirection: 'alternate', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' } as object,
  // One quick blink in every cycle of a little over four seconds.
  blinkWeb: { animationKeyframes: [{ '0%': { transform: 'scaleY(1)' }, '93%': { transform: 'scaleY(1)' }, '96%': { transform: 'scaleY(0.1)' }, '100%': { transform: 'scaleY(1)' } }], animationDuration: '4300ms', animationIterationCount: 'infinite', animationTimingFunction: 'linear' } as object,
  eye: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mouth: { backgroundColor: '#7A1F2B', overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  tongue: { backgroundColor: '#E2697A', marginBottom: 1 },
});
