// How Lango works, in short slides. Shown once to a new learner (?first=1) before Santa in the holiday season
// (src/lib/season.ts) or the Live Coach the rest of the year, and any time
// later from Profile > App guide. The pages load only when this route opens, so they add nothing to the
// app's start.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';
import { santaInSeason } from '@/lib/season';

const load = () => import('@/components/HowItWorks').then((m) => m.HowItWorks);

export default function Intro() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const isFirst = first === '1';
  // A new learner goes on to meet Santa in the holiday season, otherwise straight to turning on the Live Coach
  // (where Santa sends them after the call). Anyone replaying it goes back to where they came from.
  const done = () => (isFirst
    ? router.replace(santaInSeason() ? { pathname: '/santa', params: { first: '1' } } : { pathname: '/live-coach', params: { first: '1' } })
    : !router.canGoBack() ? router.replace('/home') : router.back());
  return <LazyScreen load={load} props={{ onFinish: done, onSkip: done, finishLabel: isFirst ? "Let's Start" : 'Done' }} background="#3A3F5C" onGiveUp={done} />;
}
