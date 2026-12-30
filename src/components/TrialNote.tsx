// One small line on Home about the free days: two days before they end, and an invitation to look back at the
// first week on the last day and the week after. It reads what is already on the device, calls nothing, and is
// gone for good once it is closed or opened. Nothing is shown with the paywall off or to a subscriber.
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { T, tap } from './ui';
import { FREE_LIVE_MIN_PER_DAY, FREE_RECORDINGS_PER_DAY, TRIAL_DAYS } from '@/lib/plan';
import { closeNote, usePlan } from '@/lib/planState';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

export function TrialNote() {
  const { t } = useT();
  const router = useRouter();
  const { note, daysLeft } = usePlan();
  if (!note) return null;
  const week = note === 'week';
  const title = week ? t('Your {n} free days with Lango', { n: TRIAL_DAYS }) : t('{n} free days left', { n: daysLeft });
  const text = week
    ? t('See what you did in them, and what stays free.')
    : t('After that the free plan has {n} recordings and {l} minutes of Live Coach a day. Rehearsal calls need Pro.', { n: FREE_RECORDINGS_PER_DAY, l: FREE_LIVE_MIN_PER_DAY });
  const open = () => {
    tap();
    if (week) closeNote('week');
    router.push({ pathname: '/pro', params: week ? { from: 'week' } : {} });
  };
  return (
    <View style={styles.box}>
      <Pressable onPress={open} accessibilityRole="button" style={({ pressed }) => [styles.main, { opacity: pressed ? 0.8 : 1 }]}>
        <View style={styles.icon}><Ionicons name={week ? 'ribbon' : 'time-outline'} size={18} color={colors.brand} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={14}>{title}</T>
          <T size={12} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 17 }}>{text}</T>
        </View>
      </Pressable>
      <Pressable onPress={() => { tap(); closeNote(note); }} accessibilityRole="button" accessibilityLabel={t('Close')} style={styles.close}>
        <Ionicons name="close" size={18} color={colors.inkSoft} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.brandSoft, borderRadius: radius.md, marginTop: 12, paddingVertical: 10, paddingHorizontal: 12, gap: 6 },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
