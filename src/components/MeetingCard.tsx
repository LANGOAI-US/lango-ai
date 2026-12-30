// The meeting card's place on Home. On a phone, and in any browser that cannot keep a window on top of a call,
// this is nothing at all: no card, and none of the card's code is fetched. Where it can be shown, the card
// (MeetingCardInner) and the small window's code load after Home has drawn. No network call but that file.
import { lazy, Suspense } from 'react';
import { useCanFloat } from '@/lib/liveMeeting';

const Inner = lazy(() => import('./MeetingCardInner'));

export function MeetingCard() {
  return useCanFloat() ? <Suspense fallback={null}><Inner /></Suspense> : null;
}
