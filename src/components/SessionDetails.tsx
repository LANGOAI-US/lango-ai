// Everything in a session's report beyond the short version: the score breakdown, the marked transcript, the better
// version, other wordings, word choices, pronunciation tips, the second try, strengths and the comparison with the
// session before. It is loaded only when "See the full report" is tapped (src/app/session/[id].tsx), so it is not
// part of the first download. Nothing here asks the AI by itself: every voice and explanation still needs its tap.
import { dirIcon, startBorder, tr } from '@/lib/i18n';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { MarkedTranscript } from '@/components/MarkedTranscript';
import { Card, IconBadge, SectionTitle, T, tap } from '@/components/ui';
import { useStore } from '@/lib/store';
import { ListenButton, VoiceToggle } from '@/components/Voice';
import { wasSpoken } from '@/lib/scoreLabel';
import { mistakeTotal } from '@/lib/analysis';
import type { Target } from '@/lib/target';
import { Rings } from '@/components/PerformanceRings';
import { Suggestions } from '@/components/Suggestions';
import { LearningLoopCard } from '@/components/LearningLoop';
import { ProgressSince } from '@/components/ProgressSince';
import { canMaster, fixesOf } from '@/lib/mastery';
import { colors } from '@/lib/theme';
import type { Session } from '@/lib/types';
import { useT } from '@/lib/useT';

export default function SessionDetails({ s, target, canSpeak, voiceReady }: { s: Session; target: Target; canSpeak: boolean; voiceReady: boolean }) {
  const { t } = useT();
  const a = s.analysis;
  const id = s.id;
  const m = mistakeTotal(a);
  const spoken = wasSpoken(s.source || '');
  return (
    <>
        <SectionTitle>{t('Score breakdown')}</SectionTitle>
        <Rings
          rings={[
            { key: 'grammar', title: 'Grammar', color: colors.grammar, value: a.scores.grammar, change: null },
            ...(spoken ? [{ key: 'fluency', title: 'Fluency', color: colors.filler, value: a.scores.fluency, change: null }] : []),
            { key: 'vocabulary', title: 'Vocabulary', color: colors.vocab, value: a.scores.vocabulary, change: null },
            { key: 'clarity', title: 'Clarity', color: colors.pron, value: a.scores.clarity, change: null },
          ]}
        >
          {spoken ? (
            <View style={styles.fillers}>
              <Ionicons name="chatbubble-ellipses" size={18} color={colors.filler} />
              <T w="extrabold" size={20} style={{ lineHeight: 26 }}>{m.fillers}</T>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semibold" size={13}>{t('Filler words')}</T>
                <T size={12} color={colors.inkSoft} numberOfLines={2} content>{a.fillers.length ? a.fillers.map((f) => `${f.word} ×${f.count}`).join('   ') : t('None this time. Clean speaking!')}</T>
              </View>
            </View>
          ) : null}
        </Rings>

        <MarkedTranscript key={s.id} s={s} target={target} canSpeak={canSpeak} />


        {a.grammar.length && canMaster(s) ? <View style={{ marginTop: 16 }}><MasterCta session={s} /></View> : null}

        {a.improved ? (
          <>
            <SectionTitle right={voiceReady ? <VoiceToggle /> : undefined}>{t('Say it better')}</SectionTitle>
            <Card style={startBorder(4, colors.good)}>
              <T size={15} style={{ lineHeight: 24 }} content>{a.improved}</T>
              {a.romanized ? (
                <>
                  <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 12 }}>{t('HOW TO SAY IT')}</T>
                  <T size={14} color={colors.inkSoft} content>{a.romanized}</T>
                </>
              ) : null}
              {a.meaning ? (
                <>
                  <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{t('MEANING')}</T>
                  <T size={14} color={colors.inkSoft}>{a.meaning}</T>
                </>
              ) : null}
              {canSpeak ? <ListenButton id={`improved-${id}`} text={a.improved} target={target} label={t('Hear it said naturally')} /> : null}
            </Card>
          </>
        ) : null}

        {a.rephrase?.length ? (
          <>
            <SectionTitle>{t('More ways to say it')}</SectionTitle>
            <T size={13} color={colors.inkSoft} style={{ marginBottom: 10 }}>{t('Your own sentences, said other ways. Swipe to compare.')}</T>
            <Suggestions list={a.rephrase} target={target} canSpeak={canSpeak} idBase={`re-${id}`} />
          </>
        ) : null}

        {a.vocabulary.length ? (
          <>
            <SectionTitle>{t('Better word choices')}</SectionTitle>
            <T size={13} color={colors.inkSoft} style={{ marginBottom: 10 }}>{t('Not mistakes: these words would sound more natural or precise.')}</T>
            {a.vocabulary.map((v, i) => (
              <Card key={i} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <T w="medium" size={14} color={colors.inkSoft}>{`"${v.quote}"`}</T>
                  <Ionicons name={dirIcon('arrow-forward')} size={14} color={colors.inkFaint} />
                  <T w="semibold" size={14} color={colors.vocab}>{v.better}</T>
                </View>
                {v.explanation ? <T size={13} color={colors.inkFaint} style={{ marginTop: 4 }}>{v.explanation}</T> : null}
              </Card>
            ))}
          </>
        ) : null}

        {a.pronunciation.length ? (
          <>
            <SectionTitle>{t('Pronunciation')}</SectionTitle>
            {a.pronunciation.map((p, i) => (
              <Card key={i} style={{ marginBottom: 10, flexDirection: 'row', gap: 12 }}>
                <IconBadge icon="mic" color={colors.pron} bg={colors.pronSoft} size={40} />
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={15} color={colors.pron} content>{p.word}</T>
                  <T size={14} color={colors.inkSoft}>{p.tip}</T>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {/* Learning Loop: a second try at one better word or the most used filler. Grammar has "Master this session" above. */}
        <LearningLoopCard s={s} canSpeak={canSpeak} target={target} />

        {a.strengths.length ? (
          <>
            <SectionTitle>{t('What you did well')}</SectionTitle>
            <Card>
              {a.strengths.map((st, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 10, marginBottom: i < a.strengths.length - 1 ? 10 : 0 }}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.good} />
                  <T size={14} style={{ flex: 1 }}>{st}</T>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        <ProgressSince s={s} />

        {a.nextStep ? (
          <Card style={{ marginTop: 16, backgroundColor: colors.brandSoft }}>
            <T w="bold" size={13} color={colors.brand}>{t('YOUR NEXT DRILL')}</T>
            <T w="medium" size={15} style={{ marginTop: 4 }}>{a.nextStep}</T>
          </Card>
        ) : null}
        <KeptForLater s={s} />

    </>
  );
}

/**
 * Where the corrections of this session are kept. "Practice now" is in the short report above; this says that
 * leaving them for later needs nothing: they were put in the learning profile when the session was saved, and the
 * Practice tab brings them back for review. Shown only when there is something to practise.
 */
function KeptForLater({ s }: { s: Session }) {
  const router = useRouter();
  const { t } = useT();
  // A sample session is not put in the learning profile, so nothing would be kept for later.
  if (s.source === 'sample' || !fixesOf(s).length) return null;
  return (
    <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name="bookmark" size={18} color={colors.brand} />
      <T size={13} color={colors.inkSoft} style={{ flex: 1 }}>{t('These corrections are kept with your mistakes in Practice. You can practise them there any time.')}</T>
      <Pressable onPress={() => router.push('/learn')} accessibilityRole="link" hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
        <T w="semibold" size={13} color={colors.brand}>{t('Open Practice')}</T>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fillers: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.fillerSoft, borderRadius: 14, padding: 12 },
});

/** Invites the learner into the full correction journey for this session. */
function MasterCta({ session }: { session: Session }) {
  const router = useRouter();
  const { mastery } = useStore();
  const m = mastery.find((x) => x.sessionId === session.id);
  const n = fixesOf(session).length;
  const done = m?.items.filter((i) => i.verified).length ?? 0;
  const mastered = m?.status === 'mastered';
  return (
    <Pressable onPress={() => { tap(); router.push({ pathname: '/master/[id]', params: { id: session.id } }); }} style={({ pressed }) => [masterStyles.cta, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
      <View style={[masterStyles.grad, { backgroundColor: mastered ? colors.good : colors.brand }]}>
        <Ionicons name={mastered ? 'trophy' : 'ribbon-outline'} size={26} color={colors.white} />
        <View style={{ flex: 1 }}>
          <T w="bold" size={16} color={colors.white}>{tr(mastered ? 'Paragraph mastered' : 'Master this session')}</T>
          <T size={13} color="rgba(255,255,255,0.9)">
            {mastered ? tr('Compare your recordings or repeat the challenge.') : m ? tr('{n} of {total} fixes done. Keep going.', { n: done, total: n }) : tr('Fix each mistake with your voice, then read the whole paragraph back.')}
          </T>
        </View>
        <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.white} />
      </View>
    </Pressable>
  );
}

const masterStyles = StyleSheet.create({
  cta: { marginTop: 4, marginBottom: 6, borderRadius: 18, overflow: 'hidden' },
  grad: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
});
