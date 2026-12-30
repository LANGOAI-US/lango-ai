// "My mirror": the learner makes their own cartoon (src/components/CallCharacter.tsx) and picks the AI voice it
// speaks with, then talks with it on a call (scene "mirror" in src/components/CallScreen.tsx). The look can come
// from one photo they choose: it is sent once to the AI, which only picks the cartoon's parts (api/_lib/vision.js),
// and the photo is not kept. Everything can be changed by hand, and without a photo picker (the phone builds) the
// look is chosen by hand only. Loaded only when its route opens (src/app/mirror.tsx).
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Card, Chip, Header, Screen, T, tap } from './ui';
import { useIsFocused } from 'expo-router';
import type { Look, LookHint } from '@/lib/look';
import { DEFAULT_LOOK, VOICES, mirrorOf, type VoiceKey } from '@/lib/scenarios';
import { canPickPhoto, pickPhoto } from '@/lib/photo';
import { FriendlyError, mirrorLook } from '@/lib/api';
import { ensureAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { colors, radius } from '@/lib/theme';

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

const HAIR_LABEL: Record<Look['hair'], string> = { short: 'Short', long: 'Long', curly: 'Curly', bald: 'Bald', bun: 'Bun', scarf: 'Headscarf' };
const COLOR_LABEL: Record<Look['hairColor'], string> = { black: 'Black', brown: 'Brown', blond: 'Blond', red: 'Red', grey: 'Grey', white: 'White' };
const BEARD_LABEL: Record<Look['beard'], string> = { none: 'No beard', short: 'Short beard', full: 'Full beard' };
const AGE_LABEL: Record<Look['age'], string> = { young: 'Young', adult: 'Adult', older: 'Older' };

export function MirrorBuilder({ first, onTalk, onLater }: { first: boolean; onTalk: () => void; onLater: () => void }) {
  const { t } = useT();
  const { profile, patchProfile } = useStore();
  const face = useFace();
  // The cartoon stops moving while another screen (the call) covers this one.
  const focused = useIsFocused();
  const reduced = useReducedMotion() || !focused;
  const mirrorRaw = profile?.mirror;
  const saved = useMemo(() => mirrorOf(mirrorRaw), [mirrorRaw]);
  const [look, setLook] = useState<LookHint>(() => saved?.look || DEFAULT_LOOK);
  const [voice, setVoice] = useState<VoiceKey>(() => saved?.voice || 'maya');
  const [fromPhoto, setFromPhoto] = useState(!!saved?.fromPhoto);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
  const gender = VOICES.find((v) => v.key === voice)?.gender || 'female';
  const drawn = face ? face.fullLook({ ...look, mood: 'friendly' }, profile?.name || '', gender) : null;
  const set = (patch: LookHint) => { tap(); setLook((l) => ({ ...l, ...patch })); };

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

  const save = () => patchProfile({ mirror: { look: { ...look, mood: 'friendly' }, voice, at: Date.now(), ...(fromPhoto ? { fromPhoto: true } : null) } });
  const talk = () => { tap(); save(); onTalk(); };

  return (
    <Screen>
      <Header title={t('My mirror')} onBack={first ? undefined : onLater} />
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', lineHeight: 21 }}>
          {t('A cartoon that looks like you, to talk with about your day and your goals. It is a drawing, and it speaks with an AI voice, not yours.')}
        </T>

        <View style={styles.stage}>
          {face && drawn ? <face.CallCharacter look={drawn} gender={gender} size={210} reduced={reduced} /> : <View style={{ width: 210, height: 245 }}><ActivityIndicator color={colors.brand} style={{ marginTop: 100 }} /></View>}
          <View style={styles.aiTag}><T w="bold" size={11} color={colors.white}>AI</T></View>
        </View>

        {canPickPhoto ? (
          <Card style={{ marginTop: 4 }}>
            <Pressable onPress={fromPicture} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.photoBtn, { opacity: pressed || busy ? 0.75 : 1 }]}>
              {busy ? <ActivityIndicator color={colors.white} /> : <Ionicons name="camera" size={20} color={colors.white} />}
              <T w="semibold" size={15} color={colors.white}>{t(busy ? 'Making your mirror...' : 'Make it from a photo')}</T>
            </Pressable>
            <T size={12} color={colors.inkSoft} style={{ marginTop: 8, lineHeight: 18 }}>
              {t('Your photo is sent once to our AI to pick the cartoon\'s skin tone, hair, beard and glasses. The photo is not saved.')}
            </T>
          </Card>
        ) : null}
        {note ? (
          <View style={[styles.note, { backgroundColor: note.good ? colors.goodSoft : colors.grammarSoft }]} accessibilityLiveRegion="polite">
            <Ionicons name={note.good ? 'checkmark-circle' : 'information-circle'} size={18} color={note.good ? colors.good : colors.grammar} />
            <T size={13} style={{ flex: 1 }}>{note.text}</T>
          </View>
        ) : null}

        {face ? (
        <>
        <T w="bold" size={15} style={styles.label}>{t('Skin tone')}</T>
        <View style={styles.row}>
          {face.SKIN.map((c, i) => {
            const on = (look.skin || 3) === i + 1;
            return (
              <Pressable key={c} onPress={() => set({ skin: (i + 1) as Look['skin'] })} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={t('Skin tone {n} of 5', { n: i + 1 })} hitSlop={4} style={[styles.swatch, { backgroundColor: c }, on && styles.swatchOn]} />
            );
          })}
        </View>

        <T w="bold" size={15} style={styles.label}>{t('Hair')}</T>
        <View style={styles.wrap}>{face.HAIR.map((h) => <Chip key={h} label={t(HAIR_LABEL[h])} active={look.hair === h} onPress={() => set({ hair: h })} />)}</View>

        {look.hair !== 'bald' && look.hair !== 'scarf' ? (
          <>
            <T w="bold" size={15} style={styles.label}>{t('Hair color')}</T>
            <View style={styles.row}>
              {face.HAIR_COLOR.map((c) => {
                const on = look.hairColor === c;
                return <Pressable key={c} onPress={() => set({ hairColor: c })} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={t(COLOR_LABEL[c])} hitSlop={4} style={[styles.swatch, { backgroundColor: face.HAIR_FILL[c][0] }, on && styles.swatchOn]} />;
              })}
            </View>
          </>
        ) : null}

        <T w="bold" size={15} style={styles.label}>{t('Face')}</T>
        <View style={styles.wrap}>
          {face.BEARD.map((b) => <Chip key={b} label={t(BEARD_LABEL[b])} active={(look.beard || 'none') === b} onPress={() => set({ beard: b })} />)}
          <Chip label={t('Glasses')} icon="glasses-outline" active={!!look.glasses} onPress={() => set({ glasses: !look.glasses })} />
        </View>

        <T w="bold" size={15} style={styles.label}>{t('Age')}</T>
        <View style={styles.wrap}>{face.AGE.map((a) => <Chip key={a} label={t(AGE_LABEL[a])} active={(look.age || 'adult') === a} onPress={() => set({ age: a })} />)}</View>

        <T w="bold" size={15} style={styles.label}>{t('Voice')}</T>
        <T size={12} color={colors.inkSoft} style={{ marginTop: -4, marginBottom: 8 }}>{t('An AI voice. Your mirror never uses your own voice.')}</T>
        </>
        ) : null}
        <View style={styles.wrap}>{VOICES.map((v) => <Chip key={v.key} label={`${v.name} · ${t(v.about)}`} active={voice === v.key} onPress={() => { tap(); setVoice(v.key); }} />)}</View>

        <Button label={t('Talk with my mirror')} icon="call" onPress={talk} style={{ marginTop: 24 }} />
        <Button label={t(first ? 'Later' : 'Save')} variant="secondary" onPress={() => { if (!first) save(); onLater(); }} style={{ marginTop: 10 }} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 48 },
  stage: { alignItems: 'center', marginTop: 12, marginBottom: 8 },
  aiTag: { position: 'absolute', top: 6, right: '22%', backgroundColor: 'rgba(14,15,26,0.7)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  photoBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: radius.md, backgroundColor: colors.brand },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: radius.md, padding: 10, marginTop: 10 },
  label: { marginTop: 18, marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 3, borderColor: 'transparent' },
  swatchOn: { borderColor: colors.brand },
});
