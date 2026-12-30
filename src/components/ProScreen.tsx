// The Lango Pro page. Says only what is true: what the free plan has, what Pro adds, the price that will
// really be charged, and that paying happens on Stripe's page. Opening the page calls nothing; the server is
// asked only after a tap, or once when the person comes back from the payment page.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, T, fmtDay, tap } from './ui';
import { proCheckout, proConfirm, proPortal, proRefresh, useAccount } from '@/lib/account';
import { FriendlyError } from '@/lib/api';
import { firstWeek } from '@/lib/firstWeek';
import { FREE_LIVE_MIN_PER_DAY, FREE_RECORDINGS_PER_DAY, FREE_RECORDING_MAX_MIN, HAS_YEAR, TRIAL_DAYS, YEAR_MONTH_USD, YEAR_SAVE_PCT, YEAR_USD, priceLabel, type Period } from '@/lib/plan';
import { mistakesIn } from '@/lib/skills';
import { useStore } from '@/lib/store';
import { usePlan } from '@/lib/planState';
import { colors, radius } from '@/lib/theme';
import { ltr } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import { LIVE_LIMIT, LIVE_WHERE } from './LiveCoachCard';

const PRO: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string; note?: string; free?: string }[] = [
  { icon: 'mic', title: 'No daily limit on recordings', text: 'The free plan has {n} recordings a day, up to {m} minutes each.' },
  { icon: 'call', title: 'Rehearsal calls', text: 'Practice an interview or a meeting out loud, as a phone call with an AI partner.' },
  { icon: 'radio', title: 'Live Coach', text: 'It listens to your meetings and work conversations, and turns them into your weekly report.', note: LIVE_WHERE, free: 'The free plan has {l} minutes of Live Coach a day.' },
  { icon: 'videocam', title: 'Lango in your meeting', text: 'On a laptop, turn it on for a meeting. Its small window can stay on top of the call while it listens.' },
];
const FREE = ['{n} recordings a day of up to {m} minutes, with your corrections', '{l} minutes of Live Coach a day', 'Practice of your own mistakes, as often as you like', 'Your records and your progress'];

const WHY: Record<string, string> = {
  record: 'You have made your {n} recordings for today. Come back tomorrow, or record with no daily limit with Pro.',
  call: 'Rehearsal calls are part of Lango Pro. A text rehearsal is free.',
  live: LIVE_LIMIT,
  meeting: 'Lango in your meeting is part of Lango Pro.',
};

function leave(url: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.assign(url);
  else Linking.openURL(url).catch(() => {});
}

export function ProScreen() {
  const { t } = useT();
  const router = useRouter();
  const navigation = useNavigation<any>();
  const { paid, from } = useLocalSearchParams<{ paid?: string; from?: string }>();
  const { account, loaded } = useAccount();
  const { plan, level, daysLeft: left, ready, dateKnown, on } = usePlan();
  // Back from the payment page: the page opens already waiting for the answer (or saying nothing was paid).
  const [busy, setBusy] = useState(() => !!paid && paid !== 'no');
  const [msg, setMsg] = useState<{ text: string; good?: boolean; again?: boolean } | null>(() => (paid === 'no' ? { text: 'No payment was made.' } : null));
  const price = ltr(priceLabel());
  const server = plan.server;
  // The yearly plan is the one picked when the page opens; the button always says what will really be charged.
  const [period, setPeriod] = useState<Period>(HAS_YEAR ? 'year' : 'month');
  const yearly = HAS_YEAR && period === 'year';
  const yearPrice = ltr(priceLabel(YEAR_USD));
  const yearMonth = ltr(priceLabel(YEAR_MONTH_USD));
  // The first week, counted only when the person asked to see it (the note on Home), from what is on the device.
  const { sessions, learning } = useStore();
  const since = plan.firstSeen;
  const week = useMemo(() => (from === 'week' && since != null ? firstWeek(sessions, learning, since, since + TRIAL_DAYS * 86400000, (x) => mistakesIn(x).length) : null), [from, since, sessions, learning]);
  // The moment Pro is activated: the member card comes in once, gently.
  const [pop] = useState(() => new Animated.Value(1));
  const welcomed = !!msg?.good;
  useLayoutEffect(() => {
    if (!welcomed) return;
    tap('success');
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, useNativeDriver: Platform.OS !== 'web', friction: 7, tension: 60 }).start();
  }, [welcomed, pop]);

  // Back from the payment page (which a tap here opened): ask once whether the payment went through.
  const asked = useRef(false);
  useEffect(() => {
    if (!paid || asked.current || !loaded) return;
    asked.current = true;
    // The marker leaves the address without the page being opened again, so what is said below stays on screen
    // and a reload does not ask twice.
    const clear = () => navigation.setParams({ paid: undefined });
    if (paid === 'no') { clear(); return; }
    proConfirm(paid)
      .then((ok) => setMsg(ok ? { text: 'Welcome to Lango Pro. Everything is open.', good: true } : { text: 'Your payment is still being confirmed. Check again in a minute.', again: true }))
      .catch((e) => setMsg({ text: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.', again: true }))
      .finally(() => { setBusy(false); clear(); });
  }, [paid, loaded, navigation]);

  // Coming back from Stripe with the browser's back button can bring this page back as it was left, still
  // waiting. It is not waiting for anything any more.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const shown = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener('pageshow', shown);
    return () => window.removeEventListener('pageshow', shown);
  }, []);

  async function go(what: () => Promise<string>) {
    if (busy) return;
    setMsg(null);
    setBusy(true);
    try {
      leave(await what());
    } catch (e) {
      setMsg({ text: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.' });
      setBusy(false);
    }
  }

  async function again() {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await proRefresh();
      setMsg(ok ? { text: 'Welcome to Lango Pro. Everything is open.', good: true } : { text: 'Your payment is still being confirmed. Check again in a minute.', again: true });
    } catch (e) {
      setMsg({ text: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.', again: true });
    } finally {
      setBusy(false);
    }
  }

  // With the paywall off everything is open to everyone and nobody is a member: the member card is only for a
  // subscription the server confirmed.
  const isPro = on && level === 'pro';
  const status = isPro
    ? (server?.until && dateKnown ? t(server.renews === false ? 'Lango Pro is on until {date}. It will not renew.' : 'Lango Pro is on. It renews on {date}.', { date: fmtDay(server.until) }) : t('Lango Pro is on.'))
    : level === 'trial'
      ? (left === 1 ? t('Your last free day. Everything is open today.') : t('{n} free days left. Everything is open until then.', { n: left }))
      : TRIAL_DAYS > 0 ? t('Your {n} free days are over. You are on the free plan.', { n: TRIAL_DAYS }) : t('You are on the free plan.');

  // With the paywall off there is no Pro to show (someone typed the address).
  if (!on) return <Redirect href="/home" />;

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('Lango Pro')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      <ScrollView contentContainerStyle={styles.page}>
        {!ready ? <View style={{ minHeight: 220 }} /> : isPro ? (
          /* A subscriber's own card: dark and gold, different from everything a free account sees. */
          <Animated.View style={{ opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }}>
            <LinearGradient colors={['#2B3050', colors.ink, '#12141F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, styles.member]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[styles.spark, { backgroundColor: colors.gold }]}><Ionicons name="diamond" size={20} color={colors.ink} /></View>
                <View style={styles.proPill}><T w="extrabold" size={12} color={colors.ink}>PRO</T></View>
              </View>
              <T w="extrabold" size={24} color={colors.white} style={{ marginTop: 14, lineHeight: 31 }} accessibilityRole="header" accessibilityLiveRegion="polite">{t(welcomed ? 'Welcome to Lango Pro. Everything is open.' : 'You are a Pro member')}</T>
              <T size={14} color="rgba(255,255,255,0.85)" style={{ marginTop: 6, lineHeight: 20 }}>{ready ? status : ' '}</T>
              <View style={{ marginTop: 14, gap: 8 }}>
                {PRO.map((p) => (
                  <View key={p.icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name="checkmark-circle" size={18} color={colors.gold} />
                    <T w="semibold" size={14} color={colors.white} style={{ flex: 1 }}>{t(p.title)}</T>
                  </View>
                ))}
              </View>
            </LinearGradient>
          </Animated.View>
        ) : (
          <LinearGradient colors={['#F4477A', colors.brand, '#D61F52']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <View style={styles.spark}><Ionicons name="sparkles" size={22} color={colors.brand} /></View>
            <T w="extrabold" size={24} color={colors.white} style={{ marginTop: 14, lineHeight: 31 }} accessibilityRole="header">{t('Speak with confidence, without limits')}</T>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <T w="extrabold" size={40} color={colors.white} style={{ lineHeight: 46 }}>{yearly ? yearMonth : price}</T>
              <T w="semibold" size={16} color={colors.white} style={{ marginBottom: 7 }}>{t('a month')}</T>
            </View>
            <T size={13} color={colors.white} style={{ marginTop: 4 }}>{yearly ? t('{price} billed once a year', { price: yearPrice }) : t('Cancel any time.')}</T>
          </LinearGradient>
        )}

        {week ? (
          <Card style={{ marginTop: 14 }}>
            <T w="bold" size={17} accessibilityRole="header">{t('Your {n} free days with Lango', { n: TRIAL_DAYS })}</T>
            {week.recordings + week.answers + week.corrections === 0 ? (
              <T size={14} color={colors.inkSoft} style={{ marginTop: 6, lineHeight: 20 }}>{t('You did not record in your free days. One recording of 30 seconds is enough to start.')}</T>
            ) : (
              <>
                <View style={styles.tiles}>
                  <Tile n={String(week.recordings)} label={t('Recordings and conversations')} />
                  {week.minutes ? <Tile n={String(week.minutes)} label={t('Minutes recorded')} /> : null}
                  <Tile n={String(week.corrections)} label={t('Corrections you got')} />
                  {week.answers ? <Tile n={ltr(`${week.right}/${week.answers}`)} label={t('Practice answers right')} /> : null}
                </View>
                <T size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{t('Counted from what is saved on this device.')}</T>
              </>
            )}
          </Card>
        ) : null}

        {isPro ? null : (
          <View style={styles.status} accessibilityLiveRegion="polite">
            <Ionicons name={level === 'trial' ? 'gift' : 'information-circle'} size={18} color={colors.brand} />
            <T w="medium" size={14} style={{ flex: 1, lineHeight: 20 }}>{ready ? status : ' '}</T>
          </View>
        )}
        {!isPro && from && WHY[from] && level === 'free' ? <T size={14} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 21 }}>{t(WHY[from], { n: FREE_RECORDINGS_PER_DAY, m: FREE_RECORDING_MAX_MIN, l: FREE_LIVE_MIN_PER_DAY })}</T> : null}

        {ready && !isPro && HAS_YEAR ? (
          <View accessibilityRole="radiogroup" style={{ marginTop: 16, gap: 8 }}>
            <Pressable onPress={() => { tap(); setPeriod('year'); }} accessibilityRole="radio" accessibilityState={{ selected: yearly }} style={[styles.pick, yearly && styles.picked]}>
              <Ionicons name={yearly ? 'radio-button-on' : 'radio-button-off'} size={20} color={yearly ? colors.brand : colors.inkFaint} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <T w="bold" size={15}>{t('Yearly')}</T>
                  {YEAR_SAVE_PCT > 0 ? <View style={styles.save}><T w="bold" size={11} color={colors.white}>{t('Save {n}%', { n: YEAR_SAVE_PCT })}</T></View> : null}
                </View>
                <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t('{price} billed once a year', { price: yearPrice })}</T>
              </View>
              <T w="bold" size={14} style={{ flexShrink: 0 }}>{t('{price} a month', { price: yearMonth })}</T>
            </Pressable>
            <Pressable onPress={() => { tap(); setPeriod('month'); }} accessibilityRole="radio" accessibilityState={{ selected: !yearly }} style={[styles.pick, !yearly && styles.picked]}>
              <Ionicons name={!yearly ? 'radio-button-on' : 'radio-button-off'} size={20} color={!yearly ? colors.brand : colors.inkFaint} />
              <T w="bold" size={15} style={{ flex: 1 }}>{t('Monthly')}</T>
              <T w="bold" size={14} style={{ flexShrink: 0 }}>{t('{price} a month', { price })}</T>
            </Pressable>
          </View>
        ) : null}

        {msg && !(isPro && msg.good) ? <T w="medium" size={14} color={msg.good ? colors.good : colors.grammar} style={{ marginTop: 16, lineHeight: 20 }} accessibilityLiveRegion="polite">{t(msg.text)}</T> : null}
        {msg?.again ? <Button label={t('Check again')} icon="refresh" variant="secondary" loading={busy} onPress={again} style={{ marginTop: 10 }} /> : null}

        {!ready ? null : isPro ? (
          server?.pro ? <Button label={t('Manage or cancel')} icon="card-outline" variant="secondary" loading={busy && !msg?.again} onPress={() => go(proPortal)} style={{ marginTop: 18 }} /> : null
        ) : account ? (
          <Button label={yearly ? t('Subscribe for {price} a year', { price: yearPrice }) : t('Subscribe for {price} a month', { price })} icon="sparkles" loading={busy && !msg?.again} onPress={() => go(() => proCheckout(period))} style={{ marginTop: 14 }} />
        ) : (
          <>
            <Button label={t('Create an account to subscribe')} icon="person-add" onPress={() => { tap(); router.push({ pathname: '/account', params: { from: 'pro' } }); }} style={{ marginTop: 18 }} />
            <T size={12} color={colors.inkSoft} style={{ marginTop: 8, lineHeight: 18, textAlign: 'center' }}>{t('Pro belongs to your account, so it works on all your devices. Already subscribed? Sign in.')}</T>
          </>
        )}
        {/* What will be charged, said to someone about to pay. A subscriber sees their own terms on Stripe's page. */}
        {isPro ? null : (
          <T size={12} color={colors.inkFaint} style={{ marginTop: 12, lineHeight: 18, textAlign: 'center' }}>
            {yearly ? t('You pay on the secure page of Stripe. Lango never sees your card. {price} is charged once a year until you cancel.', { price: yearPrice }) : t('You pay on the secure page of Stripe. Lango never sees your card. {price} is charged every month until you cancel.', { price })}
          </T>
        )}

        <T w="bold" size={17} style={{ marginTop: 22, marginBottom: 10 }} accessibilityRole="header">{t('What Pro adds')}</T>
        <Card>
          {PRO.map((p, i) => (
            <View key={p.icon} style={[styles.item, i === PRO.length - 1 && { marginBottom: 0 }]}>
              <View style={styles.itemIcon}><Ionicons name={p.icon} size={18} color={colors.brand} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semibold" size={15}>{t(p.title)}</T>
                <T size={13} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 19 }}>{t(p.text, { n: FREE_RECORDINGS_PER_DAY, m: FREE_RECORDING_MAX_MIN, l: FREE_LIVE_MIN_PER_DAY })}{p.note ? ` ${t(p.note)}` : ''}{p.free ? ` ${t(p.free, { l: FREE_LIVE_MIN_PER_DAY })}` : ''}</T>
              </View>
            </View>
          ))}
        </Card>

        <T w="bold" size={17} style={{ marginTop: 22, marginBottom: 10 }} accessibilityRole="header">{t('On the free plan')}</T>
        <Card muted>
          {FREE.map((f, i) => (
            <View key={f} style={{ flexDirection: 'row', gap: 10, marginTop: i ? 8 : 0 }}>
              <Ionicons name="checkmark" size={17} color={colors.good} style={{ marginTop: 2 }} />
              <T size={14} style={{ flex: 1, lineHeight: 20 }}>{t(f, { n: FREE_RECORDINGS_PER_DAY, m: FREE_RECORDING_MAX_MIN, l: FREE_LIVE_MIN_PER_DAY })}</T>
            </View>
          ))}
        </Card>

      </ScrollView>
    </Screen>
  );
}

function Tile({ n, label }: { n: string; label: string }) {
  return (
    <View style={styles.tile}>
      <T w="extrabold" size={24} color={colors.brand}>{n}</T>
      <T size={12} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 16 }}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  member: { borderWidth: 1, borderColor: 'rgba(245,180,0,0.55)' },
  proPill: { backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: colors.line, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 12, backgroundColor: colors.white },
  picked: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  save: { backgroundColor: colors.good, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  tile: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 12 },
  page: { padding: 20, paddingBottom: 40, width: '100%', maxWidth: 560, alignSelf: 'center' },
  hero: { borderRadius: radius.lg, padding: 20 },
  spark: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brandSoft, borderRadius: radius.md, padding: 12, marginTop: 14 },
  item: { flexDirection: 'row', gap: 12, marginBottom: 14 },
  itemIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
