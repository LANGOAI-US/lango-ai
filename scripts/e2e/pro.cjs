// MOCKED browser test of Lango Pro on a phone-sized screen (390 x 844, touch). The server and Stripe are
// fixed fakes in this file: no payment service is called and no money moves. It proves the app's own
// behaviour: what is locked and when, that opening pages calls nothing, and the way to and back from the
// payment page. The build must be made with EXPO_PUBLIC_PAYWALL=on.
// Usage: node scripts/e2e/pro.cjs <web export dir>      (SHOTS=<dir> also saves screenshots)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [ROOT] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/pro.cjs <web export dir>'); process.exit(2); }
const PORT = 9100 + Math.floor(Math.random() * 150);
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);
const URL0 = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS;
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

// The Live Coach's on button on Home (its wording changed between versions, its role did not).
const LIVE_ON = '[aria-label*="Live Coach"][role="button"], [aria-label="Turn on Lango in your next meeting"]';
let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 500)); };
const DAY = 864e5;
const tx = 'We was playing football in the park.';
const voice = (id, ago) => ({ id, createdAt: Date.now() - ago, context: 'casual', source: 'voice', durationSec: 9, transcript: tx, segments: [{ start: 0, end: 9, text: tx }], words: [], wordCount: 7, target: 'en',
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Agreement', improved: 'We were playing football in the park.', alternatives: [], grammar: [{ quote: 'We was playing football', fix: 'We were playing football', issue: 'Agreement', explanation: 'Plural.', time: 0 }] } });
const user = (sessions, lang = 'en') => ({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 30 * DAY, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, native: lang }, sessions, mastery: [], lang });

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  /** A phone with the given saved data. `server` is the fake account server for this phone. */
  async function phone({ data, pro, account, server = {}, lang = 'en', width = 390 }) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, permissions: ['microphone'] });
    const p = await ctx.newPage();
    const calls = [];
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(([d, pr, acc]) => {
      if (localStorage.getItem('lango:v1')) return; // keep what the app saved across a reload or the way back from the payment page
      localStorage.setItem('lango:v1', JSON.stringify(d));
      localStorage.setItem('lango:tourSeen', '1');
      if (pr) localStorage.setItem('lango:pro', JSON.stringify(pr));
      if (acc) localStorage.setItem('lango:account', JSON.stringify(acc));
    }, [data || user([], lang), pro || null, account || null]);
    await p.route(/\/api\//, async (r) => {
      const u = new URL(r.request().url()).pathname.replace('/api/', '');
      let body = {};
      try { body = r.request().postDataJSON() || {}; } catch {}
      calls.push(u + (body.action ? ':' + body.action : ''));
      const json = (o, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });
      if (u === 'account') {
        const f = server[body.action];
        if (f) { const out = await f(body); return json(out.body ?? out, out.status || 200); }
        if (body.action === 'signup' || body.action === 'login') return json({ token: 'tok.test', email: body.email });
        if (body.action === 'pull') return json({ data: null, updatedAt: 0, plan: null });
        return json({ ok: true, updatedAt: Date.now() });
      }
      return json({ ok: true, transcription: true });
    });
    return { p, ctx, calls, errs };
  }
  const text = (p) => p.evaluate(() => document.body.innerText);
  const at = (p) => new URL(p.url()).pathname + new URL(p.url()).search;

  console.log('1. A new person: seven free days, nothing locked, nothing asked of the server');
  {
    const { p, ctx, calls, errs } = await phone({});
    await p.goto(`${URL0}/home`); await p.waitForTimeout(2500);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('lango:pro') || 'null'));
    check('the free days start on the first day', saved && Math.abs(saved.firstSeen - Date.now()) < 60000, saved);
    await p.goto(`${URL0}/pro`); await p.waitForTimeout(1500);
    const t = await text(p);
    check('the Pro page says 7 free days are left', /7 free days left/.test(t), t.slice(0, 300));
    check('it shows the price, $19.99 a month', /\$19\.99/.test(t) && /a month/.test(t));
    check('signed out: it offers an account first', /Create an account to subscribe/.test(t));
    check('opening Home and the Pro page calls the server 0 times', calls.length === 0, calls);
    await shot(p, 'pro-free-days');
    await p.goto(`${URL0}/profile`); await p.waitForTimeout(1500);
    check('Profile has a Lango Pro row that says the free days are on', /Lango Pro/.test(await text(p)) && /Free days: everything is open/.test(await text(p)));
    await p.goto(`${URL0}/practice`); await p.waitForTimeout(1500);
    await p.getByLabel('Start recording').click(); await p.waitForTimeout(1200);
    check('recording starts during the free days', at(p).startsWith('/practice') && await p.getByLabel('Stop recording').count() > 0, at(p));
    check('no page errors', errs.length === 0, errs);
    await ctx.close();
  }

  const OVER = { firstSeen: Date.now() - 10 * DAY };
  console.log('2. The free plan after the free days');
  {
    const two = await phone({ data: user([voice('a', 1000), voice('b', 2000), voice('c', 3000), voice('d', 4000), voice('old', 2 * DAY)]), pro: OVER });
    await two.p.goto(`${URL0}/practice`); await two.p.waitForTimeout(1500);
    await two.p.getByLabel('Start recording').click(); await two.p.waitForTimeout(1200);
    check('4 recordings today: the fifth still starts', at(two.p).startsWith('/practice') && await two.p.getByLabel('Stop recording').count() > 0, at(two.p));
    await two.ctx.close();

    const { p, ctx, calls } = await phone({ data: user([voice('a', 1000), voice('b', 2000), voice('c', 3000), voice('d', 4000), voice('e', 5000)]), pro: OVER });
    await p.goto(`${URL0}/practice`); await p.waitForTimeout(1500);
    await p.getByLabel('Start recording').click(); await p.waitForTimeout(1500);
    let t = await text(p);
    check('5 recordings today: the tap opens the Pro page instead', at(p).startsWith('/pro'), at(p));
    check('and says why, and that tomorrow is free again', /You have made your 5 recordings for today/.test(t), t.slice(0, 400));
    check('the free days are said to be over', /Your 7 free days are over/.test(t));
    check('the free plan is described as 5 recordings a day of up to 5 minutes', /5 recordings a day, up to 5 minutes each/.test(t), t.slice(300, 800));
    await shot(p, 'pro-limit-reached');
    await p.goto(`${URL0}/learn`); await p.waitForTimeout(1500);
    check('Practice (your own mistakes) still opens', at(p).startsWith('/learn'), at(p));
    await p.goto(`${URL0}/call?scene=interview`); await p.waitForTimeout(2000);
    await p.getByText('Start the call').first().click(); await p.waitForTimeout(1500);
    check('"Start the call" opens the Pro page', at(p).startsWith('/pro') && /Rehearsal calls are part of Lango Pro/.test(await text(p)), at(p));
    check('none of this called the server', calls.length === 0, calls);
    await ctx.close();

    // Live Coach: 15 minutes a day on the free plan.
    const d = new Date(); const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const used = await phone({ pro: { ...OVER, live: { day: today, sec: 900 } } });
    await used.p.goto(`${URL0}/home`); await used.p.waitForTimeout(2500);
    await used.p.locator(LIVE_ON).first().click(); await used.p.waitForTimeout(1500);
    check("today's 15 minutes used: turning on the Live Coach opens the Pro page", at(used.p).startsWith('/pro') && /You have used your 15 free minutes of Live Coach for today/.test(await text(used.p)), at(used.p));
    check('the Live Coach was not turned on', !/Live Coach is listening/.test(await text(used.p)));
    await used.ctx.close();

    const some = await phone({ pro: { ...OVER, live: { day: today, sec: 895 } } });
    await some.p.addInitScript(() => { globalThis.__langoLivePartSec = 600; });
    await some.p.goto(`${URL0}/home`); await some.p.waitForTimeout(2500);
    await some.p.locator(LIVE_ON).first().click(); await some.p.waitForTimeout(2500);
    check('5 seconds left today: the Live Coach turns on', /Live Coach is listening/.test(await text(some.p)), at(some.p));
    await some.p.waitForTimeout(6500);
    const after = await text(some.p);
    check('and turns itself off when the minutes are used, saying why', !/Live Coach is listening/.test(after) && /You have used your 15 free minutes of Live Coach for today/.test(after), after.slice(0, 300));
    const kept = await some.p.evaluate(() => JSON.parse(localStorage.getItem('lango:pro')).live);
    check('the seconds it listened are counted', kept && kept.sec >= 900 && kept.sec < 910, kept);
    await shot(some.p, 'live-coach-minutes-used');
    await some.ctx.close();

    const yesterday = await phone({ pro: { ...OVER, live: { day: '2026-01-01', sec: 900 } } });
    await yesterday.p.goto(`${URL0}/home`); await yesterday.p.waitForTimeout(2500);
    await yesterday.p.locator(LIVE_ON).first().click(); await yesterday.p.waitForTimeout(2500);
    check('minutes used on another day do not count today', /Live Coach is listening/.test(await text(yesterday.p)), at(yesterday.p));
    await yesterday.ctx.close();
  }

  console.log('3. Subscribing: account, payment page (faked), back, Pro is on');
  {
    let paid = false;
    let asked = '';
    const server = {
      // The opening sync is slow and was answered from before the payment was stored.
      pull: async () => { const was = paid; await new Promise((r) => setTimeout(r, was ? 2500 : 0)); return { data: null, updatedAt: 0, plan: null }; },
      checkout: async (b) => { paid = true; asked = b.period; return { url: `${URL0}/pro?paid=cs_test_fake1` }; },
      confirm: async (b) => (b.session === 'cs_test_fake1' ? { plan: { pro: true, until: Date.now() + 30 * DAY, renews: true, status: 'active' } } : { status: 404, body: { error: 'That payment could not be found.' } }),
      portal: async () => ({ url: `${URL0}/pro?portal=1` }),
    };
    const { p, ctx, calls, errs } = await phone({ data: user([voice('a', 1000), voice('b', 2000), voice('c', 3000), voice('d', 4000), voice('e', 5000)]), pro: OVER, server });
    await p.goto(`${URL0}/pro`); await p.waitForTimeout(1500);
    await p.getByText('Create an account to subscribe').click(); await p.waitForTimeout(1500);
    check('the button leads to the account page', at(p).startsWith('/account'), at(p));
    await p.getByPlaceholder('you@example.com').fill('sam@example.com');
    await p.getByPlaceholder('At least 8 characters').fill('a long password');
    await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForTimeout(2500);
    check('after signing up it comes back to the Pro page', at(p).startsWith('/pro'), at(p));
    let t0 = await text(p);
    check('the yearly plan is picked first: $15 a month, $180 billed once a year, Save 25%', /Subscribe for \$180 a year/.test(t0) && /\$15 a month/.test(t0) && /\$180 billed once a year/.test(t0) && /Save 25%/.test(t0), t0.slice(0, 500));
    check('and the words under the button say $180 is charged once a year', /\$180 is charged once a year until you cancel/.test(t0));
    await shot(p, 'pro-subscribe');
    await p.getByRole('radio', { name: /Monthly/ }).click(); await p.waitForTimeout(400);
    t0 = await text(p);
    check('picking Monthly changes the button to "Subscribe for $19.99 a month"', /Subscribe for \$19.99 a month/.test(t0) && /\$19.99 is charged every month/.test(t0) && !/Subscribe for \$180/.test(t0));
    await shot(p, 'pro-monthly');
    await p.getByRole('radio', { name: /Yearly/ }).click(); await p.waitForTimeout(400);
    calls.length = 0;
    await p.getByText('Subscribe for $180 a year').click();
    await p.waitForURL(/paid=cs_test_fake1/, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(1800);
    let t = await text(p);
    check('the server was asked for the yearly plan', asked === 'year', asked);
    check('back from the payment page: "Welcome to Lango Pro"', /Welcome to Lango Pro\. Everything is open\./.test(t), t.slice(0, 400));
    check('and the renewal date', /Lango Pro is on\. It renews on/.test(t));
    check('the payment marker left the address', !/paid=/.test(p.url()), p.url());
    await p.waitForTimeout(3000); // the slow sync answers now, with nothing about a subscription
    t = await text(p);
    check('the late sync answer does not take Pro away', /Lango Pro is on\. It renews on/.test(t) && /Welcome to Lango Pro/.test(t), t.slice(0, 300));
    check('the payment was confirmed once', calls.filter((c) => c === 'account:confirm').length === 1, calls);
    await shot(p, 'pro-welcome');
    check('"Manage or cancel" is offered instead of Subscribe', /Manage or cancel/.test(t) && !/Subscribe for/.test(t));
    await p.goto(`${URL0}/pro`); await p.waitForTimeout(1800);
    t = await text(p);
    check('later the page says "You are a Pro member", with no price and no Subscribe', /You are a Pro member/.test(t) && /PRO/.test(t) && !/Subscribe for/.test(t) && !/Yearly/.test(t), t.slice(0, 300));
    await shot(p, 'pro-member');
    await p.goto(`${URL0}/profile`); await p.waitForTimeout(1500);
    check('the profile carries the PRO mark', /\bPRO\b/.test(await text(p)));
    await shot(p, 'profile-member');
    await p.goto(`${URL0}/practice`); await p.waitForTimeout(1500);
    await p.getByLabel('Start recording').click(); await p.waitForTimeout(1200);
    check('with Pro a sixth recording today starts', at(p).startsWith('/practice') && await p.getByLabel('Stop recording').count() > 0, at(p));
    check('no page errors', errs.length === 0, errs);
    await ctx.close();
  }

  console.log('4. Coming back without paying, and a payment not confirmed yet');
  {
    const ACC = { email: 'sam@example.com', token: 'tok.test' };
    let tries = 0;
    const server = { confirm: async () => ({ plan: null }), plan: async () => ({ plan: ++tries >= 1 ? { pro: true, until: Date.now() + 30 * DAY, renews: true, status: 'active' } : null }) };
    const a = await phone({ pro: OVER, account: ACC, server });
    await a.p.goto(`${URL0}/pro?paid=no`); await a.p.waitForTimeout(2000);
    check('"No payment was made." and Subscribe is still there', /No payment was made\./.test(await text(a.p)) && /Subscribe for/.test(await text(a.p)), (await text(a.p)).slice(0, 300));
    await a.p.goto(`${URL0}/pro?paid=cs_test_slow1`); await a.p.waitForTimeout(2500);
    let t = await text(a.p);
    check('not confirmed yet: it says so and offers "Check again"', /still being confirmed/.test(t) && /Check again/.test(t), t.slice(0, 400));
    await a.p.getByRole('button', { name: 'Check again' }).click(); await a.p.waitForTimeout(1500);
    check('"Check again" turns Pro on once the payment is known', /Welcome to Lango Pro/.test(await text(a.p)));
    await a.ctx.close();
  }

  console.log('5. A subscriber who cancelled, and the page in Arabic on a small phone');
  {
    const ACC = { email: 'sam@example.com', token: 'tok.test' };
    const plan = { pro: true, until: Date.now() + 12 * DAY, renews: false, status: 'active' };
    const a = await phone({ pro: { firstSeen: Date.now() - 60 * DAY, server: plan }, account: ACC, server: { pull: async () => ({ data: null, updatedAt: 0, plan }) } });
    await a.p.goto(`${URL0}/pro`); await a.p.waitForTimeout(1800);
    check('cancelled: "on until ... It will not renew."', /It will not renew\./.test(await text(a.p)), (await text(a.p)).slice(0, 300));
    await shot(a.p, 'pro-cancelled');
    await a.ctx.close();
    const ar = await phone({ data: user([], 'ar'), pro: OVER, lang: 'ar', width: 320 });
    await ar.p.goto(`${URL0}/pro`); await ar.p.waitForTimeout(2500);
    const side = await ar.p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('Arabic at 320 px: no sideways scrolling, price shown', side <= 1 && /\$19\.99/.test(await text(ar.p)), side);
    await shot(ar.p, 'pro-arabic-320');
    await ar.ctx.close();
  }

  console.log('6. The free days: a reminder two days before they end, and the first week looked back at');
  {
    const two = await phone({ data: user([voice('a', 1000)]), pro: { firstSeen: Date.now() - 5.5 * DAY } });
    await two.p.goto(`${URL0}/home`); await two.p.waitForTimeout(2500);
    let t = await text(two.p);
    check('two days left: Home says so and what the free plan has', /2 free days left/.test(t) && /5 recordings and 15 minutes of Live Coach a day/.test(t), t.slice(0, 300));
    check('the reminder asked nothing of the server', two.calls.length === 0, two.calls);
    await shot(two.p, 'home-two-days');
    await two.p.getByLabel('Close').first().click(); await two.p.waitForTimeout(500);
    await two.p.reload(); await two.p.waitForTimeout(2500);
    check('closed once, it does not come back', !/2 free days left/.test(await text(two.p)));
    await two.ctx.close();

    const early = await phone({ data: user([voice('a', 1000)]), pro: { firstSeen: Date.now() - 2 * DAY } });
    await early.p.goto(`${URL0}/home`); await early.p.waitForTimeout(2500);
    check('with five days left Home shows no note', !/free days left/.test(await text(early.p)) && !/free days with Lango/.test(await text(early.p)));
    await early.ctx.close();

    // Two recordings of 9 seconds inside the free week (one correction each), and one from before it.
    const w = await phone({ data: user([voice('a', 1 * DAY), voice('b', 3 * DAY), voice('old', 20 * DAY)]), pro: { firstSeen: Date.now() - 7.5 * DAY } });
    await w.p.goto(`${URL0}/home`); await w.p.waitForTimeout(2500);
    check('the week is over: Home invites to look back at it', /Your 7 free days with Lango/.test(await text(w.p)));
    await shot(w.p, 'home-week');
    await w.p.getByText('Your 7 free days with Lango').click(); await w.p.waitForTimeout(2000);
    t = await text(w.p);
    check('it opens the summary on the Pro page', at(w.p).startsWith('/pro') && /Recordings and conversations/.test(t), at(w.p));
    check('with the real numbers: 2 times spoken, 2 corrections (the older recording is not counted)', /\b2\s*\n?\s*Recordings and conversations/.test(t) && /\b2\s*\n?\s*Corrections you got/.test(t), t.slice(0, 600));
    check('and Pro is offered under it', /Subscribe for|Create an account to subscribe/.test(t));
    check('the summary asked nothing of the server', w.calls.length === 0, w.calls);
    await shot(w.p, 'pro-week');
    await w.p.goto(`${URL0}/home`); await w.p.waitForTimeout(2000);
    check('once opened, the invitation is gone from Home', !/free days with Lango/.test(await text(w.p)));
    await w.ctx.close();

    const none = await phone({ pro: { firstSeen: Date.now() - 7.5 * DAY } });
    await none.p.goto(`${URL0}/pro?from=week`); await none.p.waitForTimeout(2000);
    t = await text(none.p);
    check('someone who recorded nothing is told so, with no numbers made up', /You did not record in your free days/.test(t) && !/Recordings and conversations/.test(t), t.slice(0, 300));
    await none.ctx.close();
  }

  console.log(`${n - bad} of ${n} checks passed${bad ? `, ${bad} FAILED` : ''}`);
  await browser.close(); srv.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('crashed:', e.stack.split('\n').slice(0, 4).join(' | ')); srv.close(); process.exit(1); });
