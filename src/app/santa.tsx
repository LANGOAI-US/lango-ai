// Meet Santa: shown once, on first launch, in the holiday season only (src/lib/season.ts). Out of season, a
// link or a saved address that still opens /santa goes on as if the call was skipped. The screen itself (src/components/SantaScreen.tsx) loads only
// when this route opens, so people who already met him never download it with the app.
import { useState } from 'react';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { santaInSeason } from '@/lib/season';
import { LazyScreen } from '@/components/LazyScreen';

const load = () => import('@/components/SantaScreen').then((m) => m.default);
const NONE = {};

export default function Santa() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const giveUp = () => (first === '1' ? router.replace({ pathname: '/live-coach', params: { first: '1' } }) : !router.canGoBack() ? router.replace('/home') : router.back());
  // Decided once when the screen opens, so a call that runs past midnight on 7 January is never cut off.
  const [inSeason] = useState(santaInSeason);
  if (!inSeason) return <Redirect href={first === '1' ? { pathname: '/live-coach', params: { first: '1' } } : '/home'} />;
  return <LazyScreen load={load} props={NONE} background="#EC2D5E" onGiveUp={giveUp} />;
}
