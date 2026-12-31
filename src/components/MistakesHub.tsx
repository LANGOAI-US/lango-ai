// Practice your mistakes. The practice is right here: the learner is met by their mirror (their own cartoon) and the
// card of one real sentence of theirs to say better today, played in place (src/components/MistakeCard.tsx), with the
// two other mistakes of this week behind it. A big count of mistakes is not what greets them, and no tap leads away
// from the cards before they have practised (the owner's decision, 30 December 2026).
// The whole truth is one tap under it, as a report (the owner's decision, 30 December 2026: never hide the count,
// never open with it): how often each kind of mistake came up in the learner's own recordings, drawn as
// one slim bar and one chip for each kind (colour and icon), with the first card right under them: the kinds narrow the cards, they are never a step before them. A lesson is the existing practice of a target (say it,
// get it checked, repeat on other days); points and mastery follow the same evidence as everywhere else.
// Everything is counted from the saved learning profile. Nothing is called here and no recording opens.
// The page arrives with a short motion, once; with reduced motion on, everything is simply there.
// With nothing to practise yet the mirror offers a talk, which finds mistakes to practise.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T, tap } from './ui';
import { SkillRow } from './SkillCard';
import { FadeIn } from './FadeIn';
import { useMirrorDay } from '@/lib/useMirrorDay';
import { MirrorBuddy } from './MirrorBuddy';
import { MistakeCard, type CardStage } from './MistakeCard';
import { useCelebration } from './Celebration';
import { growth } from '@/lib/mirrorDay';
import { stopClip } from '@/lib/clips';
import { stopSpeaking } from '@/lib/voice';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { priority, statusOf } from '@/lib/skills';
import { scoreOf } from '@/lib/score';
import { PointsPill } from './LevelChip';
import { categoryName, skillTitle } from '@/lib/skillText';
import { colors, radius, shadow } from '@/lib/theme';
import { dirIcon, isRTL } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import { useMirrorIntro } from '@/lib/mirrorIntro';
import type { Skill, SkillCategory } from '@/lib/types';
import { DEFAULT_LOOK, VOICES, mirrorOf } from '@/lib/scenarios';

// The drawing loads after the page, as its own file, so the page itself stays light.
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

/** The learner's mirror, small, with what it says next to it. Still (no animation): it is company, not a call. */
function MirrorSays({ text, size = 72, children }: { text: string; size?: number; children?: React.ReactNode }) {
  // Here, not in the page: when the drawing arrives only this redraws.
  const face = useFace();
  const { profile } = useStore();
  const mirror = useMemo(() => mirrorOf(profile?.mirror), [profile?.mirror]);
  const gender = mirror?.gender || VOICES.find((v) => v.key === (mirror?.voice || 'maya'))?.gender || 'female';
  const look = face ? face.fullLook({ ...DEFAULT_LOOK, ...(mirror ? null : { hair: gender === 'female' ? 'long' : 'short' }), ...(mirror?.look || null), mood: 'friendly' }, profile?.name || '', gender) : null;
  const room = face && look ? face.ROOM[look.outfit] : (['#FCE7A8', '#F4B95F'] as [string, string]);
  return (
    <View style={styles.says}>
      <LinearGradient colors={room} style={[styles.saysFace, { width: size, height: size * 1.12 }]}>
        {face && look ? <face.CallCharacter look={look} gender={gender} size={size} reduced /> : null}
        <View style={styles.ai}><T w="bold" size={9} color={colors.white}>AI</T></View>
      </LinearGradient>
      <View style={styles.saysBubble}>
        <T w="semibold" size={15} style={{ lineHeight: 21 }}>{text}</T>
        {children}
      </View>
    </View>
  );
}

type Group = { category: SkillCategory; times: number; skills: Skill[] };

// One colour and one icon for each kind, so they can be told apart at a glance (the name is always there too).
// `text`: what is written or drawn on a colour too light for white or coloured words.
const KIND: Record<SkillCategory, { color: string; soft: string; icon: keyof typeof Ionicons.glyphMap; text?: string }> = {
  filler: { color: colors.filler, soft: colors.fillerSoft, icon: 'chatbubble-ellipses', text: colors.ink },
  tense: { color: '#1C74C9', soft: '#E3F0FC', icon: 'time' },
  preposition: { color: '#0B8481', soft: '#DFF3F2', icon: 'navigate' },
  agreement: { color: '#D32F32', soft: '#FDE8E8', icon: 'link' },
  article: { color: '#8A5A44', soft: '#F3EAE6', icon: 'text' },
  structure: { color: '#47606B', soft: '#E8EEF0', icon: 'git-merge' },
  vocabulary: { color: '#16894A', soft: '#E2F5EA', icon: 'book' },
  expression: { color: '#B01E63', soft: '#FBE6F0', icon: 'sparkles' },
  clarity: { color: '#00798A', soft: '#DEF3F6', icon: 'eye' },
  other: { color: '#5E6480', soft: '#ECEDF3', icon: 'construct' },
};
/** Dark enough to read as small text on the soft red. */
const BAD_TEXT = '#A8201F';
const kindOf = (c: SkillCategory) => KIND[c] || KIND.other;

export default function MistakesHub() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { learning, profile } = useStore();
  const hasMirror = !!mirrorOf(profile?.mirror);
  // On a short phone the first card's start button must stay on the first screen: the mirror is left out there.
  const { target } = usePracticeLanguage();
  const [now] = useState(() => Date.now());
  const score = useMemo(() => scoreOf(learning, statusOf, target), [learning, target]);
  // Still to learn, grouped by kind, the most frequent kind first.
  const groups = useMemo(() => {
    const by = new Map<SkillCategory, Group>();
    for (const s of learning?.skills || []) {
      if (s.target !== target || statusOf(s) === 'mastered') continue;
      const g = by.get(s.category) || { category: s.category, times: 0, skills: [] };
      g.times += s.count || 0;
      g.skills.push(s);
      by.set(s.category, g);
    }
    const list = [...by.values()].sort((a, b) => b.times - a.times);
    for (const g of list) g.skills.sort((a, b) => priority(b, now) - priority(a, now));
    return list;
  }, [learning, target, now]);
  // Every mistake still to learn, the one that matters most first, whatever its kind. Filler words come last,
  // as everywhere else: they are practised differently and have no card to flip.
  const all = useMemo(() => groups.flatMap((g) => g.skills).sort((x, y) => Number(x.category === 'filler') - Number(y.category === 'filler') || priority(y, now) - priority(x, now)), [groups, now]);
  // null: every kind. The kinds are a way to narrow the list, never a step before the first card.
  const [picked, setPicked] = useState<SkillCategory | null>(null);
  const open = groups.find((g) => g.category === picked) || null;
  const list = open ? open.skills : all;
  const total = groups.reduce((a, g) => a + g.times, 0);
  const first = list[0];
  // What the learner said, for the front of the first card: their own words, never a made-up sentence.
  const said = first?.examples.find((e) => e.fix)?.quote || first?.examples[0]?.quote || '';
  // Only a mistake with a right version has a card that flips: the hint is not shown for anything else.
  const flips = !!first && first.category !== 'filler' && first.examples.some((e) => e.fix);
  // A session is at most 9 cards (this one and 8 more), and the card says so: the count is one the learner can reach.
  const MAX_MORE = 8;
  const cards = Math.min(list.length, MAX_MORE + 1);
  // On a small phone the top is kept tight, so the whole front of the card is on the first screen.
  const { width, height } = useWindowDimensions();
  const narrow = width < 350;
  const short = height < 620;
  const roomForMirror = height >= 700;
  const day = useMirrorDay();
  const reduced = useReducedMotion();
  // The cards of this visit: today's sentence first, then the other mistakes of the week. The list is kept as it
  // was when the page opened, so a card that was just practised does not move the others around under the learner.
  const [deck, setDeck] = useState<string[] | null>(null);
  const opening = useMemo(() => { const i = day.today?.index ?? 0; return day.focus.slice(i).concat(day.focus.slice(0, i)).map((s) => s.id); }, [day]);
  if (!deck && opening.length) setDeck(opening);
  const [at, setAt] = useState(0);
  const deckCards = useMemo(() => {
    const by = new Map((learning?.skills || []).map((s) => [s.id, s]));
    return (deck || opening).map((id) => by.get(id)).filter((s): s is Skill => !!s);
  }, [learning, deck, opening]);
  const cur = deckCards[Math.min(at, deckCards.length - 1)];
  const example = cur?.examples.find((e) => e.fix && e.quote);
  const hasCard = !!cur && !!example;
  const [micOn, setMicOn] = useState(false);
  const cardMic = useCallback((on: boolean) => setMicOn(on), []);
  // The mirror talks along with the card: what it says follows where the learner is on it.
  const [stage, setStage] = useState<CardStage>('said');
  const { celebrate, shake, overlay } = useCelebration(score);
  const scroller = useRef<React.ElementRef<typeof ScrollView>>(null);
  useEffect(() => () => { stopClip(); stopSpeaking(); }, []);
  // Another card of the week, in place. Never while the mic is on.
  const show = (k: number) => { if (micOn) return; tap(); stopClip(); stopSpeaking(); setAt(k); scroller.current?.scrollTo({ y: 0, animated: !reduced }); };
  // The mirror grows with every mistake said right at least once (never by itself). When that happens on this
  // visit, it says so.
  const mirrorGrowth = growth(day.saidRight);
  // The stage before this card's answer: kept up to date until an answer is being checked, so "I just grew" is said
  // only for the answer that really did it.
  const [stageBefore, setStageBefore] = useState(mirrorGrowth.stage);
  if (stage !== 'fixed' && stage !== 'checking' && stageBefore !== mirrorGrowth.stage) setStageBefore(mirrorGrowth.stage);
  const left = mirrorGrowth.need - mirrorGrowth.have;
  // The mirror introduces itself once, then stays quiet: it only speaks when a mistake is fixed. The date the
  // sentence was said is on the card itself.
  const intro = useMirrorIntro();
  // Flipping the card is an answer too: the introduction does not stay over the practice.
  const introSeen = intro.seen, introDone = intro.done;
  useEffect(() => { if (stage !== 'said' && introSeen === false) introDone(); }, [stage, introSeen, introDone]);
  const mirrorSays = stage === 'fixed' ? t(mirrorGrowth.stage > stageBefore ? 'Yes! You fixed it. I just grew.' : 'Yes! You fixed it.') : '';
  // The report is closed until it is asked for, unless there is no sentence to open with (only filler words).
  const [asked, setAsked] = useState(false);
  const report = asked || !hasCard;
  // The bar of kinds grows once from its start, when the report opens. Picking a kind gives the cards a small pop.
  const [grown] = useState(() => new Animated.Value(0));
  const [picks, setPicks] = useState(0);
  useEffect(() => {
    if (reduced) { grown.setValue(1); return; }
    const a = Animated.timing(grown, { toValue: 1, duration: 620, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    a.start();
    return () => a.stop();
  }, [grown, reduced]);
  const rise = reduced ? 0 : 10;
  const start = (from = 0) => {
    tap();
    const rest = list.slice(from + 1).concat(list.slice(0, from)).slice(0, MAX_MORE);
    router.push({ pathname: '/skill', params: { id: list[from].id, ...(rest.length ? { queue: rest.map((q) => q.id).join('|'), of: String(rest.length + 1) } : null) } });
  };

  // Filler words are practised by talking: the pause challenge. It is offered with the practice, never inside the report.
  const pause = (
    <>
              {groups.some((g) => g.category === 'filler') ? (
                <Pressable onPress={() => { tap(); router.push('/pause'); }} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.pause, { opacity: pressed ? 0.9 : 1 }]}>
                  <View style={[styles.dot, { width: 40, height: 40, borderRadius: 14, backgroundColor: KIND.filler.color }]}><Ionicons name="pause" size={20} color={colors.ink} /></View>
                  <View style={{ flex: 1 }}>
                    <T w="bold" size={15}>{t('Pause challenge')}</T>
                    <T size={13} color={colors.inkSoft}>{t('Answer your mirror for 30 seconds without filler words.')}</T>
                  </View>
                  <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
                </Pressable>
              ) : null}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView ref={scroller} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.head, { paddingTop: insets.top + (short ? 8 : 12) }, short && { paddingBottom: 12 }, { backgroundColor: colors.brand }]}>
          <View style={styles.inner}>
            {/* One row for the way back and the title: the card under it is what the page is for. */}
            <View style={styles.top}>
              <Pressable onPress={() => { tap(); if (router.canGoBack()) router.back(); else router.replace('/learn'); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.back}>
                <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.white} />
              </Pressable>
              <T w="extrabold" size={narrow ? 18 : 22} color={colors.white} style={{ flex: 1, lineHeight: narrow ? 24 : 29 }} accessibilityRole="header">{t('Practice your mistakes')}</T>
            </View>
            <PointsPill score={score} target={target} tone="onColor" full style={styles.points} />
          </View>
        </View>

        <View style={[styles.inner, { padding: 20, paddingTop: short ? 8 : 14 }]}>
          {!first ? (
            <View style={styles.card}>
              <T w="semibold" size={16} style={{ textAlign: 'center' }}>{t('No mistakes to practise yet')}</T>
              {/* The mirror offers a talk: the call finds what to practise, as any recording does. */}
              <View style={{ marginTop: 14 }}>
                <MirrorSays size={84} text={t('Talk with me for a few minutes and I will find what to practise.')} />
              </View>
              <Button label={t(hasMirror ? 'Talk with my mirror' : 'Make my mirror')} icon={hasMirror ? 'call' : 'happy'} onPress={() => { tap(); router.push(hasMirror ? { pathname: '/call', params: { scene: 'mirror' } } : '/mirror'); }} style={{ marginTop: 16 }} />
              <Button label={t('Record a practice')} icon="mic" variant="secondary" onPress={() => router.push('/practice')} style={{ marginTop: 8 }} />
              <T size={12} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 10 }}>
                {t('Record a conversation or turn on your Live Coach. The mistakes Lango finds in what you say appear here, counted by kind.')}
              </T>
            </View>
          ) : (
            <>
              {hasCard ? (
                <>
                  {/* First: the mirror and the card itself, with one sentence the learner really said. Every step of it is a tap. */}
                  {intro.seen === false ? (
                    <View style={[styles.say, styles.intro]}>
                      <T w="bold" size={14}>{t("I'm your mirror.")}</T>
                      <T size={13} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 19 }}>{t('I bring back one sentence you really said, so you can say it better.')}</T>
                      <Pressable onPress={() => { tap(); intro.done(); }} accessibilityRole="button" hitSlop={8} style={styles.introGo}>
                        <T w="bold" size={13} color={colors.white}>{t('Got it')}</T>
                      </Pressable>
                      <View style={styles.sayTail} />
                    </View>
                  ) : mirrorSays ? (
                    <View style={[styles.say, short && { minHeight: 46, paddingVertical: 5 }]} accessibilityLiveRegion="polite">
                      <FadeIn rise={reduced ? 0 : 4}>
                        <T w="semibold" size={13} style={{ textAlign: 'center' }}>{mirrorSays}</T>
                      </FadeIn>
                      <View style={styles.sayTail} />
                    </View>
                  ) : null}
                  <Animated.View style={{ transform: [{ translateX: shake }] }}>
                    <MistakeCard key={cur.id} skill={cur} example={example} now={now} inDeck queueNext={at < deckCards.length - 1 ? () => show(at + 1) : undefined} onRight={() => celebrate()} onMic={cardMic} onStage={setStage} mirrorStage={mirrorGrowth.stage} />
                  </Animated.View>
                  {deckCards.length > 1 ? (
                    <View style={styles.dots} accessible accessibilityLabel={t('Card {i} of {n}', { i: at + 1, n: deckCards.length })}>
                      {deckCards.map((s, k) => <View key={s.id} style={[styles.dotStep, k === at && styles.dotNow]} />)}
                    </View>
                  ) : null}

                  {/* The few to work on this week, never the whole list. A tap brings that card up here. */}
                  <FadeIn delay={120} rise={rise} style={{ marginTop: 22 }}>
                    <T w="bold" size={16}>{t('Your focus this week')}</T>
                    {all.length > deckCards.length ? <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{t('Only these for now. The rest can wait.')}</T> : null}
                  </FadeIn>
                  <View style={{ marginTop: 10, opacity: micOn ? 0.5 : 1 }}>
                    {deckCards.map((s, k) => <FadeIn key={s.id} delay={180 + k * 60} rise={rise}><SkillRow skill={s} now={now} onPress={() => show(k)} /></FadeIn>)}
                  </View>
                  {/* Only when it is true: counted from answers that were really said right, over all the learner's mistakes. */}
                  {day.rightThisWeek ? (
                    <View style={styles.won}>
                      <Ionicons name="checkmark-circle" size={18} color={colors.good} />
                      <T w="semibold" size={13} style={{ flex: 1 }}>{day.rightThisWeek === 1 ? t('This week you said 1 of your mistakes the right way.') : t('This week you said {n} of your mistakes the right way.', { n: day.rightThisWeek })}</T>
                    </View>
                  ) : null}

                  {pause}

                  {/* What fixing them gives: the mirror grows, and the mistakes no longer made are kept in the museum. Real counts only. */}
                  <Pressable onPress={() => { tap(); router.push('/museum'); }} accessibilityRole="button" accessibilityLabel={`${t('Your mirror grows with you')}. ${mirrorGrowth.stage ? `${t('Stage {n}', { n: mirrorGrowth.stage })}. ` : ''}${t('Museum of old mistakes')}`} style={({ pressed }) => [styles.card, styles.grow, { opacity: pressed ? 0.9 : 1 }]}>
                    <MirrorBuddy size={Math.min(76, 48 + mirrorGrowth.stage * 5)} stage={mirrorGrowth.stage} still ring="#FFE29A" />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T w="bold" size={15}>{t('Your mirror grows with you')}</T>
                      {day.saidRight ? (
                        <T size={12} color={colors.inkSoft} style={{ marginTop: 1 }}>{t('Stage {n}', { n: mirrorGrowth.stage })} · {day.saidRight === 1 ? t('1 mistake said right') : t('{n} mistakes said right', { n: day.saidRight })}</T>
                      ) : (
                        <T size={12} color={colors.inkSoft} style={{ marginTop: 1 }}>{t('Say one of your mistakes right and your mirror starts to grow.')}</T>
                      )}
                      <View style={styles.growBar}><View style={[styles.growFill, { width: `${Math.round((mirrorGrowth.have / mirrorGrowth.need) * 100)}%` }]} /></View>
                      <T size={12} color={colors.inkSoft}>{left === 1 ? t('1 more to the next stage') : t('{n} more to the next stage', { n: left })}</T>
                      <View style={styles.museum}>
                        <Ionicons name="ribbon" size={14} color={colors.brand} />
                        <T w="semibold" size={13} color={colors.brand} style={{ flexShrink: 1 }}>{t('Museum of old mistakes')}{day.mastered ? ` · ${day.mastered}` : ''}</T>
                        <Ionicons name={dirIcon('chevron-forward')} size={14} color={colors.brand} />
                      </View>
                    </View>
                  </Pressable>

                  {/* After the practice: how the mistakes are spread, as one bar. The whole truth, every mistake counted, is one tap away. */}
                  <Pressable onPress={() => { tap(); setAsked((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: asked }} aria-expanded={asked} style={({ pressed }) => [styles.reportRow, { opacity: pressed ? 0.85 : 1 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <T w="bold" size={16}>{t('Your most frequent mistakes')}</T>
                        <T size={12} color={colors.inkSoft}>{t('The full report, counted from your recordings.')}</T>
                      </View>
                      <Ionicons name={asked ? 'chevron-up' : 'chevron-down'} size={18} color={colors.inkSoft} />
                    </View>
                    <Animated.View style={[styles.bar, { transformOrigin: isRTL() ? 'right' : 'left', transform: [{ scaleX: grown }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {groups.map((g) => <View key={g.category} style={{ flexGrow: Math.max(g.times, total * 0.04), flexBasis: 0, backgroundColor: kindOf(g.category).color, opacity: open && open.category !== g.category ? 0.3 : 1 }} />)}
              </Animated.View>
                  </Pressable>
                </>
              ) : null}

              {report ? (
              <FadeIn rise={hasCard ? rise : 0} style={hasCard ? { marginTop: 14 } : undefined}>
              {/* The numbers, small: one bar split by kind, and one chip for each kind that also narrows the cards. */}
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <T w="bold" size={hasCard ? 14 : 16} style={{ flexShrink: 1 }}>{t(hasCard ? 'All my mistakes' : 'Your most frequent mistakes')}</T>
                <T size={12} color={colors.inkSoft}>{total === 1 ? t('1 time') : t('{n} times', { n: total })}</T>
              </View>
              {hasCard ? null : (
              <Animated.View style={[styles.bar, { transformOrigin: isRTL() ? 'right' : 'left', transform: [{ scaleX: grown }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {groups.map((g) => <View key={g.category} style={{ flexGrow: Math.max(g.times, total * 0.04), flexBasis: 0, backgroundColor: kindOf(g.category).color, opacity: open && open.category !== g.category ? 0.3 : 1 }} />)}
              </Animated.View>
              )}
              {/* One row that slides sideways: every kind is a swipe away and the card under it never moves down. */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chips}>
                {(groups.length > 1 ? [null, ...groups] : groups).map((g) => {
                  const on = groups.length === 1 || (g?.category ?? null) === (open?.category ?? null);
                  const look = g ? kindOf(g.category) : null;
                  const share = g && total ? Math.round((g.times / total) * 100) : 100;
                  const times = g ? (g.times === 1 ? t('1 time') : t('{n} times', { n: g.times })) : '';
                  return (
                    <Pressable key={g?.category ?? 'all'} onPress={() => { tap(); setPicked(g?.category ?? null); setPicks((n) => n + 1); }} accessibilityRole="button" accessibilityState={{ selected: on }} aria-pressed={on} accessibilityLabel={g ? `${categoryName(g.category)}: ${times}, ${share}%` : t('All')} style={[styles.chip, on && { borderColor: look?.color ?? colors.brand, backgroundColor: look?.soft ?? colors.brandSoft }]}>
                      {look ? <View style={[styles.dot, { backgroundColor: look.color }]}><Ionicons name={look.icon} size={12} color={look.text || colors.white} /></View> : null}
                      <T w="semibold" size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{g ? categoryName(g.category) : t('All')}</T>
                      {g ? <T size={12} color={colors.inkSoft}>{times} · {share}%</T> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>

              {day.mastered ? <T size={13} color={colors.inkSoft} style={{ marginTop: 10 }}>{t('Mistakes you no longer make: {n}', { n: day.mastered })}</T> : null}

              {/* Without a card of the learner's own (only filler words): the mirror keeps them company by the first one (on phones tall enough for both). */}
              {!hasCard && roomForMirror ? (
                <View style={{ marginTop: 14 }}>
                  <MirrorSays size={56} text={t("Let's practise this together.")} />
                </View>
              ) : null}

              {/* Then the first card comes right under them: one tap and the practice has begun. */}
              {hasCard ? null : (
              <Pressable onPress={() => start(0)} accessibilityRole="button" accessibilityLabel={`${t('Start practising')}. ${said ? `${said}. ` : ''}${cards === 1 ? t('1 card') : t('{n} cards', { n: cards })}`} style={({ pressed }) => [styles.card, styles.hero, { marginTop: 14, transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  {said ? <View style={styles.tag}><T w="bold" size={11} color={BAD_TEXT}>{t('YOU SAID')}</T></View> : <View />}
                  <T size={12} color={colors.inkSoft}>{cards === 1 ? t('1 card') : t('{n} cards', { n: cards })}</T>
                </View>
                <T w="bold" size={21} numberOfLines={2} style={{ marginTop: 10, lineHeight: 29 }} content>{said || skillTitle(first)}</T>
                {flips ? <T size={13} color={colors.inkSoft} numberOfLines={1} style={{ marginTop: 4 }}>{t('Flip the card to see the right way.')}</T> : null}
                <View style={styles.go}>
                  <Ionicons name="play" size={18} color={colors.white} />
                  <T w="bold" size={16} color={colors.white}>{t('Start practising')}</T>
                </View>
              </Pressable>
              )}


              {hasCard ? null : pause}

              <View style={{ marginTop: 14 }}>
                {/* Without the mirror's sentence the first one is the card above. The rows come in one after the other. */}
                {list.slice(hasCard ? 0 : 1, 13).map((s, k) => <FadeIn key={`${picked ?? 'all'}-${s.id}`} delay={(picks ? 0 : 160) + Math.min(k, 6) * 40} rise={rise}><SkillRow skill={s} now={now} onPress={() => start(k + (hasCard ? 0 : 1))} /></FadeIn>)}
              </View>
              </FadeIn>
              ) : null}

            </>
          )}
        </View>
      </ScrollView>
      {overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  head: { paddingHorizontal: 20, paddingBottom: 16, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  points: { alignSelf: 'flex-start', marginTop: 10 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, ...shadow },
  hero: { padding: 16, borderWidth: 2, borderColor: colors.brandSoft },
  tag: { backgroundColor: colors.grammarSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  go: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, height: 52, borderRadius: radius.md, backgroundColor: colors.brand },
  chipRow: { marginHorizontal: -20, marginTop: 8, flexGrow: 0 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 20 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0, minHeight: 44, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 2, borderColor: 'transparent' },
  grow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16 },
  growBar: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden', marginTop: 8, marginBottom: 4 },
  growFill: { height: 8, borderRadius: 4, backgroundColor: '#F5B301' },
  museum: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, marginTop: 4 },
  won: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.goodSoft },
  reportRow: { marginTop: 22, padding: 14, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  // What the mirror says, right over its face on the card.
  say: { alignSelf: 'center', maxWidth: 300, minHeight: 54, justifyContent: 'center', backgroundColor: colors.card, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 9, marginBottom: 6, ...shadow },
  intro: { maxWidth: 340, alignSelf: 'stretch', marginHorizontal: 4, paddingVertical: 12 },
  introGo: { alignSelf: 'flex-end', marginTop: 8, minHeight: 36, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  sayTail: { position: 'absolute', bottom: -5, left: '50%', marginLeft: -6, width: 12, height: 12, borderRadius: 3, backgroundColor: colors.card, transform: [{ rotate: '45deg' }] },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 16 },
  dotStep: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.line },
  dotNow: { width: 22, backgroundColor: colors.brand },
  bar: { flexDirection: 'row', gap: 3, height: 12, borderRadius: 6, overflow: 'hidden', marginTop: 10 },
  says: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  saysFace: { borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  saysBubble: { flex: 1, backgroundColor: colors.brandSoft, borderRadius: radius.lg, borderBottomStartRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  ai: { position: 'absolute', top: 5, left: 5, backgroundColor: 'rgba(14,15,26,0.6)', borderRadius: 6, paddingHorizontal: 4, paddingVertical: 1 },
  pause: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  dot: { width: 22, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
