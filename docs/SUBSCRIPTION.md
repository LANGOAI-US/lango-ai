# Lango Pro: the paid subscription

A subscription, by the month or by the year, paid on Stripe's own page. It is **off** until it is turned on with the settings below:
without them nothing is locked and nothing about Pro is shown.

## The offer (all of it is in `src/lib/plan.ts`)

| | Free plan | Lango Pro |
| --- | --- | --- |
| Price | 0 | `EXPO_PUBLIC_PRO_PRICE_USD` a month (default 19.99), or `EXPO_PUBLIC_PRO_YEAR_USD` once a year (default 180, which is 15 a month; 0 removes the yearly plan) |
| Recordings | 5 a day (`FREE_RECORDINGS_PER_DAY`), each up to 5 minutes (`FREE_RECORDING_MAX_SEC`) | no limit a day; one recording up to 12 minutes (6 on Safari), the size of one upload |
| Practice of your own mistakes, records, progress | yes | yes |
| Rehearsal as a call | no (text rehearsal is free) | yes |
| Live Coach | 15 minutes a day (`FREE_LIVE_SEC_PER_DAY`) | no daily limit |
| Lango in an online meeting | no | yes (the lock is ready as `mayUse('meeting')`; the feature itself is in another pull request) |

Every new person gets `EXPO_PUBLIC_PRO_TRIAL_DAYS` days (default 7) with everything open, without a card and
without an account. People who already use Lango get the same days, counted from the first time they open
the app after the paywall is turned on. Santa stays free.

The Pro page offers the yearly plan first and says what it comes to for a month and how much less it is than
twelve months ("Save 25%" is 24.96% rounded to the nearest whole number). The button and the line under it
always name the amount that is really charged. A subscriber sees a dark and gold card instead of the offer,
and a PRO mark on the profile; both need a subscription the server confirmed.

Home shows one small note about the free days (`trialNote`): two days before they end, what the free plan has;
on the last day and for a week after, an invitation to look back. That opens the Pro page with what the person
really did in those days (`src/lib/firstWeek.ts`: recordings and conversations, minutes recorded, corrections,
practice answers), counted from what is stored on the device, with nothing shown that cannot be counted. Each
note is gone once closed or opened. Nothing here calls the server.

## Turning it on

1. Make a Stripe account. In Stripe, turn on the **customer portal** (Settings, Billing, Customer portal),
   or "Manage or cancel" cannot open.
2. In Vercel, add these settings and deploy again:
   - `STRIPE_SECRET_KEY`: the secret key from Stripe (start with the test key, `sk_test_...`).
   - `EXPO_PUBLIC_PAYWALL=on`: shows Pro in the app and applies the free plan's limits.
   - Optional: `EXPO_PUBLIC_PRO_PRICE_USD` (for example `24.99`), `EXPO_PUBLIC_PRO_YEAR_USD` and `EXPO_PUBLIC_PRO_TRIAL_DAYS`.
3. In Stripe, add a webhook to `https://<the site>/api/account` for the events
   `checkout.session.completed`, `customer.subscription.updated` and `customer.subscription.deleted`.
   No signing secret is needed: Lango uses only the id of a notice and reads the event again from Stripe
   with its own key, so a made-up notice changes nothing.

Accounts must be working (`AUTH_SECRET` and the Upstash store), because a subscription belongs to an account.

Changing the price changes it for new subscribers. People who already pay keep their price until it is
changed for them in Stripe.

## How it works

- `src/lib/plan.ts`: the rules (pure, tested in `tests/plan.test.ts`).
- `src/lib/planState.ts`: what this device knows. It is read from the device when the app opens. The server's
  answer arrives with the account sync that already runs for signed-in people, after a payment, and from
  "Check again". Opening a page never asks the server.
- `src/components/ProScreen.tsx` (`/pro`): the page. Its code loads only when it opens.
- The locks are one line each, inside the tap: `mayUse('record' | 'call' | 'live' | 'meeting')` in
  `src/app/(tabs)/practice.tsx`, `src/app/(tabs)/talk.tsx`, `src/components/CallScreen.tsx` and
  `src/lib/useLiveSwitch.ts`.
- `api/_lib/billing.js`, reached through `api/account.js` (the hosting plan allows twelve functions): checkout,
  confirmation, the portal, notices from Stripe, and stopping the subscription when an account is deleted.

## Known limits

- The limits are checked on the device, not on the server. Someone who clears the site's data gets the free
  days again, and the AI endpoints do not ask for a subscription. A counter per account on the server is the
  next step before real money depends on it.
- Live Coach minutes are counted when a part ends (about every 2 minutes), only for time the microphone was
  really open. A page closed in the middle of a part is not counted, and that part is not coached either. With
  two tabs open each keeps its own count until the next reload.
- A retry of an old recording has the 5-minute length on the free plan but is not one of the 5 recordings a day.
- The Pro page has a sentence for meetings (`/pro?from=meeting`) that nothing opens yet: the meetings feature is
  in another pull request.
- If the yearly price on the server differs from the one the app was built with (a stale page, or the setting
  changed without a new build), the button names the old amount and Stripe's page shows the real one.
- Picking the other plan after a payment page was opened closes the first page at Stripe. A page opened by a
  version from before this change cannot be closed that way.
- Payment is on the website only. The phone store apps would need Apple's and Google's purchase systems, so
  there the paywall stays off.
- Nothing here was run against the real Stripe. `tests/plan.test.ts` and `scripts/e2e/pro.cjs` use a fake.
  Before the first sale: one real purchase, one cancellation and one failed card with Stripe's test key.
- No taxes, no yearly plan, no coupons, no refunds from inside the app (refunds are done in Stripe).
