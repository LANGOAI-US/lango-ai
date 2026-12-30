// The Live Coach on Home, as "Lango in your meeting": a card with an on and off switch. Off: what it does, as a
// small drawing and three steps. On: what it is doing, in plain words, and a notice to send to the meeting. Every sentence says only what is true and tested on this device.
// In a laptop browser that can keep a small window on top of other apps (liveFloat), the card offers the
// coach for a meeting: the small window sits over the call and Lango's tab waits behind it.
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { getLive, useLiveCoach } from '@/lib/liveCoach';
import { openFloat, useCanFloat, useFloat, type FloatWords } from '@/lib/liveFloat';
import { copyNotice, liveNotice } from '@/lib/liveNotice';
import { useLiveSwitch } from '@/lib/useLiveSwitch';
import { colors, radius } from '@/lib/theme';
import { usePracticeLanguage } from '@/lib/usePractice';
import { useT } from '@/lib/useT';

/**
 * Where the Live Coach listens, said honestly. Phone apps: listening with the screen locked has not been
 * tested on a real phone yet, so the app does not say it.
 */
export const LIVE_WHERE = Platform.OS === 'web' ? 'Keep this page open while it listens.' : 'It listens while Lango is open.';

/** The same, where the small window can sit over a meeting: Lango's tab may be behind, but not closed. */
const MEETING_WHERE = 'Leave this tab open behind your meeting.';

export function LiveCoachCard() {
  const { t, rtl, lang } = useT();
  // The small window was asked for and the browser did not open it.
  const [refused, setRefused] = useState(false);
  // The notice for the people in the meeting: was it copied?
  const [told, setTold] = useState<'' | 'yes' | 'no'>('');
  const { target } = usePracticeLanguage();
  const live = useLiveCoach();
  const turn = useLiveSwitch();
  const floating = useFloat();
  const meeting = useCanFloat();
  const words = useMemo<FloatWords>(() => ({
    name: 'Lango',
    listening: t('Live Coach is listening'),
    paused: t('Live Coach is paused'),
    tip: t('Wear headphones so it hears only you.'),
    one: t('1 conversation added to your report.'),
    many: (n) => t('{n} conversations added to your report.', { n }),
    off: t('Turn off'),
    tell: t('Tell the meeting'),
    told: t('Copied. Paste it in the chat.'),
    notice: () => liveNotice(target),
    lost: t('Part of what was heard could not be sent. Check your connection.'),
    mic: t('Lango could not open the microphone. Allow it and try again.'),
    close: t('Got it'),
    lang,
    rtl,
  }), [t, rtl, lang, target]);
  const float = async () => setRefused(!(await openFloat(words)));
  /** The tap that turns it on. The small window opens with it when the browser still counts the tap (no question was asked in between); if not, the card offers it. */
  const start = async () => {
    tap('medium');
    setRefused(false);
    if ((await turn(true)) && meeting && getLive().on) openFloat(words);
  };
  const note = live.note === 'mic' ? t('Lango could not open the microphone. Allow it and try again.') : live.note === 'load' ? t('Live Coach could not be loaded. Check your connection and try again.') : live.note === 'lost' ? t('Part of what was heard could not be sent. Check your connection.') : '';

  const onLine = !live.listening ? 'It goes on when the microphone is free again.' : floating ? 'Listening, on top of your meeting' : 'Listening';
  const where = meeting ? MEETING_WHERE : LIVE_WHERE;
  return (
    <View style={styles.card}>
      {/* The switch is the feature: on and off, like any setting. The sign that it is on stays in the bar on every page. */}
      <View style={styles.head}>
        <View style={styles.icon}><Ionicons name="videocam-outline" size={22} color={colors.brand} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" size={16} style={{ lineHeight: 21 }}>{t('Lango in your meeting')}</T>
          <T w={live.on ? 'semibold' : 'regular'} size={12} color={live.on ? colors.brandDark : colors.inkSoft}>{t(live.on ? 'On' : 'Off')}</T>
        </View>
        <Switch
          value={live.on}
          onValueChange={(v) => { if (v) start(); else { tap(); turn(false); } }}
          accessibilityLabel={t('Lango in your meeting')}
          trackColor={{ false: colors.line, true: colors.brand }}
          thumbColor={colors.white}
          style={Platform.OS === 'web' ? { transform: [{ scale: 1.4 }], marginHorizontal: 8 } : null}
          {...(Platform.OS === 'web' ? ({ activeThumbColor: colors.white } as object) : null)}
        />
      </View>
      {!live.on ? (
        <View>
          {meeting ? (
            <>
              {/* A drawing of what it does: a call, with Lango's small window on top. Not a real meeting. */}
              <View style={styles.call} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {[0, 1, 2].map((i) => <View key={i} style={styles.tile}><View style={styles.face} /></View>)}
                <View style={styles.pill}><View style={styles.dot} /><T w="semibold" size={10}>{t('Lango is listening')}</T></View>
              </View>
              {['Turn it on before your Zoom or Meet.', 'Lango stays on top of the call and listens to you.', 'After the meeting, see how you performed.'].map((line, i) => (
                <View key={line} style={styles.step}>
                  <View style={styles.num}><T w="bold" size={11} color={colors.brand}>{i + 1}</T></View>
                  <T size={13} style={{ flex: 1, lineHeight: 18 }}>{t(line)}</T>
                </View>
              ))}
            </>
          ) : (
            <T size={13} color={colors.inkSoft} style={{ marginTop: 10 }}>{t('Turn it on before a meeting. Then see how you performed.')}</T>
          )}
          {/* Where it can listen, said before it is turned on. */}
          <T size={11} color={colors.inkFaint} style={{ marginTop: 8 }}>{t(where)}</T>
        </View>
      ) : (
        <View accessibilityLiveRegion="polite">
          <View style={styles.live}>
            <View style={[styles.dot, !live.listening && { backgroundColor: colors.inkFaint }]} />
            <T w="semibold" size={13} color={colors.brandDark} style={{ flex: 1 }}>{t(onLine)}</T>
          </View>
          {meeting ? (
            <View style={{ marginTop: 10, gap: 8 }}>
              <T size={13} color={colors.inkSoft}>{t('Wear headphones so it hears only you.')}</T>
              {floating ? null : (
                <Pressable onPress={() => { tap(); float(); }} accessibilityRole="button" style={({ pressed }) => [styles.float, { opacity: pressed ? 0.85 : 1 }]}>
                  <Ionicons name="albums-outline" size={16} color={colors.brand} />
                  <T w="semibold" size={14} color={colors.brand}>{t('Keep it on top of my meeting')}</T>
                </Pressable>
              )}
              {refused && !floating ? <T size={13} color={colors.brandDark} accessibilityLiveRegion="polite">{t('The small window could not open. Tap again.')}</T> : null}
            </View>
          ) : null}
          {Platform.OS === 'web' ? (
            <>
              <Pressable onPress={async () => { tap(); setTold((await copyNotice(target)) ? 'yes' : 'no'); }} accessibilityRole="button" style={({ pressed }) => [styles.float, { marginTop: 10, opacity: pressed ? 0.85 : 1 }]}>
                <Ionicons name={told === 'yes' ? 'checkmark' : 'megaphone-outline'} size={16} color={colors.brand} />
                <T w="semibold" size={14} color={colors.brand}>{t(told === 'yes' ? 'Copied. Paste it in the meeting chat.' : 'Tell the meeting')}</T>
              </Pressable>
              <T size={11} color={colors.inkFaint} style={{ marginTop: 6 }}>{t(told === 'no' ? 'It could not be copied. Tell the people in your meeting yourself.' : 'Copies a short notice that Lango is listening, for the meeting chat.')}</T>
            </>
          ) : null}
          {live.saved > 0 ? (
            <T w="medium" size={13} color={colors.inkSoft} style={{ marginTop: 10 }}>
              {live.saved === 1 ? t('1 conversation added to your report.') : t('{n} conversations added to your report.', { n: live.saved })}
            </T>
          ) : null}
          <T size={11} color={colors.inkFaint} style={{ marginTop: 8 }}>{t(where)}</T>
        </View>
      )}
      {note ? <T size={13} color={colors.brandDark} style={{ marginTop: 8 }} accessibilityLiveRegion="polite">{note}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  call: { marginTop: 14, marginBottom: 6, height: 96, borderRadius: 14, backgroundColor: colors.ink, padding: 9, flexDirection: 'row', gap: 6 },
  tile: { flex: 1, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  face: { width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.28)' },
  pill: { position: 'absolute', top: 9, end: 9, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.white, borderRadius: 10, paddingVertical: 5, paddingHorizontal: 9 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, marginTop: 7 },
  num: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  live: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.brandSoft, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 12 },
  float: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.brandSoft, borderRadius: radius.pill, minHeight: 44, paddingHorizontal: 16 },
});
