// Browser test of the Live Coach in a meeting: the small window that stays on top of a call on a laptop.
// MOCKED: every /api/ call gets a fixed answer, and the microphone is Chromium's fake one. Nothing here
// shows that a real meeting is heard well; it shows when the window opens, what it says, how it closes, and that only one of the two switches is on.
//
//   node scripts/e2e/meeting.cjs <web export dir> [folder for screenshots]
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const [ROOT, SHOTS] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/meeting.cjs <web export dir> [screenshots dir]'); process.exit(2); }
const PORT = 9300 + Math.floor(Math.random() * 400);
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);
const HOME = `http://localhost:${PORT}/home`;
let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 400)); };
const until = (p, re, ms = 8000) => p.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: ms }).then(() => true, () => false);
const seed = (lang) => ({ profile: { name: 'Sam', goal: 'professional', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, native: lang }, sessions: [], mastery: [], lang });
/** The small window's page, or null. */
const small = (ctx) => ctx.pages().find((x) => x.url() === 'about:blank' && !x.isClosed()) || null;
// Headless Chromium opens the small window as large as the page, so it is first given its real size.
// `tall`: how far the button's bottom is past the window's bottom; `top`: where the first line starts.
const float = async (p) => {
  const s = small(p.context()); if (s) await s.setViewportSize({ width: 340, height: 132 }).catch(() => {});
  return p.evaluate(() => { const w = window.documentPictureInPicture && window.documentPictureInPicture.window; if (!w) return null; const b = [...w.document.querySelectorAll('button')].pop().getBoundingClientRect(); const row = b; let over2 = 0; for (const x of w.document.querySelectorAll('button')) over2 = Math.max(over2, x.scrollWidth - x.clientWidth); const first = w.document.body.firstElementChild.getBoundingClientRect(); return { text: w.document.body.innerText, dir: w.document.documentElement.dir, lang: w.document.documentElement.lang, w: w.innerWidth, h: w.innerHeight, over: Math.max(w.document.body.scrollWidth - w.innerWidth, over2), tall: Math.round(b.bottom - w.innerHeight), top: Math.round(first.top) }; });
};

(async () => {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const open = async (lang, withWindow, ready = 'next meeting') => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'], locale: 'en-US', deviceScaleFactor: SHOTS ? 2 : 1 });
    await ctx.addInitScript(([s, keep]) => {
      localStorage.setItem('lango:tourSeen', '1');
      if (!localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', s);
      if (!keep) { try { delete window.documentPictureInPicture; Object.defineProperty(window, 'documentPictureInPicture', { value: undefined, configurable: true }); delete window.documentPictureInPicture; } catch {} }
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      window.__mics = 0;
      navigator.mediaDevices.getUserMedia = (c) => { window.__mics++; return real(c); };
    }, [JSON.stringify(seed(lang)), withWindow]);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    p.api = []; await p.route(/\/api\//, (r) => { p.api.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"text":"","duration":2}' }); });
    await p.goto(HOME);
    await until(p, new RegExp(ready));
    await p.waitForFunction(() => document.querySelectorAll('[role="switch"]').length > 0, null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(400);
    return { ctx, p };
  };

  const sw = (p, i) => p.getByRole('switch').nth(i);
  const checked = (p, i) => sw(p, i).getAttribute('aria-checked').then((v) => v === 'true');

  console.log('A. A browser that cannot keep a window on top: only the Live Coach card');
  {
    const { ctx, p } = await open('en', false, 'Live Coach');
    const t = await p.evaluate(() => document.body.innerText);
    check('the Live Coach card is there, with its switch, and says where it listens', t.includes('Live Coach') && t.includes('Keep this page open while it listens.') && (await p.getByRole('switch').count()) === 1, t.slice(0, 300));
    check('no meeting card, and no promise of a window on top', !t.includes('Lango in your meeting') && !t.includes('on top of the call'));
    await sw(p, 0).click();
    check('its switch turns the coach on', await until(p, /Live Coach is listening/) && (await checked(p, 0)));
    await sw(p, 0).click();
    await p.waitForTimeout(400);
    check('and off again', !(await checked(p, 0)));
    await ctx.close();
  }

  console.log('B. A laptop browser that can: the meeting card, under the Live Coach');
  {
    const { ctx, p } = await open('en', true, 'Lango in your meeting');
    await ctx.grantPermissions(['microphone', 'clipboard-read', 'clipboard-write']);
    check('this Chromium has the on-top window', await p.evaluate(() => 'documentPictureInPicture' in window));
    let t = await p.evaluate(() => document.body.innerText);
    check('both cards are there, each with its own words', t.includes('It listens while you talk, then shows your mistakes.') && t.includes('Lango in your meeting') && t.includes('Turn it on before your meeting.') && t.includes('Wear headphones so it hears only you.') && t.includes('Leave this tab open behind your meeting.') && (await p.getByRole('switch').count()) === 2, t.slice(0, 400));
    await p.waitForTimeout(1500);
    check('before the tap: no microphone, no AI call, no small window', (await p.evaluate(() => window.__mics)) === 0 && p.api.length === 0 && !(await float(p)), { api: p.api });
    await sw(p, 1).click();
    check('the meeting switch turns the coach on', await until(p, /Listening, on top of your meeting/));
    await p.waitForFunction(() => !!window.documentPictureInPicture.window, null, { timeout: 5000 }).catch(() => {});
    let f = await float(p);
    check('the small window opens with the same tap', !!f, f);
    check('it says the coach is listening, with the notice and the way to turn it off', !!f && f.text.includes('Live Coach is listening') && f.text.includes('Turn off') && f.text.includes('Tell the meeting') && f.text.includes('Wear headphones'), f);
    check('nothing is cut off in it', !!f && f.w === 340 && f.over <= 0 && f.tall <= 0 && f.top >= 0, f);
    check('only the meeting switch is on, and the Live Coach card says why it is off', (await checked(p, 1)) && !(await checked(p, 0)) && (await p.evaluate(() => document.body.innerText)).includes('On for your meeting'));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); const s = small(ctx); if (s) await s.screenshot({ path: path.join(SHOTS, 'window-en.png') }).catch(() => {}); }

    // The notice for the people in the meeting.
    await p.getByRole('button', { name: 'Tell the meeting' }).click();
    check('"Tell the meeting" says it was copied', await until(p, /Copied\. Paste it in the meeting chat\./));
    const clip = await p.evaluate(() => navigator.clipboard.readText()).catch((e) => String(e));
    check('the notice is on the clipboard, in the language being learned, and says what is true', /Lango AI/.test(clip) && /microphone/.test(clip) && /AI service/.test(clip) && /deleted from my device/.test(clip), clip);

    // The person closes the small window: the coach stays on and says so in Lango.
    await p.evaluate(() => window.documentPictureInPicture.window.close());
    check('closing the small window leaves the coach on, and the card offers it again', await until(p, /Keep it on top of my meeting/) && (await checked(p, 1)));
    await p.getByRole('button', { name: 'Keep it on top of my meeting' }).click();
    await p.waitForFunction(() => !!window.documentPictureInPicture.window, null, { timeout: 5000 }).catch(() => {});
    check('a tap brings it back', !!(await float(p)));

    // One at a time: the Live Coach switch takes over from the meeting, and the coach goes on listening.
    const micsBefore = await p.evaluate(() => window.__mics);
    await sw(p, 0).click();
    await p.waitForTimeout(600);
    check('the Live Coach switch takes over: it is on, the meeting is off, the small window is closed', (await checked(p, 0)) && !(await checked(p, 1)) && !(await float(p)));
    check('the microphone was not opened again for that', (await p.evaluate(() => window.__mics)) === micsBefore);
    await sw(p, 1).click();
    await p.waitForFunction(() => !!window.documentPictureInPicture.window, null, { timeout: 5000 }).catch(() => {});
    check('and the meeting switch takes it back, with its window', (await checked(p, 1)) && !(await checked(p, 0)) && !!(await float(p)));

    // Turning it off from the small window.
    await p.evaluate(() => { const w = window.documentPictureInPicture.window; [...w.document.querySelectorAll('button')].pop().click(); });
    await p.waitForTimeout(600);
    check('"Turn off" in the small window turns everything off', !(await checked(p, 0)) && !(await checked(p, 1)) && !(await float(p)));
    check('no page error', p.errs.length === 0, p.errs);
    await ctx.close();
  }

  console.log('C. The other languages: the small window fits, and Arabic reads right to left');
  for (const lang of ['ar', 'fr', 'es', 'de']) {
    const { ctx, p } = await open(lang, true, 'Lango');
    await p.waitForFunction(() => document.querySelectorAll('[role="switch"]').length === 2, null, { timeout: 8000 }).catch(() => {});
    await sw(p, 1).click();
    await p.waitForFunction(() => !!window.documentPictureInPicture.window, null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(600);
    const f = await float(p);
    check(`${lang}: it opens, in its language and direction, nothing cut off`, !!f && f.lang === lang && f.dir === (lang === 'ar' ? 'rtl' : 'ltr') && f.w === 340 && f.over <= 0 && f.tall <= 0 && f.top >= 0, f);
    if (SHOTS && lang === 'ar') { const s = small(ctx); if (s) await s.screenshot({ path: path.join(SHOTS, 'window-ar.png') }).catch(() => {}); }
    await ctx.close();
  }

  await browser.close(); server.close();
  console.log(bad ? `\n${bad} of ${n} checks FAILED` : `\nAll ${n} checks passed (mocked AI, fake microphone)`);
  process.exit(bad ? 1 : 0);
})();
