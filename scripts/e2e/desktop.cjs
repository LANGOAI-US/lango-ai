// Test of the laptop app (desktop/): the frame around Lango's web app that notices a call, asks, keeps a small
// window on top while the Live Coach is on, and turns the coach it started off when the call ends.
// MOCKED, and say so when quoting it:
//  - every /api/ call gets a fixed answer from this file's own server (no real AI);
//  - the microphone is Chromium's fake one;
//  - "which apps have the microphone" is a file this test writes. The real answer comes from macOS through
//    desktop/native/mic-users.swift, which this test does NOT run. It runs on Linux, not on a Mac.
// So it shows what the frame does with those facts. It does not show that a real call is noticed or heard.
//
//   xvfb-run -a node scripts/e2e/desktop.cjs <web export dir> [folder for screenshots]
const { _electron: electron } = require('playwright');
const http = require('http'); const fs = require('fs'); const os = require('os'); const path = require('path');
const [ROOT, SHOTS] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/desktop.cjs <web export dir> [screenshots dir]'); process.exit(2); }
const APP = path.join(__dirname, '..', '..', 'desktop');
const ELECTRON = require(path.join(APP, 'node_modules', 'electron'));
const PORT = 9300 + Math.floor(Math.random() * 400);
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const HEARD = 'Yesterday I go to the office and we was talking about the new plan for the next quarter. I think the team need more time, but we can to finish the first part before the end of this month.';
const api = [];
const server = http.createServer((q, r) => {
  const url = q.url.split('?')[0];
  if (url.startsWith('/api/')) {
    q.resume();
    q.on('end', () => {
      const u = url.replace('/api/', '');
      api.push(u);
      const body = u === 'transcribe' ? { text: HEARD, segments: [{ start: 0, end: 3, text: HEARD }], detected: 'en', duration: 3 }
        : u === 'analyze' ? { overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Past tense', improved: HEARD, alternatives: [], grammar: [{ quote: 'Yesterday I go to the office', fix: 'Yesterday I went to the office', issue: 'Past tense', explanation: 'Finished action.', time: 0 }], engine: { provider: 'mock', model: 'mock' } }
        : { ok: true, transcription: true };
      r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(body));
    });
    return;
  }
  let p = path.join(ROOT, decodeURIComponent(url));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);
const SITE = `http://localhost:${PORT}`;
/** A mono 16-bit wav; `loud(t)` is the loudness (0 to 1) at second t. */
function wav(seconds, loud, rate = 48000) {
  const k = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + k * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + k * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(k * 2, 40);
  for (let i = 0; i < k; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 220) * loud(i / rate) * 32000), 44 + i * 2);
  return b;
}
// The fake microphone: a tone as loud as a voice (not speech; what was "said" is the fixed text above).
const MIC = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lango-mic-')), 'mic.wav');
fs.writeFileSync(MIC, wav(20, (t) => 0.35 + 0.2 * Math.sin(t * 9)));

let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 500)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const seed = (lang) => ({ profile: { name: 'Sam', goal: 'professional', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, native: lang }, sessions: [], mastery: [], lang });
const ZOOM = [{ pid: 4242, path: '/Applications/zoom.us.app/Contents/MacOS/zoom.us' }];
const CHROME = [{ pid: 4343, path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }];

async function launch(lang) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lango-desktop-'));
  const probe = path.join(dir, 'mic.json');
  fs.writeFileSync(probe, '[]');
  const app = await electron.launch({ executablePath: ELECTRON, args: [APP, '--no-sandbox'], env: { ...process.env, LANGO_URL: SITE, LANGO_TEST: '1', LANGO_FAKE_PROBE: probe, LANGO_FAKE_MIC: MIC, LANGO_USER_DATA: path.join(dir, 'data') } });
  const find = async (part) => { for (let i = 0; i < 80; i++) { const w = app.windows().find((x) => x.url().includes(part)); if (w) return w; await sleep(100); } return null; };
  const page = await find(SITE);
  const small = await find('widget.html');
  page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  await page.waitForLoadState('load');
  await page.evaluate((s) => { localStorage.setItem('lango:tourSeen', '1'); localStorage.setItem('lango:v1', s); }, JSON.stringify(seed(lang)));
  await page.goto(`${SITE}/home`);
  await page.waitForFunction(() => document.body.innerText.length > 200, null, { timeout: 15000 });
  await page.evaluate(() => {
    window.__langoLivePartSec = 3; // parts of 3 seconds instead of 2 minutes, so the test does not take minutes
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.__mics = 0;
    navigator.mediaDevices.getUserMedia = (c) => { window.__mics++; return real(c); };
  });
  const st = () => app.evaluate(() => global.__lango.state());
  const until = async (f, ms = 12000) => { const end = Date.now() + ms; let s; do { s = await st(); if (f(s)) return s; await sleep(150); } while (Date.now() < end); return null; };
  const mic = (users) => fs.writeFileSync(probe, JSON.stringify(users));
  const fits = () => small.evaluate(() => ({ text: document.body.innerText, dir: document.documentElement.dir, lang: document.documentElement.lang, w: innerWidth, h: innerHeight, over: document.documentElement.scrollWidth - innerWidth, tall: document.documentElement.scrollHeight - innerHeight, cut: [...document.querySelectorAll('button:not([hidden])')].some((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().bottom > innerHeight) }));
  const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await sleep(250); await small.screenshot({ path: path.join(SHOTS, `${name}.png`) }).catch(() => {}); };
  return { app, page, small, st, until, mic, fits, shot };
}

(async () => {
  console.log('0. Electron itself: what a hidden window is told (plain Electron, without the test tool)');
  {
    const out = require('child_process').spawnSync(ELECTRON, ['--no-sandbox', path.join(APP, 'test', 'hidden-probe.js')], { encoding: 'utf8', timeout: 60000 }).stdout || '';
    const m = /PROBE (.*)/.exec(out); const r = m ? JSON.parse(m[1]) : null;
    check('hidden with the switch on: the page is told; with it off: it is kept awake', !!r && r.shown === 'visible' && r.hidden === 'hidden' && r.keptAwake === 'visible' && r.hiddenAgain === 'hidden', r || out.slice(-300));
  }

  console.log('A. Opening the app: Lango is shown, and nothing listens');
  const a = await launch('en');
  {
    const s = await a.st();
    check("Lango's web app is in the window", (await a.page.evaluate(() => document.body.innerText)).includes('Turn on Lango in your next meeting'));
    check('the page can talk to the frame, and the browser-only small window is off', await a.page.evaluate(() => typeof window.langoDesktop === 'object' && !('documentPictureInPicture' in window)));
    await sleep(1500);
    check('before any tap: coach off, no small window, no microphone, no AI call', !s.live.on && !s.widgetVisible && (await a.page.evaluate(() => window.__mics)) === 0 && api.length === 0, { s, api });
    check('the camera is refused', await a.page.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true }).then((m) => { m.getTracks().forEach((x) => x.stop()); return false; }, () => true)));
    await a.page.evaluate(() => { window.__mics = 0; });
    // With the coach off, a hidden window is told it is hidden, as a browser tab is. That is what ends a take or
    // a call with Santa when Lango's window is closed (those guards are the web app's own, tested elsewhere).
    const hide = (yes) => a.app.evaluate(({ BrowserWindow }, y) => { const w = BrowserWindow.getAllWindows().find((x) => x.getBounds().width > 400); if (y) w.hide(); else w.show(); }, yes);
    await hide(true); await sleep(300);
    check('coach off: a hidden window would be told it is hidden', (await a.st()).throttled === true);
    await hide(false); await sleep(300);
    check('the frame knows the page can report to it', (await a.st()).bridged === true);
  }

  console.log('B. Another app opens the microphone: the frame asks, and does nothing else');
  {
    a.mic(ZOOM);
    await sleep(2500);
    check('a few seconds of microphone are not yet a call', !(await a.st()).widgetVisible);
    const s = await a.until((x) => x.view === 'ask' && x.widgetVisible);
    check('then the small window asks, naming the app', !!s && s.model.title.includes('Zoom') && s.model.primary.label === 'Turn on Lango' && s.model.secondary.label === 'Not now', s && s.model);
    const f = await a.fits();
    check('nothing is cut off in it', f.w === 340 && f.over <= 0 && f.tall <= 0 && !f.cut && f.text.includes('Zoom'), f);
    await a.shot('ask-en');
    await sleep(1200);
    check('asking turned nothing on: coach off, no microphone, no AI call', !(await a.st()).live.on && (await a.page.evaluate(() => window.__mics)) === 0 && api.length === 0, api);
    await a.small.getByRole('button', { name: 'Not now' }).click();
    check('"Not now" closes the question', !!(await a.until((x) => !x.widgetVisible)));
    await sleep(1500);
    check('and it is not asked again during the same call', !(await a.st()).widgetVisible);
    a.mic([]);
    check('the call ends', !!(await a.until((x) => !x.call.active, 15000)));
    check('with the coach still off', !(await a.st()).live.on && api.length === 0);
  }

  console.log('C. The next call: "Turn on Lango" in the small window');
  {
    a.mic(CHROME);
    const asked = await a.until((x) => x.view === 'ask' && x.widgetVisible);
    check('a new call is asked about again', !!asked && asked.model.title.includes('Chrome'), asked && asked.model);
    await a.small.getByRole('button', { name: 'Turn on Lango' }).click();
    const s = await a.until((x) => x.live.on && x.live.listening);
    check('the tap turns the coach on, for this call', !!s && s.byCall && (await a.page.evaluate(() => window.__mics)) >= 1, s);
    check('the small window says it is listening, with the way to turn it off', !!s && s.widgetVisible && s.model.title === 'Lango is listening' && s.model.primary.label === 'Turn off' && s.model.sub.includes('headphones'), s && s.model);
    check("Lango's own page shows its sign too", await a.page.waitForFunction(() => document.body.innerText.includes('Live Coach is listening'), null, { timeout: 5000 }).then(() => true, () => false));
    const f = await a.fits();
    check('nothing is cut off in it', f.over <= 0 && f.tall <= 0 && !f.cut, f);
    await a.shot('on-en');

    await a.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w.getBounds().width > 400).hide(); });
    const hidden = await a.st();
    const before = api.filter((x) => x === 'transcribe').length;
    await sleep(8000);
    const after = api.filter((x) => x === 'transcribe').length;
    check("with Lango's window hidden, it keeps listening and sending parts", !hidden.mainVisible && after - before >= 2 && (await a.st()).live.listening, { mainVisible: hidden.mainVisible, before, after });
    check('coach on: the hidden page is kept awake', (await a.st()).throttled === false);
    check('the small window is still there', (await a.st()).widgetVisible);

    await a.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w.getBounds().width <= 400).close(); });
    await sleep(400);
    check('the small window cannot be closed while the coach is on', (await a.st()).widgetVisible);

    await a.small.getByRole('button', { name: 'Copy a note for the call' }).click();
    const c = await a.until((x) => x.model && x.model.sub.startsWith('Copied'));
    check('the note for the other people is copied', !!c && c.clipboard.includes('Lango AI') && c.clipboard.includes('my microphone'), c && c.clipboard);
    await a.shot('copied-en');
  }

  console.log('D. The call ends: the coach that was turned on for it goes off');
  {
    a.mic([]);
    const s = await a.until((x) => !x.live.on && x.view === 'ended', 15000);
    check('the coach is turned off and the small window says the call ended', !!s && s.widgetVisible && s.model.title.startsWith('The call ended'), s && s.model);
    await a.shot('ended-en');
    // Tapped at once, while the page may still be writing up the call: nothing may be lost.
    await a.page.evaluate(() => { window.__same = true; });
    await a.small.getByRole('button', { name: 'See how you did' }).click();
    const o = await a.until((x) => x.mainVisible && !x.widgetVisible);
    await a.page.waitForURL(/\/weekly/, { timeout: 8000 }).catch(() => {});
    check('"See how you did" opens Lango on the report, without loading the page again', !!o && /\/weekly/.test(a.page.url()) && (await a.page.evaluate(() => window.__same === true)), a.page.url());
    const done = await a.until((x) => x.live.saved >= 1, 20000);
    check('what was heard still becomes a conversation in the report', !!done && api.includes('analyze') && (await a.page.evaluate(() => JSON.parse(localStorage.getItem('lango:v1')).sessions.length)) >= 1, api.slice(-5));
    const mics = await a.page.evaluate(() => window.__mics);
    const sent = api.length;
    await sleep(7000);
    check('after that the microphone stays closed and nothing more is sent', api.length === sent && (await a.page.evaluate(() => window.__mics)) === mics, api.slice(sent));
  }

  console.log('E. Turned on by hand for the day: a call does not turn it off');
  {
    await a.page.goto(`${SITE}/home`);
    await a.page.waitForFunction(() => document.body.innerText.includes('Turn on Lango in your next meeting'), null, { timeout: 15000 });
    await a.page.evaluate(() => { window.__langoLivePartSec = 3; });
    await a.page.getByRole('button', { name: 'Turn on Lango in your next meeting' }).click();
    const s = await a.until((x) => x.live.on && x.widgetVisible);
    check("turned on in Lango's page: the small window appears as its sign", !!s && !s.byCall && s.model.title.startsWith('Lango is'), s);
    a.mic(ZOOM);
    const inCall = await a.until((x) => x.call.active);
    check('a call that starts now is not asked about (it is already on)', !!inCall && inCall.view === 'on');
    a.mic([]);
    await a.until((x) => !x.call.active, 15000);
    await sleep(600);
    check('and its end leaves the coach on', (await a.st()).live.on);
    await a.small.getByRole('button', { name: 'Turn off' }).click();
    const off = await a.until((x) => !x.live.on && !x.widgetVisible);
    check('"Turn off" in the small window turns it off and the window goes', !!off);
    check('and a hidden window is told it is hidden again', (await a.st()).throttled === true);
    check('no page error', a.page.errs.length === 0, a.page.errs);
  }
  await a.app.close();

  console.log('F. The other languages: the small window in its language and direction, nothing cut off');
  for (const lang of ['ar', 'fr', 'es', 'de']) {
    const b = await launch(lang);
    b.mic(ZOOM);
    const asked = await b.until((x) => x.view === 'ask' && x.widgetVisible);
    const f1 = asked ? await b.fits() : null;
    check(`${lang}: the question`, !!f1 && f1.lang === lang && f1.dir === (lang === 'ar' ? 'rtl' : 'ltr') && f1.over <= 0 && f1.tall <= 0 && !f1.cut && !f1.text.includes('Turn on Lango'), f1);
    if (lang === 'ar') await b.shot('ask-ar');
    await b.small.getByRole('button').first().click();
    const on = await b.until((x) => x.live.on && x.view === 'on');
    const f2 = on ? await b.fits() : null;
    check(`${lang}: listening`, !!f2 && f2.over <= 0 && f2.tall <= 0 && !f2.cut && !f2.text.includes('Turn off'), f2);
    if (lang === 'ar') await b.shot('on-ar');
    b.mic([]);
    const ended = await b.until((x) => x.view === 'ended' && !x.live.on, 15000);
    const f3 = ended ? await b.fits() : null;
    check(`${lang}: the call ended`, !!f3 && f3.over <= 0 && f3.tall <= 0 && !f3.cut, f3);
    await b.app.close();
  }

  server.close();
  console.log(bad ? `\n${bad} of ${n} checks FAILED` : `\nAll ${n} checks passed (mocked AI, fake microphone, and a made-up list of apps using the microphone; run on ${process.platform}, not on a Mac)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
