// "My mirror": the learner's own cartoon to talk with (src/components/MirrorBuilder.tsx). Shown to a new learner
// after the slides when Santa is out of season (?first=1), and any time from Profile. The screen loads only when
// this route opens.
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Loading } from '@/components/Loading';
import { useStore } from '@/lib/store';
import { LazyScreen } from '@/components/LazyScreen';

const load = () => import('@/components/MirrorBuilder').then((m) => m.MirrorBuilder);

export default function Mirror() {
  const router = useRouter();
  const { ready, profile } = useStore();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const isFirst = first === '1';
  // A new learner goes on to turning on the Live Coach afterwards; anyone else goes back.
  const later = () => (isFirst ? router.replace({ pathname: '/live-coach', params: { first: '1' } }) : !router.canGoBack() ? router.replace('/profile') : router.back());
  const talk = () => router.push({ pathname: '/call', params: { scene: 'mirror' } });
  // The mirror is kept on the learner's profile: opened from a link on a device with none yet, setup comes first.
  if (!ready) return <Loading />;
  if (!profile) return <Redirect href="/welcome" />;
  return <LazyScreen load={load} props={{ first: isFirst, onTalk: talk, onLater: later }} background="#F6F6F9" light onGiveUp={later} />;
}
