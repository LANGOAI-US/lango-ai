// The mirror's message of the day: one real sentence the learner said, brought back by their own cartoon with an
// invitation to say it better today. This is what they meet first, instead of a count of mistakes; the count is
// still there, in the report of "Practice your mistakes". Shown on Home.
// The sentence, its date and the cards come from the saved learning profile (src/lib/mirrorDay.ts). Nothing is
// called, played or recorded here: the button opens the page with the practice card, where every step is a tap.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { T, tap } from './ui';
import { MirrorBuddy, useMirror } from './MirrorBuddy';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { priority, statusOf } from '@/lib/skills';
import { mirrorDay, type MirrorDay } from '@/lib/mirrorDay';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';

const RANK = { priority, statusOf };

/** Today's sentence and this week's few mistakes, worked out once for the saved profile (not on every render). */
export function useMirrorDay(): MirrorDay {
  const { learning } = useStore();
  const { target } = usePracticeLanguage();
  const [now] = useState(() => Date.now());
  const skills = learning?.skills;
  return useMemo(() => mirrorDay(skills, target, now, RANK), [skills, target, now]);
}

export function MirrorMessage({ day, cheer }: { day: MirrorDay; cheer?: number }) {
  const { t } = useT();
  const router = useRouter();
  const mirror = useMirror();
  const today = day.today;
  if (!today) return null;
  const when = today.daysAgo === 0 ? t('Today you said:') : today.daysAgo === 1 ? t('Yesterday you said:') : t('{n} days ago you said:', { n: today.daysAgo });
  // The card of this sentence is the first thing on that page, ready to play.
  const go = () => { tap(); router.push('/mistakes'); };
  const toMirror = () => { tap(); router.push('/mirror'); };
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <MirrorBuddy size={72} cheer={cheer} onPress={toMirror} label={t('My mirror')} ring={colors.brandSoft} />
        <View style={styles.bubble}>
          <View style={styles.tail} />
          <T w="semibold" size={12} color={colors.inkSoft}>{when}</T>
          <T w="bold" size={19} numberOfLines={3} style={{ marginTop: 2, lineHeight: 26 }} content>{`\u201C${today.example.quote}\u201D`}</T>
        </View>
      </View>
      <Pressable onPress={go} accessibilityRole="button" accessibilityLabel={`${when} ${today.example.quote}. ${t('Say it better')}`} style={({ pressed }) => [styles.go, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
        <Ionicons name="sparkles" size={18} color={colors.white} />
        <T w="bold" size={16} color={colors.white}>{t('Say it better')}</T>
      </Pressable>
      {mirror.made ? null : (
        <Pressable onPress={toMirror} accessibilityRole="button" style={styles.link}>
          <T w="semibold" size={13} color={colors.brand}>{t('Make me look like you.')}</T>
          <Ionicons name={dirIcon('chevron-forward')} size={14} color={colors.brand} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bubble: { flex: 1, minWidth: 0, backgroundColor: colors.brandSoft, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  // The bubble's little tail, pointing at the mirror.
  tail: { position: 'absolute', start: -5, top: '50%', marginTop: -6, width: 12, height: 12, borderRadius: 3, backgroundColor: colors.brandSoft, transform: [{ rotate: '45deg' }] },
  go: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, height: 52, borderRadius: radius.md, backgroundColor: colors.brand },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 44, marginTop: 4, marginBottom: -8 },
});
