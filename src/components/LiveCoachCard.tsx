// The Live Coach on Home: the first thing there, a card with its name and an on and off switch. It is for
// everyday talking: turn it on, leave Lango open, and it keeps listening. Off: what it does. On: what it is
// doing, in plain words. Every sentence says only what is true and tested on this device. The meeting has its
// own card under it (MeetingCard); only one of the two is on at a time, and both use the same engine.
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { useLiveCoach } from '@/lib/liveCoach';
import { setMeeting, useMeeting } from '@/lib/liveMeeting';
import { useLiveSwitch } from '@/lib/useLiveSwitch';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

export { LIVE_LIMIT } from '@/lib/liveCoach';

/**
 * Where the Live Coach listens, said honestly. Phone apps: listening with the screen locked has not been
 * tested on a real phone yet, so the app does not say it.
 */
export const LIVE_WHERE = Platform.OS === 'web' ? 'Keep this page open while it listens.' : 'It listens while Lango is open.';

/** The picture of a switch. The row around it is what is tapped, so the target is a whole row, not a small knob. */
export function SwitchMark({ on }: { on: boolean }) {
  return (
    <View style={[styles.track, on && { backgroundColor: colors.brand, justifyContent: 'flex-end' }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.knob} />
    </View>
  );
}

export function LiveCoachCard() {
  const { t } = useT();
  const live = useLiveCoach();
  const turn = useLiveSwitch();
  // On for a meeting: that card shows it, and this one stays off.
  const meeting = useMeeting() && live.on;
  const on = live.on && !meeting;
  const note = live.note === 'mic' ? t('Lango could not open the microphone. Allow it and try again.') : live.note === 'load' ? t('Live Coach could not be loaded. Check your connection and try again.') : live.note === 'lost' ? t('Part of what was heard could not be sent. Check your connection.') : '';
  const flip = () => {
    if (on) { tap(); turn(false); return; }
    tap('medium');
    // From the meeting to everyday listening: it goes on listening, without its small window.
    if (meeting) { setMeeting(false); return; }
    turn(true);
  };
  return (
    <View style={styles.card}>
      <Pressable onPress={flip} role="switch" aria-checked={on} accessibilityLabel={t('Live Coach')} style={styles.head}>
        <View style={styles.icon}><Ionicons name={on && !live.listening ? 'pause' : 'radio'} size={22} color={colors.brand} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={17} style={{ lineHeight: 22 }}>{t('Live Coach')}</T>
          <T w={on ? 'semibold' : 'regular'} size={12} color={on || meeting ? colors.brandDark : colors.inkSoft}>{t(on ? 'Turned on' : meeting ? 'On for your meeting' : 'Turned off')}</T>
        </View>
        <SwitchMark on={on} />
      </Pressable>
      {on ? (
        <View accessibilityLiveRegion="polite">
          <View style={styles.live}>
            <View style={[styles.dot, !live.listening && { backgroundColor: colors.inkFaint }]} />
            <T w="semibold" size={13} color={colors.brandDark} style={{ flex: 1 }}>{t(live.listening ? 'Live Coach is listening' : 'It goes on when the microphone is free again.')}</T>
          </View>
          {live.saved > 0 ? (
            <T w="medium" size={13} color={colors.inkSoft} style={{ marginTop: 10 }}>
              {live.saved === 1 ? t('1 conversation added to your report.') : t('{n} conversations added to your report.', { n: live.saved })}
            </T>
          ) : null}
        </View>
      ) : (
        <T size={13} color={colors.inkSoft} style={{ marginTop: 10 }}>{t('It listens while you talk, then shows your mistakes.')}</T>
      )}
      {/* Where it can listen, said before it is turned on. */}
      <T size={11} color={colors.inkFaint} style={{ marginTop: 6 }}>{t(LIVE_WHERE)}</T>
      {note && !meeting ? <T size={13} color={colors.brandDark} style={{ marginTop: 8 }} accessibilityLiveRegion="polite">{note}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  // A row, so the knob follows the page's direction: in Arabic "on" is on the left.
  track: { width: 52, height: 32, borderRadius: 16, backgroundColor: '#D5D8E2', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 3 },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.white, boxShadow: '0 1px 3px rgba(0,0,0,0.25)' },
  live: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.brandSoft, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 12 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand },
});
