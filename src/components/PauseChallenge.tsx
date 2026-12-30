// The pause challenge for filler words (logic in src/lib/pause.ts): the learner's mirror asks one simple
// question, the learner talks for up to 30 seconds and pauses instead of saying "um". The take is turned into
// text (the same speech-to-text as Practice, after the AI consent), the filler words are counted on the device,
// and a take long enough to count is saved as a practice answer on each filler word being learned. Nothing is
// sent before the mic is tapped, and the recording is not kept. Loaded only when its route opens.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Card, Chip, Header, Screen, T, fmtTime, tap } from './ui';
import { Analyzing, type Step } from './Analyzing';
import { FriendlyError, transcribe } from '@/lib/api';
import { countFillers, countWords } from '@/lib/analysis';
import { normWords } from '@/lib/skills';
import { ensureAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { useTake, type Take } from '@/lib/useTake';
import { usePracticeLanguage } from '@/lib/usePractice';
import { speak, stopSpeaking, useSpeaker, useVoiceReady } from '@/lib/voice';
import { DEFAULT_LOOK, VOICES, mirrorOf } from '@/lib/scenarios';
import { PAUSE_MAX_SEC, PAUSE_MIN_SEC, PAUSE_OK, askedBefore, fillerSkills, lastPause, nextQuestion, pauseAttempts, pauseResult, type PauseResult } from '@/lib/pause';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { grow } from '@/lib/recorderMeter';
import { colors, radius, shadow } from '@/lib/theme';
import { ltr } from '@/lib/i18n';
import { targetName } from '@/lib/target';
import { useT } from '@/lib/useT';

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

/** Filler words in every 100 words, for a fair comparison between takes of different lengths. */
const per100 = (n: number, words: number) => (words ? Math.round((n / words) * 1000) / 10 : 0);

export function PauseChallenge({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const router = useRouter();
  const { profile, patchProfile, learning, recordSkills } = useStore();
  const { target } = usePracticeLanguage();
  const face = useFace();
  const reduced = useReducedMotion();
  const voiceReady = useVoiceReady(target);
  const { playingKey, loadingKey } = useSpeaker();
  const mirror = useMemo(() => mirrorOf(profile?.mirror), [profile?.mirror]);
  const gender = mirror?.gender || VOICES.find((v) => v.key === (mirror?.voice || 'maya'))?.gender || 'female';
  const voice = mirror?.voice || 'maya';
  // The filler words being learned in this language; the challenge saves practice on them.
  const skills = useMemo(() => fillerSkills(learning, target), [learning, target]);
  const [asked, setAsked] = useState(() => askedBefore(skills));
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 8));
  const question = nextQuestion(target, asked, seed);
  // The challenge before this one, to compare with: the last saved one, then each one done on this screen.
  const [before, setBefore] = useState(() => lastPause(skills));
  const [compareTo, setCompareTo] = useState(before);
  const take = useTake(PAUSE_MAX_SEC, () => ensureAiConsent(profile, patchProfile));
  const [step, setStep] = useState<Step | null>(null);
  const [result, setResult] = useState<PauseResult | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [problem, setProblem] = useState<{ message: string; take?: Take } | null>(null);
  const live = useRef(true);
  // The take is not kept: its file is let go once it is written down, or when the screen closes.
  const kept = useRef<string | null>(null);
  const release = (uri: string | null) => {
    if (Platform.OS === 'web' && uri?.startsWith('blob:')) { try { URL.revokeObjectURL(uri); } catch {} }
    if (kept.current === uri) kept.current = null;
  };
  useEffect(() => () => { live.current = false; stopSpeaking(); release(kept.current); }, []);

  const process = async (tk: Take) => {
    setProblem(null);
    kept.current = tk.uri;
    // Too short to count: nothing is sent.
    if (tk.duration < PAUSE_MIN_SEC) { release(tk.uri); return setProblem({ message: t('Talk for at least {n} seconds so there is something to count.', { n: PAUSE_MIN_SEC }) }); }
    setStep('transcribe');
    try {
      const res = await transcribe(tk.uri, target);
      if (!live.current) return;
      // Answered in another language: its filler words are not this language's, so nothing is counted or saved.
      if (res.detected && res.detected !== target) {
        release(tk.uri);
        setStep(null);
        return setProblem({ message: t('That sounded like another language. Answer in {lang} so your filler words can be counted.', { lang: targetName(target) }) });
      }
      const text = res.text || '';
      // Counted on this device, with the same rules as every recording; named as the learning profile names them.
      const c = countFillers(text, target);
      const r = pauseResult({ fillers: c.fillers.map((f) => ({ word: normWords(f.word).join(' '), count: f.count })).filter((f) => f.word), total: c.total }, countWords(text), res.duration ?? tk.duration);
      const at = Date.now();
      const out = pauseAttempts(skills, r, question, text, at);
      if (out.length) recordSkills(out);
      release(tk.uri);
      setSaved(out.map((x) => skills.find((s) => s.id === x.skillId)?.before || '').filter(Boolean));
      // This one is compared with the one before it; the next one will be compared with this.
      setCompareTo(before);
      if (r.counts) { setBefore({ at, total: r.total, words: r.words }); setAsked((a) => [question, ...a].slice(0, 5)); }
      setResult(r);
      setStep(null);
      tap('success');
      // Read out for screen readers on every phone (the live region is Android only).
      AccessibilityInfo.announceForAccessibility(r.total === 0 ? t('No filler words. Well done!') : r.total === 1 ? t('1 filler word') : t('{n} filler words', { n: r.total }));
    } catch (e) {
      if (!live.current) return;
      setStep(null);
      setProblem({ message: e instanceof FriendlyError ? t(e.message) : t('Something went wrong. Please try again.'), take: tk });
    }
  };

  const start = async () => {
    stopSpeaking();
    setProblem(null);
    setResult(null);
    const ended = take.next();
    if (!(await take.start())) return;
    tap('medium');
    // However it ends (stop, the 30 seconds, leaving the app), what was said is counted.
    const tk = await ended;
    if (tk) process(tk);
  };
  const another = () => { tap(); stopSpeaking(); setResult(null); setProblem(null); setSeed((x) => x + 1); };
  const hearKey = `pause-q-${target}-${seed}`;

  const room = face ? face.ROOM[(mirror?.look.outfit as keyof Face['ROOM']) || 'casual'] || face.ROOM.casual : (['#FCE7A8', '#F4B95F'] as [string, string]);
  const drawn = face ? face.fullLook({ ...DEFAULT_LOOK, ...(mirror?.look || null), mood: 'friendly' }, profile?.name || '', gender) : null;
  const left = Math.max(0, PAUSE_MAX_SEC - take.seconds);
  const error = problem?.message || take.error;
  const nowRate = result ? per100(result.total, result.words) : 0;
  const thenRate = compareTo ? per100(compareTo.total, compareTo.words) : null;

  return (
    <Screen>
      <Header title={t('Pause challenge')} onBack={() => { if (take.recording) take.stop(true); onDone(); }} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false} scrollEnabled={!take.recording}>
        {/* The mirror asks the question. */}
        <View style={styles.askRow}>
          <LinearGradient colors={room} style={styles.face}>
            {face && drawn ? <face.CallCharacter look={drawn} gender={gender} size={96} reduced={reduced || take.recording || !!step} /> : null}
            <View style={styles.ai}><T w="bold" size={9} color={colors.white}>AI</T></View>
          </LinearGradient>
          <View style={styles.bubble}>
            <T w="semibold" size={12} color={colors.inkSoft}>{t('Your mirror asks')}</T>
            <T w="bold" size={17} style={{ marginTop: 4, lineHeight: 24 }} content>{question}</T>
          </View>
        </View>
        {/* Under the question at full width, so the buttons fit on the narrowest phones in every language. */}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              {voiceReady ? (
                <Chip
                  label={t(playingKey === hearKey ? 'Stop' : 'Listen')}
                  icon={loadingKey === hearKey ? 'hourglass' : playingKey === hearKey ? 'stop' : 'volume-high'}
                  onPress={() => { if (take.recording || loadingKey === hearKey) return; if (playingKey === hearKey) stopSpeaking(); else speak(hearKey, question, target, voice); }}
                />
              ) : null}
              {!take.recording && !step ? <Chip label={t('Another question')} icon="shuffle" onPress={another} /> : null}
              {!mirror && !take.recording && !step ? <Chip label={t('Make my mirror')} icon="happy" onPress={() => { tap(); router.push('/mirror'); }} /> : null}
        </View>

        {!result ? (
          <Card style={{ marginTop: 16 }}>
            <T w="bold" size={16}>{t('Pause instead of "um"')}</T>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 4, lineHeight: 21 }}>
              {t('Answer for up to {n} seconds. Where you would say a filler word, stop for a moment and breathe. A short pause sounds calm and sure.', { n: PAUSE_MAX_SEC })}
            </T>
            {skills.length ? (
              <View style={styles.words}>
                <T size={12} color={colors.inkSoft}>{t('Your filler words:')}</T>
                {skills.slice(0, 4).map((s) => <View key={s.id} style={styles.word}><T w="semibold" size={13} content>{s.before}</T></View>)}
              </View>
            ) : null}
          </Card>
        ) : null}

        {result ? (
          <Card style={{ marginTop: 16, alignItems: 'center' }}>
            {/* Read out when it appears. */}
            <View accessibilityLiveRegion="polite" style={[styles.score, { backgroundColor: result.total <= PAUSE_OK ? colors.goodSoft : colors.fillerSoft }]}>
              <T w="extrabold" size={40} color={result.total <= PAUSE_OK ? colors.good : colors.ink}>{result.total}</T>
            </View>
            <T w="bold" size={18} style={{ marginTop: 10, textAlign: 'center' }}>
              {result.total === 0 ? t('No filler words. Well done!') : result.total === 1 ? t('1 filler word') : t('{n} filler words', { n: result.total })}
            </T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t('{w} words in {s} seconds', { w: result.words, s: result.sec })}</T>
            {result.fillers.length ? (
              <View style={[styles.words, { justifyContent: 'center' }]}>
                {result.fillers.map((f) => <View key={f.word} style={styles.word}><T w="semibold" size={13} content>{f.word} ×{f.count}</T></View>)}
              </View>
            ) : null}
            {thenRate != null && result.counts ? (
              <T size={14} style={{ marginTop: 12, textAlign: 'center' }}>
                {nowRate < thenRate ? t('Fewer than last time: {now} in every 100 words, before {then}.', { now: nowRate, then: thenRate })
                  : nowRate > thenRate ? t('More than last time: {now} in every 100 words, before {then}.', { now: nowRate, then: thenRate })
                  : t('The same as last time: {now} in every 100 words.', { now: nowRate })}
              </T>
            ) : null}
            <T size={12} color={colors.inkSoft} style={{ marginTop: 10, textAlign: 'center' }}>
              {!result.counts ? t('Too short to count as practice. Talk for at least {n} seconds.', { n: PAUSE_MIN_SEC })
                : saved.length ? t('Saved as practice for: {words}', { words: saved.join(', ') })
                : t('Saved nothing: you have no filler words to learn yet in this language.')}
            </T>
            <Button label={t('Another question')} icon="shuffle" onPress={another} style={{ marginTop: 16, alignSelf: 'stretch' }} />
            <Button label={t('Done')} variant="secondary" onPress={onDone} style={{ marginTop: 8, alignSelf: 'stretch' }} />
          </Card>
        ) : (
          <View style={styles.micArea}>
            <Animated.View style={[styles.halo, { transform: [{ scale: take.recording ? grow(take.level, 0.32) : 1 }], opacity: take.recording ? 1 : 0 }]} />
            <Pressable onPress={() => (take.recording ? take.stop() : start())} disabled={take.starting || take.stopping || !!step} accessibilityRole="button" accessibilityState={{ disabled: take.starting || take.stopping || !!step, busy: take.starting || take.stopping || !!step }} accessibilityLabel={t(take.recording ? 'Stop recording' : 'Start recording')} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}>
              <LinearGradient colors={take.recording || take.stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
                {take.starting || take.stopping ? <ActivityIndicator size="large" color={colors.white} /> : <Ionicons name={take.recording ? 'stop' : 'mic'} size={take.recording ? 40 : 48} color={colors.white} />}
              </LinearGradient>
            </Pressable>
            <T w="bold" size={28} style={{ marginTop: 16, fontVariant: ['tabular-nums'] }}>{ltr(fmtTime(take.recording ? left : PAUSE_MAX_SEC))}</T>
            <T size={14} color={colors.inkSoft} style={{ textAlign: 'center' }}>
              {take.stopping ? t('Saving…') : take.starting ? t('Starting…') : t(take.recording ? 'Listening... tap to finish' : 'Tap the mic and answer')}
            </T>
            {take.recording ? (
              <Pressable onPress={() => take.stop(true)} style={{ marginTop: 12, minHeight: 44, minWidth: 44, paddingHorizontal: 12, justifyContent: 'center' }} accessibilityRole="button">
                <T w="semibold" size={14} color={colors.inkFaint}>{t('Cancel')}</T>
              </Pressable>
            ) : null}
          </View>
        )}

        {error ? (
          <Card style={{ borderWidth: 1.5, borderColor: colors.grammarSoft, marginTop: 12 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Ionicons name="information-circle" size={22} color={colors.grammar} />
              <T size={14} style={{ flex: 1 }}>{error}</T>
            </View>
            {problem?.take || (take.denied && Platform.OS !== 'web') ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                {problem?.take ? <Chip label={t('Try again')} icon="refresh" onPress={() => { const tk = problem.take!; process(tk); }} /> : null}
                {take.denied && Platform.OS !== 'web' ? <Chip label={t('Open settings')} icon="settings" onPress={() => Linking.openSettings()} /> : null}
              </View>
            ) : null}
          </Card>
        ) : null}

        <View style={styles.privacy}>
          <Ionicons name="lock-closed" size={14} color={colors.inkFaint} />
          <T size={12} color={colors.inkFaint} style={{ flex: 1 }}>{t('What you say is turned into text to count the filler words on your phone. The recording is not kept.')}</T>
        </View>
      </ScrollView>
      {step ? <Analyzing step={step} target={target} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  askRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  face: { width: 96, height: 112, borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  ai: { position: 'absolute', top: 6, left: 6, backgroundColor: 'rgba(14,15,26,0.6)', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  bubble: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, borderTopStartRadius: 6, padding: 14, ...shadow },
  words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 10 },
  word: { backgroundColor: colors.fillerSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  score: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  micArea: { alignItems: 'center', paddingVertical: 26 },
  halo: { position: 'absolute', top: 6, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(236,45,94,0.14)' },
  mic: { width: 124, height: 124, borderRadius: 62, alignItems: 'center', justifyContent: 'center', ...shadow },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 18, paddingHorizontal: 4 },
});
