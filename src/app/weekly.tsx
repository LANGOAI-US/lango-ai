// The weekly report. The screen itself (src/components/WeeklyScreen.tsx) loads only when this route opens, so it
// is not part of the first download (the start budget in docs/MOBILE_PERFORMANCE.md).
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';
import { colors } from '@/lib/theme';

const load = () => import('@/components/WeeklyScreen').then((m) => m.default);
const NONE = {};

export default function Weekly() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background={colors.bg} light onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />;
}
