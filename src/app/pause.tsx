// The pause challenge for filler words (src/components/PauseChallenge.tsx). Opened from a filler word's card,
// Practice your mistakes and a call's report. The screen loads only when this route opens.
import { Redirect, useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';
import { Loading } from '@/components/Loading';
import { useStore } from '@/lib/store';

const load = () => import('@/components/PauseChallenge').then((m) => m.PauseChallenge);

export default function Pause() {
  const router = useRouter();
  const { ready, profile } = useStore();
  const done = () => (router.canGoBack() ? router.back() : router.replace('/mistakes'));
  if (!ready) return <Loading />;
  if (!profile) return <Redirect href="/welcome" />;
  return <LazyScreen load={load} props={{ onDone: done }} background="#F6F6F9" light onGiveUp={done} />;
}
