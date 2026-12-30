import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requireOptionalNativeModule, useEvent } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { T, tap } from '@/components/ui';
import { shareUrl, tourUrl } from '@/lib/share';
import { TOUR_CAPTIONS, captionAt } from '@/lib/tourCaptions';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { flushSync } from '@/lib/flushSync';

const SEEN_KEY = 'lango:tourSeen';

/** True the first time Lango opens on this device; remembers that it asked. */
export async function firstTourDue(): Promise<boolean> {
  try {
    if (await AsyncStorage.getItem(SEEN_KEY)) return false;
    await AsyncStorage.setItem(SEEN_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

type VideoModule = typeof import('expo-video');
let videoModule: VideoModule | null | undefined;
/** The video player, or null on app builds made before it was added. */
function video(): VideoModule | null {
  if (videoModule !== undefined) return videoModule;
  try {
    const ok = Platform.OS === 'web' || !!requireOptionalNativeModule('ExpoVideo');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    videoModule = ok ? (require('expo-video') as VideoModule) : null;
  } catch {
    videoModule = null;
  }
  return videoModule;
}

/** The one minute tour in a popup: play or pause, captions in the app language, and Skip in the corner. */
export function TourPopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useT();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // A phone held sideways has very little height: it gets the wide video, a smaller frame and no
  // second button, and the dialog can be scrolled, so Skip and Play are always within reach.
  const short = height < 480;
  // Phones get the tall version of the video, wider screens (and phones on their side) the wide one.
  const tall = width < 700 && !short;
  const ratio = tall ? 9 / 16 : 16 / 9;
  let w = tall ? Math.min(width - 32, 440) : Math.min(width - 64, 960);
  let h = w / ratio;
  // Leave clear space above and below, so the dialog never runs into the page or the notch.
  // The video is never given less than 120 px of height, whatever the screen.
  const room = Math.max(120, Math.min(height - insets.top - insets.bottom - (short ? 200 : 358), height * 0.6));
  if (h > room) { h = room; w = h * ratio; }
  // On a short phone the tall video gets narrow; the card keeps a readable width around it.
  const cardW = Math.max(w + 24, Math.min(width - 32, 360));
  // Narrow cards (320 px phones) get tighter buttons so long words in other languages still fit.
  const compact = cardW < 330;
  const pad = short ? 8 : 20;
  const base = shareUrl();
  const file = tall ? 'lango-intro-vertical' : 'lango-intro';
  const VideoArea = video() ? PlayerArea : FallbackArea;
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) return shown.setValue(0);
    Animated.timing(shown, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [visible, shown]);

  // A phone held upright gets the tall video on the whole screen, like a story: the biggest picture the
  // screen allows, with the controls around it. Laptops, tablets and phones on their side keep the card.
  // The layout is chosen once, when the tour opens: turning the phone while it plays keeps the same
  // player (and what has been watched) instead of swapping to the card and downloading the video again.
  const [storyLocked, setStoryLocked] = useState<boolean | null>(null);
  if (visible && storyLocked === null) setStoryLocked(tall && !!video());
  if (!visible && storyLocked !== null) setStoryLocked(null);
  if (storyLocked ?? (tall && !!video())) {
    return (
      <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown }]} accessibilityViewIsModal>
          {visible ? <StoryTour uri={`${base}/${file}.mp4`} poster={`${base}/${file}.jpg`} onClose={onClose} /> : null}
        </Animated.View>
      </Modal>
    );
  }

  return (
    // Only the backdrop fades. The card is solid from its first frame, so the page behind never
    // shows through it while it opens.
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: shown }]} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.frame, { paddingTop: insets.top + pad, paddingBottom: insets.bottom + pad }]} bounces={false} showsVerticalScrollIndicator={false}>
        <Animated.View style={[styles.card, { width: cardW, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]} accessibilityViewIsModal>
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <T w="bold" size={compact ? 15 : 17} numberOfLines={compact ? 3 : 2}>{t('Lango AI in one minute')}</T>
              {height >= 640 ? <T size={12} color={colors.inkSoft} numberOfLines={2}>{t('How Lango turns your conversations into lessons')}</T> : null}
            </View>
            <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('Skip')}>
              <T w="semibold" size={14}>{t('Skip')}</T>
              <Ionicons name="close" size={18} color={colors.ink} />
            </Pressable>
          </View>
          {visible ? <VideoArea uri={`${base}/${file}.mp4`} poster={`${base}/${file}.jpg`} w={w} h={h} wide={cardW - 24} short={short} compact={compact} /> : null}
          {short ? null : (
            <Pressable onPress={onClose} style={styles.start} accessibilityRole="button">
              <T w="semibold" size={15} color={colors.white}>{t('Start using Lango')}</T>
            </Pressable>
          )}
        </Animated.View>
      </ScrollView>
    </Modal>
  );
}

type AreaProps = { uri: string; poster: string; w: number; h: number; wide: number; short: boolean; compact: boolean };

/**
 * The tour's player, shared by the card and the full-screen story: play, pause, stop, captions and
 * errors. `onProgress` gets how far the video is (0 to 1) four times a second while it plays; it is
 * meant for an Animated value, so the progress bar moves without redrawing the screen.
 */
function useTourPlayer(uri: string, onProgress?: (fraction: number) => void) {
  const { useVideoPlayer } = video()!;
  const progressRef = useRef(onProgress);
  useEffect(() => { progressRef.current = onProgress; }, [onProgress]);
  // The player starts empty: the video (several MB) is only fetched once Play is tapped, so opening the
  // popup on first launch never competes with the app itself for a phone's data and processor.
  const player = useVideoPlayer(null, (p) => { p.loop = false; });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Captions: the line being spoken, in the app language. The time is read four times a second, only
  // while the video plays, and the page only redraws when the line changes (about twelve times in the
  // whole video). The timer is ours, so it stops with a pause and when the popup closes. (The player's
  // own time events keep a timer running in the browser after the popup is gone.)
  const [cue, setCue] = useState(-1);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => {
      setCue(captionAt(player.currentTime));
      const d = player.duration;
      if (d > 0) progressRef.current?.(Math.min(1, player.currentTime / d));
    }, 250);
    return () => clearInterval(id);
  }, [isPlaying, player]);
  useEffect(() => {
    const end = player.addListener('playToEnd', () => { setEnded(true); setCue(-1); progressRef.current?.(1); });
    // No connection: say so, and let Play fetch the video again.
    const state = player.addListener('statusChange', (e) => {
      if (e.status !== 'error') return;
      setFailed(true);
      setLoaded(false);
      setStarted(false);
      setCue(-1);
    });
    return () => { end.remove(); state.remove(); };
  }, [player]);

  const toggle = () => {
    tap();
    if (isPlaying) return player.pause();
    setFailed(false);
    if (!loaded) {
      // Point the player at the video, put the video view on the page, then start it, all inside the
      // tap: browsers only allow a video with sound to start from the tap itself.
      if (Platform.OS === 'web') {
        player.replace({ uri });
        flushSync(() => { setLoaded(true); setStarted(true); });
        player.play();
      } else {
        setLoaded(true);
        setStarted(true);
        player.replaceAsync({ uri }).then(() => player.play()).catch(() => {});
      }
      return;
    }
    setStarted(true);
    if (ended) { setEnded(false); player.replay(); return player.play(); }
    player.play();
  };

  const stop = () => {
    tap();
    player.pause();
    player.seekBy(-player.currentTime);
    setStarted(false);
    setEnded(false);
    setCue(-1);
    progressRef.current?.(0);
  };

  return { player, isPlaying, status, started, ended, loaded, cue, failed, toggle, stop };
}

function PlayerArea({ uri, poster, w, h, wide, short, compact }: AreaProps) {
  const { t } = useT();
  const { VideoView } = video()!;
  const { player, isPlaying, status, started, ended, loaded, cue, failed, toggle, stop } = useTourPlayer(uri);
  const [captions, setCaptions] = useState(true);

  return (
    <View style={{ alignItems: 'center' }}>
      <Pressable onPress={toggle} style={[styles.video, { width: w, height: h }]} accessibilityRole="button" accessibilityLabel={t(isPlaying ? 'Pause' : 'Play')}>
        {loaded ? <VideoView player={player} style={{ width: w, height: h }} contentFit="contain" nativeControls={false} pointerEvents="none" /> : null}
        {!started ? <Image source={{ uri: poster }} style={[StyleSheet.absoluteFill, { width: w, height: h }]} resizeMode="contain" /> : null}
        {!isPlaying ? (
          <View style={styles.bigPlay} pointerEvents="none">
            {started && status === 'loading' ? <ActivityIndicator color={colors.white} size="large" /> : <Ionicons name={ended ? 'refresh' : 'play'} size={40} color={colors.white} style={ended ? null : { marginStart: 4 }} />}
          </View>
        ) : null}
      </Pressable>
      {captions ? (
        <View style={[styles.caption, { width: wide }, short && { height: 44, paddingTop: 2 }]} accessibilityLiveRegion="polite">
          <T size={13} color={cue >= 0 && started ? colors.ink : colors.inkFaint} numberOfLines={short ? 2 : 4} style={{ textAlign: 'center', lineHeight: 18 }}>
            {failed ? t('The video could not load. Check your connection and tap Play again.') : cue >= 0 && started ? t(TOUR_CAPTIONS[cue].body) : started ? '' : t('Captions are on, in your language.')}
          </T>
        </View>
      ) : null}
      <View style={[styles.controls, compact && { gap: 6 }]}>
        <Pressable onPress={toggle} style={[styles.ctrlBtn, compact && styles.tight]} accessibilityRole="button" accessibilityLabel={t(isPlaying ? 'Pause' : 'Play')}>
          <Ionicons name={isPlaying ? 'pause' : ended ? 'refresh' : 'play'} size={18} color={colors.brand} />
          <T w="semibold" size={14} color={colors.brand} numberOfLines={1} style={{ flexShrink: 1 }}>{t(isPlaying ? 'Pause' : ended ? 'Watch again' : 'Play')}</T>
        </Pressable>
        <Pressable onPress={stop} style={[styles.ctrlBtn, compact && styles.tight]} accessibilityRole="button" accessibilityLabel={t('Stop')}>
          <Ionicons name="stop" size={16} color={colors.inkSoft} />
          {compact ? null : <T w="semibold" size={14} color={colors.inkSoft}>{t('Stop')}</T>}
        </Pressable>
        <Pressable onPress={() => { tap(); setCaptions((on) => !on); }} style={[styles.ctrlBtn, styles.ccBtn, captions && { backgroundColor: colors.brandSoft }]} accessibilityRole="switch" accessibilityState={{ checked: captions }} accessibilityLabel={t('Captions')}>
          <Ionicons name="logo-closed-captioning" size={20} color={captions ? colors.brand : colors.inkSoft} />
        </Pressable>
      </View>
    </View>
  );
}

/**
 * The tour on a phone held upright: the video fills the screen, like a story, and the controls float
 * on it. The video's own titles sit in its lower part, so everything that stays on screen while it plays
 * (progress, captions, CC and Skip) is at the top; "Start using Lango" shows only when it is not playing.
 */
function StoryTour({ uri, poster, onClose }: { uri: string; poster: string; onClose: () => void }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { VideoView } = video()!;
  const [progress] = useState(() => new Animated.Value(0));
  const { player, isPlaying, status, started, ended, loaded, cue, failed, toggle } = useTourPlayer(uri, (f) => progress.setValue(f));
  const [captions, setCaptions] = useState(true);
  // As large as the screen allows at 9:16: the full height, or the full width on screens narrower than that.
  const vw = Math.min(width, height * (9 / 16));
  const vh = vw * (16 / 9);
  const edge = vw >= width - 2;
  const line = failed
    ? t('The video could not load. Check your connection and tap Play again.')
    : cue >= 0 && started ? t(TOUR_CAPTIONS[cue].body) : started ? '' : t('Captions are on, in your language.');
  return (
    <View style={styles.story}>
      {/* Light clock and battery on the dark screen in the phone apps; back to dark when the tour closes. */}
      <StatusBar style="light" />
      <Pressable onPress={toggle} style={[styles.storyVideo, { width: vw, height: vh, borderRadius: edge ? 0 : radius.lg }]} accessibilityRole="button" accessibilityLabel={t(isPlaying ? 'Pause' : 'Play')}>
        {loaded ? <VideoView player={player} style={styles.storyMedia} contentFit="cover" nativeControls={false} pointerEvents="none" /> : null}
        {!started ? <Image source={{ uri: poster }} style={styles.storyMedia} resizeMode="cover" /> : null}
        {!isPlaying ? (
          <View style={styles.bigPlay} pointerEvents="none">
            {started && status === 'loading' ? <ActivityIndicator color={colors.white} size="large" /> : <Ionicons name={ended ? 'refresh' : 'play'} size={40} color={colors.white} style={ended ? null : { marginStart: 4 }} />}
          </View>
        ) : null}
      </Pressable>

      <View pointerEvents="box-none" style={[styles.storyTop, { paddingTop: insets.top + 8, paddingLeft: 14 + insets.left, paddingRight: 14 + insets.right }]}>
        {/* A fixed height, so the dark band never shrinks and grows between caption lines. */}
        <LinearGradient colors={['rgba(14,15,26,0.7)', 'rgba(14,15,26,0)']} style={[styles.storyShade, { height: insets.top + 190 }]} pointerEvents="none" />
        <View style={styles.storyTrack} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={[styles.storyFill, { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
        </View>
        <View style={styles.storyBar} pointerEvents="box-none">
          <View style={{ flex: 1 }} pointerEvents="none" accessibilityElementsHidden={started} importantForAccessibility={started ? 'no-hide-descendants' : 'auto'}>
            <T w="bold" size={16} color={colors.white} numberOfLines={1} style={{ opacity: started ? 0 : 1 }} accessibilityRole="header">{t('Lango AI in one minute')}</T>
          </View>
          <Pressable onPress={() => { tap(); setCaptions((on) => !on); }} hitSlop={6} style={[styles.storyBtn, captions && styles.storyBtnOn]} accessibilityRole="switch" accessibilityState={{ checked: captions }} accessibilityLabel={t('Captions')}>
            <Ionicons name="logo-closed-captioning" size={20} color={colors.white} />
          </Pressable>
          <Pressable onPress={onClose} hitSlop={6} style={[styles.storyBtn, styles.storySkip]} accessibilityRole="button" accessibilityLabel={t('Skip')}>
            <T w="semibold" size={14} color={colors.white}>{t('Skip')}</T>
            <Ionicons name="close" size={18} color={colors.white} />
          </Pressable>
        </View>
        {/* Kept on screen while captions are on (only its look hides between lines), so it never blinks and
            screen readers keep following the same live region. */}
        {captions ? (
          <View style={[styles.storyCaption, { opacity: line ? 1 : 0 }]} pointerEvents="none" accessibilityLiveRegion="polite">
            <T size={14} color={colors.white} numberOfLines={3} style={{ textAlign: 'center', lineHeight: 20 }}>{line || ' '}</T>
          </View>
        ) : null}
      </View>

      {!isPlaying ? (
        <View pointerEvents="box-none" style={[styles.storyBottom, { paddingBottom: insets.bottom + 16, paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right }]}>
          <LinearGradient colors={['rgba(14,15,26,0)', 'rgba(14,15,26,0.75)']} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <Pressable onPress={onClose} style={styles.start} accessibilityRole="button">
            <T w="semibold" size={15} color={colors.white}>{t('Start using Lango')}</T>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** Older app builds have no video player: show the cover and play the tour in the browser. */
function FallbackArea({ poster, w, h }: AreaProps) {
  const { t } = useT();
  return (
    <Pressable onPress={() => Linking.openURL(tourUrl())} style={[styles.video, { width: w, height: h, alignSelf: 'center' }]} accessibilityRole="link" accessibilityLabel={t('Play')}>
      <Image source={{ uri: poster }} style={{ width: w, height: h }} resizeMode="contain" />
      <View style={styles.bigPlay} pointerEvents="none"><Ionicons name="play" size={40} color={colors.white} style={{ marginStart: 4 }} /></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  backdrop: { backgroundColor: 'rgba(20,22,40,0.78)' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 12, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingTop: 4, paddingBottom: 10 },
  close: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 44, paddingHorizontal: 12, borderRadius: 22, backgroundColor: colors.bg },
  video: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#F6F6F9', alignItems: 'center', justifyContent: 'center' },
  bigPlay: { position: 'absolute', width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(236,45,94,0.92)', alignItems: 'center', justifyContent: 'center', ...shadow },
  // Room for four lines, so the buttons below never move while the captions change.
  caption: { height: 80, paddingHorizontal: 4, paddingTop: 6, alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 6, alignSelf: 'stretch' },
  ctrlBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 16, minHeight: 44, minWidth: 44, borderRadius: 22, backgroundColor: colors.bg, flexShrink: 1 },
  tight: { paddingHorizontal: 12 },
  ccBtn: { paddingHorizontal: 12, flexShrink: 0 },
  start: { marginTop: 10, height: 48, borderRadius: radius.md, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  story: { flex: 1, backgroundColor: '#0E0F1A', alignItems: 'center', justifyContent: 'center' },
  storyVideo: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#1B1C2B' },
  storyMedia: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  storyTop: { position: 'absolute', top: 0, left: 0, right: 0, paddingBottom: 28 },
  storyShade: { position: 'absolute', top: 0, left: 0, right: 0 },
  storyTrack: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' },
  storyFill: { height: 3, backgroundColor: colors.white },
  storyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  storyBtn: { height: 44, minWidth: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(14,15,26,0.45)' },
  storyBtnOn: { backgroundColor: 'rgba(236,45,94,0.9)' },
  storySkip: { flexDirection: 'row', gap: 4, paddingHorizontal: 14 },
  storyCaption: { marginTop: 10, alignSelf: 'center', maxWidth: 520, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: 'rgba(14,15,26,0.62)' },
  storyBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 40 },
});
