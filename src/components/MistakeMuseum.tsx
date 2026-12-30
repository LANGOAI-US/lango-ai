// The museum of old mistakes: every mistake the learner no longer makes, kept like an exhibit (what they used to
// say, crossed out, and what they say now), and under them the ones they have said right at least once.
// A mistake is here only by evidence over time (`statusOf` in src/lib/skills.ts): nothing is put here by one right
// answer, and an empty museum says so. Text only, from the saved learning profile: nothing is called and no
// recording opens; a tap goes to the mistake's own page, where its before and after can be heard.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Header, Screen, T, fmtDate, tap } from './ui';
import { SkillRow, heardText } from './SkillCard';
import { FadeIn } from './FadeIn';
import { MirrorBuddy } from './MirrorBuddy';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { statusOf } from '@/lib/skills';
import { growth } from '@/lib/mirrorDay';
import { museum } from '@/lib/museum';
import { skillTitle } from '@/lib/skillText';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';

/** Exhibits and rows shown at first, and added by each tap on "Show more": the page never draws a whole long history at once. */
const STEP = 12;

export default function MistakeMuseum() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { learning } = useStore();
  const { target } = usePracticeLanguage();
  const reduced = useReducedMotion();
  const [now] = useState(() => Date.now());
  const skills = learning?.skills;
  const { gone, onTheWay } = useMemo(() => museum(skills, target, statusOf), [skills, target]);
  const [shown, setShown] = useState(STEP);
  const rise = reduced ? 0 : 10;
  const stage = growth(gone.length + onTheWay.length).stage;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/mistakes'));

  return (
    <Screen>
      <Header title={t('Museum of old mistakes')} onBack={back} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
        <View style={styles.inner}>
          <View style={styles.intro}>
            <MirrorBuddy size={64} stage={stage} ring={colors.brandSoft} />
            <View style={styles.bubble}>
              <T w="semibold" size={14} style={{ lineHeight: 20 }}>{t('Mistakes you no longer make live here.')}</T>
            </View>
          </View>

          <T w="bold" size={16} style={{ marginTop: 22 }} accessibilityRole="header">{t('No longer made')}{gone.length ? ` · ${gone.length}` : ''}</T>
          {gone.length ? (
            <View style={{ marginTop: 10, gap: 12 }}>
              {gone.slice(0, shown).map((s, k) => {
                const e = s.examples.find((x) => x.fix && x.quote);
                return (
                  <FadeIn key={s.id} delay={Math.min(k % STEP, 6) * 50} rise={rise}>
                    <Pressable onPress={() => { tap(); router.push({ pathname: '/progress', params: { id: s.id } }); }} accessibilityRole="button" accessibilityLabel={`${skillTitle(s)}. ${e ? `${e.quote}. ${e.fix}` : ''}`} style={({ pressed }) => [styles.exhibit, { opacity: pressed ? 0.9 : 1 }]}>
                      <View style={styles.plate}>
                        <Ionicons name="ribbon" size={14} color="#7A5200" />
                        <T w="bold" size={12} color="#7A5200" numberOfLines={1} style={{ flexShrink: 1 }} content>{skillTitle(s)}</T>
                      </View>
                      {e ? (
                        <>
                          <T size={15} color={colors.inkSoft} style={styles.old} content>{e.quote}</T>
                          <T w="bold" size={18} color={colors.good} style={{ marginTop: 2, lineHeight: 25 }} content>{e.fix}</T>
                        </>
                      ) : null}
                      <View style={styles.foot}>
                        <T size={12} color={colors.inkSoft} style={{ flex: 1 }}>{s.masteredAt ? `${t('Gone since {date}', { date: fmtDate(s.masteredAt) })} · ` : ''}{heardText(s)}</T>
                        <Ionicons name={dirIcon('chevron-forward')} size={16} color={colors.inkFaint} />
                      </View>
                    </Pressable>
                  </FadeIn>
                );
              })}
            </View>
          ) : (
            <View style={styles.empty}>
              <Ionicons name="ribbon-outline" size={26} color={colors.inkFaint} />
              <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 8, lineHeight: 20 }}>{t('Nothing here yet. A mistake moves here after you use it right in new sentences on different days.')}</T>
            </View>
          )}

          {onTheWay.length ? (
            <>
              <T w="bold" size={16} style={{ marginTop: 24 }} accessibilityRole="header">{t('On their way')} · {onTheWay.length}</T>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t('Said right at least once. Keep using them.')}</T>
              <View style={{ marginTop: 10 }}>
                {onTheWay.slice(0, shown).map((s) => <SkillRow key={s.id} skill={s} now={now} onPress={() => router.push({ pathname: '/skill', params: { id: s.id } })} />)}
              </View>
            </>
          ) : null}
          {gone.length > shown || onTheWay.length > shown ? (
            <Pressable onPress={() => { tap(); setShown((n) => n + STEP); }} accessibilityRole="button" style={styles.more}>
              <T w="semibold" size={14} color={colors.brand}>{t('Show more')}</T>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bubble: { flex: 1, minWidth: 0, backgroundColor: colors.card, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, ...shadow },
  // A frame with a small brass plate, like an exhibit.
  exhibit: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, borderWidth: 2, borderColor: '#F3DFA8', ...shadow },
  plate: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: '#FFF1C9', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 10 },
  old: { textDecorationLine: 'line-through', lineHeight: 21 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line },
  empty: { alignItems: 'center', marginTop: 10, padding: 20, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed' },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
});
