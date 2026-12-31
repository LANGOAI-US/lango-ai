import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { langInText, tr } from '@/lib/i18n';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Header, IconBadge, Screen, SectionTitle, T, fmtDate, fmtTime, tap } from '@/components/ui';
import { useStore } from '@/lib/store';
import { useVoiceSetting } from '@/components/Voice';
import { VoiceNoteLine } from '@/components/VoiceNoteLine';
import { stopSpeaking, useVoiceReady } from '@/lib/voice';
import { scoreLabel } from '@/lib/scoreLabel';
import { scoreNews } from '@/lib/scoreNews';
import { mistakeTotal } from '@/lib/analysis';
import { asTarget, targetName, varietyLabel, type Target } from '@/lib/target';
import { shareText, shareUrl } from '@/lib/share';
import { reportFeedback } from '@/lib/api';
import { RatingPrompt, useRatingPrompt } from '@/components/RatingPrompt';
import { MistakeSlides } from '@/components/MistakeSlides';
import { ScoreHero } from '@/components/ScoreHero';
import { canMaster, fixesOf } from '@/lib/mastery';
import { stopClip } from '@/lib/clips';
import { Loading } from '@/components/Loading';
import { AiRetry } from '@/components/AiRetry';
import { colors, CONTEXTS } from '@/lib/theme';
import type { Session } from '@/lib/types';
import { SessionDelete } from '@/components/SessionDelete';
import { useT } from '@/lib/useT';

type DetailsProps = { s: Session; target: Target; canSpeak: boolean; voiceReady: boolean };
// The long part of the report is fetched when it is asked for, and kept for the next report opened.
let detailsCode: ComponentType<DetailsProps> | null = null;
const loadDetails = () => import('@/components/SessionDetails').then((m) => (detailsCode = m.default));

export default function SessionScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const router = useRouter();
  const { sessions, ready } = useStore();
  const { t } = useT();
  const s = sessions.find((x) => x.id === id);
  // Once the learner has finished a few sessions, ask once for a star rating, after the score lands.
  const rating = useRatingPrompt(fresh && s ? s.id : null);
  useEffect(() => () => stopClip(), []);

  const voice = useVoiceSetting();
  const target = asTarget(s?.target);
  // English plays at once. Other languages wait until we know a voice is there.
  const voiceReady = useVoiceReady(target);
  const canSpeak = voice.on && voiceReady;
  // Nothing is read aloud by itself: the better version plays only when its listen button is tapped,
  // so opening results never starts a network request for a voice.
  useEffect(() => () => stopSpeaking(), [id]);

  useEffect(() => {
    if (fresh && s) tap('success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The report opens short: the score, the mistakes and one thing done well. The rest waits for a tap.
  const [full, setFull] = useState(false);
  const [Details, setDetails] = useState<ComponentType<DetailsProps> | null>(() => detailsCode);
  const [failed, setFailed] = useState(false);
  const loadFull = () => {
    setFailed(false);
    // A stalled connection must not leave the spinner turning: after 12 seconds the retry is offered.
    const slow = setTimeout(() => setFailed(true), 12000);
    loadDetails().then((c) => { setFailed(false); setDetails(() => c); }, () => setFailed(true)).finally(() => clearTimeout(slow));
  };
  const toggleFull = () => {
    tap();
    if (!full && !Details) loadFull();
    setFull((v) => !v);
  };
  // Good news only when the saved sessions show it: the best score so far, or higher than last time. Only on a
  // report just made: an old one would keep saying "best" after a later session beat it.
  const news = useMemo(() => (s && fresh ? scoreNews(s, sessions) : null), [s, sessions, fresh]);

  if (!s && !ready) return <Loading />;
  if (!s) {
    return (
      <Screen>
        <Header title={t('Analysis')} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <T w="semibold" size={17}>{t('This session is no longer here')}</T>
          <Button label={t('Back to dashboard')} onPress={() => router.replace('/home')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      </Screen>
    );
  }

  const a = s.analysis;
  const m = mistakeTotal(a);
  const ctx = CONTEXTS.find((c) => c.key === s.context);
  // A sample session is not put in the learning profile, so it has no practice of its own to open here.
  const canPractise = s.source !== 'sample' && fixesOf(s).length > 0;
  const whole = canMaster(s);
  const practiseNow = () => router.push(whole ? { pathname: '/master/[id]', params: { id: id as string } } : { pathname: '/drill', params: { session: id as string } });

  const share = async () => {
    const url = shareUrl();
    await shareText(
      t('I scored {score}/10 on my {language} speaking practice with Lango AI{level}. {f} filler words and {g} grammar fixes to work on.{url}', {
        language: langInText(targetName(target)),
        score: a.overall.toFixed(1),
        level: a.level ? t(' (level {level})', { level: a.level }) : '',
        f: m.fillers,
        g: m.grammar,
        url: url ? t(' Try it: {url}', { url }) : '',
      }),
    );
  };

  return (
    <Screen>
      <Header
        title={t('Your Analysis')}
        onBack={() => (fresh ? router.replace('/home') : router.canGoBack() ? router.back() : router.replace('/home'))}
        right={<Pressable onPress={share} hitSlop={10} accessibilityLabel={t('Share result')}><Ionicons name="share-outline" size={23} color={colors.ink} /></Pressable>}
      />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <ScoreHero
          score={a.overall}
          level={a.level}
          label={t(scoreLabel(a.overall))}
          chips={[
            ...(ctx ? [{ icon: 'chatbubbles-outline' as const, text: `${target === 'ar' ? `${t(varietyLabel(s.variety))} · ` : target !== 'en' ? `${t(targetName(target))} · ` : ''}${t(ctx.label)}` }] : []),
            { icon: 'text-outline' as const, text: t('{n} words', { n: s.wordCount }) },
            ...(s.durationSec ? [{ icon: 'time-outline' as const, text: fmtTime(s.durationSec) }] : []),
          ]}
          date={fmtDate(s.createdAt)}
          news={news ? (news.kind === 'best' ? { text: t('Your best score yet'), best: true } : { text: t('+{n} since your last session', { n: news.by.toFixed(1) }) }) : undefined}
          burst={!!fresh && news?.kind === 'best'}
        />

        {a.summary ? (
          <Card style={styles.summary}>
            <IconBadge icon="sparkles" color={colors.brand} bg={colors.brandSoft} size={40} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="bold" size={14} accessibilityRole="header">{t('How you did')}</T>
              <T size={14} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 21 }}>{a.summary}</T>
            </View>
          </Card>
        ) : null}
        {a.engine === 'offline' ? <AiRetry session={s} /> : null}
        {/* Whose voice was coached stays in the short report: the score means nothing without it. */}
        {s.voiceId ? <VoiceNoteLine note={s.voiceId} /> : null}

        {a.grammar.length ? (
          <>
            <SectionTitle right={a.grammar.some((g) => g.quote && g.fix) ? <Pressable onPress={() => { tap(); router.push({ pathname: '/drill', params: { session: s.id } }); }} hitSlop={8} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{t('Practice them')}</T></Pressable> : undefined}>{t('My mistakes')}</SectionTitle>
            <Mistakes key={s.id} s={s} target={target} canSpeak={canSpeak} />
          </>
        ) : null}


        {a.strengths.length ? (
          <View style={styles.well}>
            <Ionicons name="checkmark-circle" size={20} color={colors.good} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="bold" size={13} color={colors.good}>{t('What you did well')}</T>
              <T size={14} style={{ marginTop: 2 }}>{a.strengths[0]}</T>
            </View>
          </View>
        ) : null}

        {canPractise ? <Button label={t('Practice now')} icon="flash" onPress={practiseNow} style={{ marginTop: 20 }} /> : null}
        <Button label={t(s.drive ? 'Another drive' : s.source === 'talk' ? 'Talk again' : 'Practice again')} icon={s.drive ? 'car-sport' : s.source === 'talk' ? 'chatbubbles' : 'mic'} variant={canPractise ? 'secondary' : undefined} onPress={() => router.replace(s.drive ? '/car' : s.source === 'talk' ? '/talk' : '/practice')} style={{ marginTop: canPractise ? 10 : 20 }} />

        {/* The short report ends here. The rest is one tap away and its code is fetched by that tap. */}
        <Pressable onPress={toggleFull} accessibilityRole="button" accessibilityState={{ expanded: full }} style={styles.more}>
          <T w="semibold" size={15} color={colors.brand}>{t(full ? 'Hide the full report' : 'See the full report')}</T>
          <Ionicons name={full ? 'chevron-up' : 'chevron-down'} size={18} color={colors.brand} />
        </Pressable>
        {full ? (
          Details ? <Details s={s} target={target} canSpeak={canSpeak} voiceReady={voiceReady} />
            : failed ? (
              <View style={{ alignItems: 'center', gap: 10, marginTop: 8 }}>
                <T size={14} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t('Something went wrong. Please try again.')}</T>
                <Button label={t('Try again')} icon="refresh" variant="secondary" onPress={loadFull} style={{ alignSelf: 'stretch' }} />
              </View>
            ) : <ActivityIndicator color={colors.brand} style={{ marginTop: 12 }} />
        ) : null}

        {full ? <Button label={t('Share my score')} icon="share-social" variant="secondary" onPress={share} style={{ marginTop: 24 }} /> : null}
        <ReportLink s={s} />
        <SessionDelete s={s} />
      </ScrollView>
      <RatingPrompt visible={rating.visible} onClose={rating.close} />
    </Screen>
  );
}

/** The mistakes as cards that turn, with the ones already said right marked. */
function Mistakes({ s, target, canSpeak }: { s: Session; target: ReturnType<typeof asTarget>; canSpeak: boolean }) {
  const router = useRouter();
  const { mastery } = useStore();
  const m = mastery.find((x) => x.sessionId === s.id);
  const fixed = useMemo(() => new Set(m?.items.filter((i) => i.verified).map((i) => i.quote) ?? []), [m]);
  const sessionId = s.id;
  const whole = canMaster(s);
  // It opens on the mistake of the card that was tapped.
  const practise = (i: number) => router.push(whole ? { pathname: '/master/[id]', params: { id: sessionId, item: String(i) } } : { pathname: '/drill', params: { session: sessionId, start: String(i) } });
  return <MistakeSlides s={s} target={target} canSpeak={canSpeak} fixed={fixed} onPractice={practise} />;
}

/** Lets people flag feedback that looks wrong or inappropriate. Only the AI's output is sent. */
function ReportLink({ s }: { s: Session }) {
  const [done, setDone] = useState(false);
  const send = (reason: 'wrong' | 'offensive') => {
    const a = s.analysis;
    const feedback = JSON.stringify({ overall: a.overall, improved: a.improved, grammar: a.grammar.slice(0, 5).map((g) => g.fix), nextStep: a.nextStep });
    setDone(true);
    reportFeedback(reason, feedback).catch(() => {});
  };
  const ask = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`${tr('Report this feedback?')}\n\n${tr('Tell us the coach got something wrong or said something inappropriate. We use reports to improve Lango.')}`)) send('wrong');
      return;
    }
    Alert.alert(tr('Report this feedback'), tr('What is the problem?'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('It is wrong'), onPress: () => send('wrong') },
      { text: tr('It is inappropriate'), onPress: () => send('offensive') },
    ]);
  };
  return (
    <Pressable onPress={done ? undefined : ask} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 18, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 }}>
      <Ionicons name={done ? 'checkmark-circle' : 'flag-outline'} size={15} color={colors.inkFaint} />
      <T size={13} color={colors.inkFaint}>{tr(done ? 'Thanks, we will look at this' : 'Report this feedback')}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  summary: { marginTop: 12, flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  well: { marginTop: 14, flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: colors.card, borderRadius: 16, padding: 14 },
  more: { marginTop: 14, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});
