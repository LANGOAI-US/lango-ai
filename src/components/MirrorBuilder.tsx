// "My mirror": the learner makes their own cartoon (src/components/CallCharacter.tsx) and picks the AI voice it
// speaks with, then talks with it on a call (scene "mirror" in src/components/CallScreen.tsx). The look can come
// from one photo they choose: it is sent once to the AI, which only picks the cartoon's parts (api/_lib/vision.js),
// and the photo is not kept. Everything can be changed by hand; without a photo picker (the phone builds) the look
// is chosen by hand only.
// The cartoon stays in view at the top while the parts are changed below it, one group at a time, and each choice
// shows the learner's own cartoon with that part, so every change is seen at once. Loaded only when its route opens.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Header, Screen, T, tap } from './ui';
import type { Look, LookHint } from '@/lib/look';
import { DEFAULT_LOOK, VOICES, mirrorOf, type VoiceKey } from '@/lib/scenarios';
import { canPickPhoto, pickPhoto } from '@/lib/photo';
import { FriendlyError, mirrorLook } from '@/lib/api';
import { ensureAiConsent } from '@/lib/consent';
import { speak, stopSpeaking, useSpeaker, useVoiceReady } from '@/lib/voice';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useStore } from '@/lib/store';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { colors, radius, shadow } from '@/lib/theme';
import type { Target } from '@/lib/target';

// The drawing and its lists of parts (CallCharacter and src/lib/look.ts) load with this screen, as their own file,
// so they are never part of the app's first download.
type Face = typeof import('./CallCharacter');
function useFace(): Face | null {
  const [face, setFace] = useState<Face | null>(null);
  useEffect(() => {
    let on = true;
    import('./CallCharacter').then((m) => { if (on) setFace(m); }, () => {});
    return () => { on = false; };
  }, []);
  return face;
}

type Tab = 'you' | 'skin' | 'hair' | 'color' | 'eyes' | 'face' | 'age' | 'clothes' | 'voice';
const TABS: { key: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'you', label: 'You', icon: 'person-outline' },
  { key: 'skin', label: 'Skin', icon: 'color-palette-outline' },
  { key: 'hair', label: 'Hair', icon: 'cut-outline' },
  { key: 'color', label: 'Color', icon: 'brush-outline' },
  { key: 'eyes', label: 'Eyes', icon: 'eye-outline' },
  { key: 'face', label: 'Face', icon: 'happy-outline' },
  { key: 'age', label: 'Age', icon: 'hourglass-outline' },
  { key: 'clothes', label: 'Clothes', icon: 'shirt-outline' },
  { key: 'voice', label: 'Voice', icon: 'mic-outline' },
];
const HAIR_LABEL: Record<Look['hair'], string> = { short: 'Short', long: 'Long', curly: 'Curly', bald: 'Bald', bun: 'Bun', scarf: 'Headscarf' };
const COLOR_LABEL: Record<Look['hairColor'], string> = { black: 'Black', brown: 'Brown', blond: 'Blond', red: 'Red', grey: 'Grey', white: 'White' };
const BEARD_LABEL: Record<Look['beard'], string> = { none: 'No beard', short: 'Short beard', full: 'Full beard' };
const EYES_LABEL: Record<Look['eyes'], string> = { round: 'Round', almond: 'Almond', wide: 'Big', narrow: 'Narrow' };
const EYE_COLOR_LABEL: Record<Look['eyeColor'], string> = { dark: 'Dark', brown: 'Brown', hazel: 'Hazel', green: 'Green', blue: 'Blue', grey: 'Grey' };
const AGE_LABEL: Record<Look['age'], string> = { young: 'Young', adult: 'Adult', older: 'Older' };
const OUTFIT_LABEL: Record<Look['outfit'], string> = { casual: 'Sweater', tshirt: 'T-shirt', hoodie: 'Hoodie', shirt: 'Shirt', jacket: 'Jacket', suit: 'Suit', dress: 'Dress', abaya: 'Abaya' };
const OUTFIT_COLOR_LABEL: Record<NonNullable<Look['outfitColor']>, string> = { red: 'Bright red', pink: 'Pink', orange: 'Orange', yellow: 'Yellow', green: 'Green', teal: 'Teal', blue: 'Blue', purple: 'Purple', black: 'Black', white: 'White' };
type Sex = 'female' | 'male';
/** What a voice says when the learner taps to hear it: in the language they practise, the words their mirror would say. */
const VOICE_SAMPLE: Record<Target, string> = {
  en: "Hi, I'm your mirror. Tell me about your day!",
  ar: 'مرحباً، أنا مرآتك. احكِ لي عن يومك!',
  fr: 'Salut, je suis ton miroir. Raconte-moi ta journée !',
  es: 'Hola, soy tu espejo. ¡Cuéntame cómo fue tu día!',
  de: 'Hallo, ich bin dein Spiegel. Erzähl mir von deinem Tag!',
};

export function MirrorBuilder({ first, onTalk, onLater }: { first: boolean; onTalk: () => void; onLater: () => void }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { profile, patchProfile } = useStore();
  const { target } = usePracticeLanguage();
  const voiceReady = useVoiceReady(target);
  const { playingKey, loadingKey } = useSpeaker();
  const face = useFace();
  // The cartoon stops moving while another screen (the call) covers this one.
  const focused = useIsFocused();
  const reduced = useReducedMotion() || !focused;
  const mirrorRaw = profile?.mirror;
  const saved = useMemo(() => mirrorOf(mirrorRaw), [mirrorRaw]);
  // A first mirror starts as a woman (the first voice is a woman's), so with long hair.
  const [look, setLook] = useState<LookHint>(() => ({ ...DEFAULT_LOOK, ...(saved ? null : { hair: 'long' as const }), ...(saved?.look || null) }));
  const [voice, setVoice] = useState<VoiceKey>(() => saved?.voice || 'maya');
  const [fromPhoto, setFromPhoto] = useState(!!saved?.fromPhoto);
  const [tab, setTab] = useState<Tab>('you');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
  // Chosen on the "You" tab; an older mirror without it follows its voice.
  const [gender, setGender] = useState<Sex>(() => saved?.gender || VOICES.find((v) => v.key === (saved?.voice || 'maya'))?.gender || 'female');
  const name = profile?.name || '';
  const drawn = face ? face.fullLook({ ...look, mood: 'friendly' }, name, gender) : null;
  // A short pop on the cartoon every time a part changes, so the change is noticed.
  const [pop] = useState(() => new Animated.Value(1));
  const lastLook = useRef(look);
  const reducedNow = useRef(reduced);
  useEffect(() => { reducedNow.current = reduced; }, [reduced]);
  useEffect(() => {
    // Only a real change of a part pops, not coming back from the call.
    if (lastLook.current === look) return;
    lastLook.current = look;
    if (reducedNow.current) return;
    pop.setValue(0.94);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
  }, [look, pop]);
  useEffect(() => () => stopSpeaking(), []);

  // The stage keeps about a third of a tall screen and shrinks on short ones (an iPhone SE in Safari with its
  // toolbars is about 460 px), so at least one row of choices always stays in view.
  const stageH = Math.round(Math.max(height < 520 ? 124 : 140, Math.min(330, height * 0.36, (height - 340) * 0.62)));
  const tall = height >= 720;
  const size = Math.round((stageH - 24) * (240 / 280));
  const set = (patch: LookHint) => { tap(); setLook((l) => ({ ...l, ...patch })); };
  const room = face && drawn ? face.ROOM[drawn.outfit] : (['#FCE7A8', '#F4B95F'] as [string, string]);

  const fromPicture = async () => {
    tap();
    if (busy) return;
    setNote(null);
    // The photo goes to the AI, so the same consent as for a recording comes first.
    if (!(await ensureAiConsent(profile, patchProfile))) return;
    const image = await pickPhoto(384);
    if (!image) return;
    setBusy(true);
    try {
      const r = await mirrorLook(image);
      if (!r.face || !r.look) {
        setNote({ text: t('We could not see one clear face in that photo. Try another one, or choose the look below.'), good: false });
      } else {
        setLook((l) => ({ ...l, ...r.look }));
        setFromPhoto(true);
        setNote({ text: t('Here is your mirror. Change anything that does not look like you.'), good: true });
      }
    } catch (e) {
      setNote({ text: e instanceof FriendlyError ? t(e.message) : t('Your mirror could not be made from the photo right now. You can choose its look yourself.'), good: false });
    } finally {
      setBusy(false);
    }
  };

  const save = () => patchProfile({ mirror: { look: { ...look, mood: 'friendly' }, voice, gender, at: Date.now(), ...(fromPhoto ? { fromPhoto: true } : null) } });
  /** Woman or man: the drawing changes, and so do a voice, a hair style and clothes that belonged to the other. */
  const chooseGender = (g: Sex) => {
    tap();
    if (g === gender) return;
    setGender(g);
    if (VOICES.find((v) => v.key === voice)?.gender !== g) setVoice(VOICES.find((v) => v.gender === g)!.key);
    setLook((l) => ({
      ...l,
      ...(!fromPhoto && g === 'female' && (l.hair || 'short') === 'short' ? { hair: 'long' as const } : null),
      ...(!fromPhoto && g === 'male' && (l.hair === 'long' || l.hair === 'bun') ? { hair: 'short' as const } : null),
      ...(g === 'female' && l.beard && l.beard !== 'none' ? { beard: 'none' as const } : null),
      ...(g === 'male' && (l.outfit === 'dress' || l.outfit === 'abaya') ? { outfit: 'casual' as const } : null),
    }));
  };
  const talk = () => { stopSpeaking(); save(); onTalk(); };

  /** One choice shown as the learner's own cartoon with that part. */
  // Plain functions, not components, so a change redraws the choices without remounting them.
  // `close` shows the face up close (for the eyes), the rest shows head and shoulders.
  const thumb = (key: string, { patch, label, on, onPress, toggle, radio, close, sex = gender }: { patch: LookHint; label: string; on: boolean; onPress: () => void; toggle?: boolean; radio?: boolean; close?: boolean; sex?: Sex }) => (
    <Pressable key={key} onPress={onPress} accessibilityRole={toggle ? 'switch' : radio ? 'radio' : 'button'} accessibilityState={toggle || radio ? { checked: on } : { selected: on }} accessibilityLabel={label} style={({ pressed }) => [styles.thumb, close && styles.thumbClose, on && styles.thumbOn, { opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.thumbArt, close && styles.thumbArtClose, { backgroundColor: room[0] }]}>
        {face ? (
          close ? (
            // The eyes sit at 116 of the drawing's 240 x 280; at size 170 they land in the middle of the 66 px circle.
            <View style={{ position: 'absolute', left: 33 - 85, top: 33 - 116 * (170 / 240) }}>
              <face.CallCharacter look={face.fullLook({ ...look, ...patch, mood: 'friendly' }, name, sex)} gender={sex} size={170} reduced />
            </View>
          ) : (
            <face.CallCharacter look={face.fullLook({ ...look, ...patch, mood: 'friendly' }, name, sex)} gender={sex} size={58} reduced />
          )
        ) : null}
      </View>
      <T w={on ? 'semibold' : 'medium'} size={12} numberOfLines={1} color={on ? colors.brand : colors.ink} style={{ marginTop: 4 }}>{label}</T>
    </Pressable>
  );
  const swatch = (key: string, { color, label, on, onPress }: { color: string; label: string; on: boolean; onPress: () => void }) => (
    <Pressable key={key} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} style={[styles.swatch, on && styles.swatchOn]}>
      {color === 'transparent' ? (
        <View style={[styles.swatchIn, styles.swatchAuto]}><Ionicons name="sparkles-outline" size={18} color={colors.inkSoft} /></View>
      ) : (
        <View style={[styles.swatchIn, { backgroundColor: color }, color === '#F4F4F8' && { borderWidth: 1, borderColor: colors.line }]} />
      )}
    </Pressable>
  );

  const privacyLine = <T size={11} color={colors.inkSoft} style={styles.privacy}>{t('Your photo is sent once to our AI to pick the cartoon\'s skin tone, hair, beard and glasses. The photo is not saved.')}</T>;

  const options = () => {
    if (!face) return <ActivityIndicator color={colors.brand} style={{ marginTop: 30 }} />;
    switch (tab) {
      case 'skin':
        return <View style={styles.row}>{face.SKIN.map((c, i) => swatch(c, { color: c, label: t('Skin tone {n} of 5', { n: i + 1 }), on: (look.skin || 3) === i + 1, onPress: () => set({ skin: (i + 1) as Look['skin'] }) }))}</View>;
      case 'hair':
        return <View style={styles.grid}>{face.HAIR.map((h) => thumb(h, { patch: { hair: h }, label: t(HAIR_LABEL[h]), on: look.hair === h, onPress: () => set({ hair: h }) }))}</View>;
      case 'color':
        return look.hair === 'bald' || look.hair === 'scarf' ? (
          <T size={13} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 16 }}>{t('Hair color does not show with this hair. Pick another hair style to change it.')}</T>
        ) : (
          <View style={styles.row}>{face.HAIR_COLOR.map((c) => swatch(c, { color: face.HAIR_FILL[c][0], label: t(COLOR_LABEL[c]), on: look.hairColor === c, onPress: () => set({ hairColor: c }) }))}</View>
        );
      case 'eyes':
        return (
          <View style={{ gap: 12 }}>
            <View style={[styles.grid, { gap: 8 }]}>{face.EYES.map((e) => thumb(e, { patch: { eyes: e }, label: t(EYES_LABEL[e]), on: (look.eyes || 'round') === e, close: true, onPress: () => set({ eyes: e }) }))}</View>
            <T w="semibold" size={13} color={colors.inkSoft} style={{ textAlign: 'center' }} accessibilityRole="header">{t('Eye color')}</T>
            <View style={styles.row}>{face.EYE_COLOR.map((c) => swatch(c, { color: face.IRIS[c], label: t(EYE_COLOR_LABEL[c]), on: (look.eyeColor || 'dark') === c, onPress: () => set({ eyeColor: c }) }))}</View>
          </View>
        );
      case 'face':
        return (
          <View style={styles.grid}>
            {face.BEARD.map((b) => thumb(b, { patch: { beard: b }, label: t(BEARD_LABEL[b]), on: (look.beard || 'none') === b, onPress: () => set({ beard: b }) }))}
            {thumb('glasses', { patch: { glasses: true }, label: t('Glasses'), on: !!look.glasses, toggle: true, onPress: () => set({ glasses: !look.glasses }) })}
          </View>
        );
      case 'age':
        return <View style={styles.grid}>{face.AGE.map((a) => thumb(a, { patch: { age: a }, label: t(AGE_LABEL[a]), on: (look.age || 'adult') === a, onPress: () => set({ age: a }) }))}</View>;
      case 'you':
        return (
          <View style={styles.grid}>
            {(['female', 'male'] as const).map((g) => {
              // Each choice shows the cartoon as it would be after the tap (hair and beard follow as in chooseGender).
              const hair = !fromPhoto && g === 'female' && (look.hair || 'short') === 'short' ? 'long' : !fromPhoto && g === 'male' && (look.hair === 'long' || look.hair === 'bun') ? 'short' : look.hair;
              return thumb(g, { patch: { hair, ...(g === 'female' ? { beard: 'none' as const } : null) }, sex: g, label: t(g === 'female' ? 'Woman' : 'Man'), radio: true, on: gender === g, onPress: () => chooseGender(g) });
            })}
          </View>
        );
      case 'clothes':
        // The colour first, so it stays in view; then the kinds of clothes, each shown in that colour.
        return (
          <View style={{ gap: 14 }}>
            <View style={styles.row}>
              {swatch('auto', { color: 'transparent', label: t('Its own colour'), on: !look.outfitColor, onPress: () => set({ outfitColor: undefined }) })}
              {face.OUTFIT_COLOR.map((c) => swatch(c, { color: face.CLOTH_COLOR[c][0], label: t(OUTFIT_COLOR_LABEL[c]), on: look.outfitColor === c, onPress: () => set({ outfitColor: c }) }))}
            </View>
            <View style={[styles.grid, { gap: 8 }]}>
              {face.OUTFIT.filter((o) => gender === 'female' || (o !== 'dress' && o !== 'abaya')).map((o) => thumb(o, { patch: { outfit: o }, label: t(OUTFIT_LABEL[o]), on: (look.outfit || 'casual') === o, onPress: () => set({ outfit: o }) }))}
            </View>
          </View>
        );
      case 'voice':
        return (
          <View style={{ gap: 8 }}>
            <T size={12} color={colors.inkSoft}>{t('An AI voice. Your mirror never uses your own voice.')}</T>
            {[...VOICES].sort((a, b) => (a.gender === gender ? 0 : 1) - (b.gender === gender ? 0 : 1)).map((v) => {
              const on = voice === v.key;
              return (
                <View key={v.key} style={[styles.voice, on && styles.voiceOn]}>
                  <Pressable onPress={() => { tap(); setVoice(v.key); }} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${v.name}, ${t(v.about)}`} style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? colors.brand : colors.inkFaint} />
                    <View style={{ flex: 1 }}>
                      <T w="semibold" size={14}>{v.name}</T>
                      <T size={12} color={colors.inkSoft}>{t(v.about)}</T>
                    </View>
                  </Pressable>
                  {/* Hearing a voice is one tap, and says a fixed line: nothing of the learner's is sent. Hidden when
                      no voice is available here; a spinner while it loads (a second tap then does nothing), stop while it plays. */}
                  {voiceReady ? (() => {
                    const key = `mirror-voice-${v.key}`;
                    const loading = loadingKey === key;
                    const playing = playingKey === key;
                    return (
                      <Pressable onPress={() => { tap(); if (loading) return; if (playing) stopSpeaking(); else speak(key, VOICE_SAMPLE[target], target, v.key); }} accessibilityRole="button" accessibilityLabel={t(playing ? 'Stop' : 'Hear {name}', { name: v.name })} style={styles.hear}>
                        {loading ? <ActivityIndicator size="small" color={colors.brand} /> : <Ionicons name={playing ? 'stop' : 'volume-high'} size={18} color={colors.brand} />}
                      </Pressable>
                    );
                  })() : null}
                </View>
              );
            })}
          </View>
        );
    }
  };

  return (
    <Screen>
      <Header
        title={t('My mirror')}
        onBack={first ? undefined : onLater}
        right={
          <Pressable onPress={() => { tap(); if (!first) save(); stopSpeaking(); onLater(); }} accessibilityRole="button" style={styles.headBtn}>
            <T w="semibold" size={14} color={colors.brand}>{t(first ? 'Later' : 'Save')}</T>
          </Pressable>
        }
      />

      {/* The cartoon stays here, in view, whatever is being changed below. */}
      <View style={styles.stageWrap}>
        <LinearGradient colors={room} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.stage, { height: stageH }]}>
          <View style={[styles.glow, { width: stageH * 0.86, height: stageH * 0.86, borderRadius: stageH * 0.43 }]} />
          <Animated.View style={{ transform: [{ scale: pop }] }}>
            {face && drawn ? <face.CallCharacter look={drawn} gender={gender} size={size} reduced={reduced} /> : <ActivityIndicator color={colors.white} />}
          </Animated.View>
          <View style={styles.aiTag}><T w="bold" size={11} color={colors.white}>AI</T></View>
          {fromPhoto ? <View style={styles.photoTag}><Ionicons name="image" size={12} color={colors.white} /><T w="semibold" size={11} color={colors.white}>{t('From your photo')}</T></View> : null}
          {canPickPhoto ? (
            <Pressable onPress={fromPicture} disabled={busy} accessibilityRole="button" accessibilityLabel={t('Make it from a photo')} style={({ pressed }) => [styles.camera, stageH < 200 && { width: 44, paddingHorizontal: 0, justifyContent: 'center' }, { opacity: pressed || busy ? 0.8 : 1 }]}>
              {busy ? <ActivityIndicator color={colors.white} size="small" /> : <Ionicons name="camera" size={18} color={colors.white} />}
              {/* On a short stage the button is a round camera only, so it never covers the face. */}
              {stageH >= 200 ? <T w="semibold" size={13} color={colors.white}>{t(busy ? 'Making your mirror...' : fromPhoto ? 'New photo' : 'From a photo')}</T> : null}
            </Pressable>
          ) : null}
        </LinearGradient>
        {note ? (
          <View style={[styles.note, { backgroundColor: note.good ? colors.goodSoft : colors.grammarSoft }]} accessibilityLiveRegion="polite">
            <Ionicons name={note.good ? 'checkmark-circle' : 'information-circle'} size={18} color={note.good ? colors.good : colors.grammar} />
            <T size={12} style={{ flex: 1 }}>{note.text}</T>
          </View>
        ) : canPickPhoto && !fromPhoto && tall ? privacyLine : null}
      </View>

      {/* One group of parts at a time, so nothing has to be scrolled past to see the result. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsIn} accessibilityRole="tablist">
        {TABS.map((x) => {
          const on = tab === x.key;
          return (
            <Pressable key={x.key} onPress={() => { tap(); setTab(x.key); }} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.tab, on && styles.tabOn]}>
              <Ionicons name={x.icon} size={16} color={on ? colors.white : colors.inkSoft} />
              <T w="semibold" size={13} color={on ? colors.white : colors.inkSoft}>{t(x.label)}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.options} showsVerticalScrollIndicator={false}>
        {options()}
        {canPickPhoto && !fromPhoto && !tall && !note ? <View style={{ marginTop: 14 }}>{privacyLine}</View> : null}
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <Button label={t('Talk with my mirror')} icon="call" onPress={talk} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stageWrap: { paddingHorizontal: 16, paddingTop: 10 },
  stage: { borderRadius: radius.xl, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden', ...shadow },
  glow: { position: 'absolute', top: '8%', backgroundColor: 'rgba(255,255,255,0.45)' },
  aiTag: { position: 'absolute', top: 12, left: 12, backgroundColor: 'rgba(14,15,26,0.65)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  photoTag: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(14,15,26,0.55)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  camera: { position: 'absolute', bottom: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.brand, ...shadow },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: radius.md, padding: 9, marginTop: 8 },
  privacy: { marginTop: 6, textAlign: 'center', lineHeight: 15 },
  tabs: { flexGrow: 0, marginTop: 10 },
  tabsIn: { gap: 8, paddingHorizontal: 16 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  tabOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  options: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  thumb: { width: 88, alignItems: 'center', padding: 6, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 2, borderColor: 'transparent', ...shadow },
  // The eye close-ups: four fit in one row on a 360 px phone, so the colours below stay in view.
  thumbClose: { width: 76, padding: 3 },
  thumbArtClose: { width: 66, height: 66, borderRadius: 33 },
  thumbOn: { borderColor: colors.brand },
  thumbArt: { width: 74, height: 74, borderRadius: 37, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  swatch: { width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatchAuto: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.inkSoft, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderColor: colors.brand },
  swatchIn: { width: 38, height: 38, borderRadius: 19 },
  voice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 2, borderColor: 'transparent' },
  voiceOn: { borderColor: colors.brand },
  hear: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandSoft },
  headBtn: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  bottom: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg },
});
