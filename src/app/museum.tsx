// The museum of old mistakes: the ones the learner no longer makes, and the ones on their way there.
// The screen loads only when this opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';

const load = () => import('@/components/MistakeMuseum').then((m) => m.default);
const NONE = {};

export default function Museum() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} light background="#F6F6F9" onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/mistakes'))} />;
}
