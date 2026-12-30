// Car mode (src/components/CarScreen.tsx) from "Start the drive" to the summary, with nothing pressed in between.
// MOCKED: every /api answer. The coach's voice is a tone of a known length, what the person "says" is a tone
// from a file, and what the transcription "heard" is written in each run below. No real AI and no real voice.
// REAL: the screen, its player, its recorder, the way it notices that an answer is over, the check of the
// answer, and what is saved to the learning profile.
// NOT A REAL PHONE OR CAR: Chromium on this machine. The "iphone" run only says it is an iPhone, so the app
// takes its iPhone path (one muted microphone connection); the strict sound rules of those phones are in
// santa-iphone.cjs and call-iphone.cjs, not here.
// Usage: node scripts/e2e/car.cjs <web export dir> [screenshot dir]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [ROOT, SHOTS] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/car.cjs <web export dir> [screenshot dir]'); process.exit(2); }
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
});

/** A mono 16-bit wav; `loud(t)` is the loudness (0 to 1) at second t. */
function wav(seconds, loud, rate = 16000) {
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 220) * loud(i / rate) * 32000), 44 + i * 2);
  return b;
}
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'car-'));
// The person: 2.5 seconds of talking, then 4 of quiet, again and again. And a person who says nothing.
const MIC = path.join(TMP, 'mic.wav');
fs.writeFileSync(MIC, wav(60, (t) => (t % 6.5 < 2.5 ? 0.35 + 0.25 * Math.sin(t * 9) : 0.001), 48000));
const SILENT = path.join(TMP, 'silent.wav');
fs.writeFileSync(SILENT, wav(60, () => 0.0005, 48000));
const LINE_SEC = 1.2;
const VOICE = wav(LINE_SEC, () => 0.3).toString('base64');
// The learner's own earlier recording, 6 seconds, kept in the browser as the app keeps it.
const OWN = wav(6, () => 0.3).toString('base64');

const DAY = 864e5;
const tx = 'We was playing football in the park. Yesterday I go to school by bus.';
const session = (own) => ({ id: 's1', createdAt: Date.now() - DAY, context: 'casual', source: 'voice', durationSec: 6, transcript: tx, segments: [{ start: 0, end: 6, text: tx }], words: [], wordCount: 14, target: 'en', ...(own ? { audio: 'idb:car-s1' } : null),
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Agreement', improved: '', alternatives: [],
    grammar: [{ quote: 'We was playing football', fix: 'We were playing football', issue: 'Agreement', explanation: 'Plural.', time: 0, ...(own ? { span: { start: 0.4, end: 1.9 } } : null) }, { quote: 'Yesterday I go to school', fix: 'Yesterday I went to school', issue: 'Past tense', explanation: 'Finished.', time: 3, ...(own ? { span: { start: 3, end: 4.6 } } : null) }] } });
const user = (lang, own, extra) => ({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 9 * DAY, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', native: lang, ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, ...extra }, sessions: [session(own)], mastery: [], lang });

/** A diary of what sounded and when the microphone was open. */
function diary() {
  const log = (window.__log = { lines: 0, own: 0, mics: 0, heardWhileTalking: 0 });
  const tracks = new Set();
  const playing = new Set();
  const sources = new Set();
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { const s = await gum(c); log.mics++; for (const t of s.getTracks()) tracks.add(t); return s; };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const el = this;
    if (el.tagName === 'AUDIO' && !el.srcObject && !el.__seen) { el.__seen = true; log.lines++; playing.add(el); el.addEventListener('ended', () => playing.delete(el)); el.addEventListener('pause', () => playing.delete(el)); }
    return play.call(el);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    // The coach's lines are 1.2 seconds long; anything else from the sound engine is the learner's own recording
    // (or, on the iPhone path, a line played through the call's output).
    if (Math.abs(this.buffer.duration - 1.2) < 0.05) log.lines++; else log.own++;
    sources.add(this);
    this.addEventListener('ended', () => sources.delete(this));
    return start.apply(this, a);
  };
  setInterval(() => {
    const talking = [...playing].some((e) => !e.paused && !e.ended && e.currentTime > 0.1) || sources.size > 0;
    // While anything is being played, nothing may reach the page from the microphone.
    if (talking && [...tracks].some((t) => t.readyState === 'live' && t.enabled)) log.heardWhileTalking++;
  }, 50);
  window.__mic = () => ({ live: [...tracks].some((t) => t.readyState === 'live'), open: [...tracks].some((t) => t.readyState === 'live' && t.enabled) });
}

let bad = 0;
const check = (name, ok, detail) => { if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 700)); };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1';

/** Opens the app as one learner. `answers`: what the transcription "hears", take after take. */
async function open(browser, o) {
  const ctx = await browser.newContext({ viewport: { width: o.width || 390, height: 760 }, isMobile: true, hasTouch: true, permissions: ['microphone'], deviceScaleFactor: SHOTS ? 2 : 1, ...(o.iphone ? { userAgent: IPHONE } : null) });
  const p = await ctx.newPage();
  const s = { p, ctx, errs: [], sent: 0, other: [], spoken: [], turns: [], wraps: 0 };
  p.on('pageerror', (e) => s.errs.push(e.message));
  await p.addInitScript(([u, own]) => {
    localStorage.setItem('lango:v1', JSON.stringify(u));
    localStorage.setItem('lango:tourSeen', '1');
    if (own) {
      const req = indexedDB.open('lango-audio', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('clips');
      req.onsuccess = () => { const bytes = Uint8Array.from(atob(own), (c) => c.charCodeAt(0)); req.result.transaction('clips', 'readwrite').objectStore('clips').put(new Blob([bytes], { type: 'audio/wav' }), 'car-s1'); };
    }
  }, [user(o.lang || 'en', !!o.own, { drive: { mode: o.mode || 'cards' }, ...o.profile }), o.own ? OWN : null]);
  await p.addInitScript(diary);
  await p.route(/\/api\//, async (r) => {
    const u = new URL(r.request().url()).pathname;
    const json = (x) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (u.endsWith('/speak')) { try { s.spoken.push(JSON.parse(r.request().postData()).text); } catch {} return json({ audio: VOICE, mimeType: 'audio/wav', voice: 'mock' }); }
    if (u.endsWith('/transcribe')) { const text = (o.answers || [])[s.sent++] ?? ''; return json({ text, duration: 2.5 }); }
    s.other.push(u);
    if (u.endsWith('/agent')) {
      // MOCKED coach: each turn of a conversation drive gets the next scripted answer of the run.
      let body = {};
      try { body = JSON.parse(r.request().postData()); } catch {}
      if (body.mode === 'drive') {
        s.turns.push(body);
        const next = (o.coach || [])[s.turns.length - 1];
        if (next?.delay) await new Promise((done) => setTimeout(done, next.delay));
        if (!next || next.fail) return r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'The coach is busy. Please try again.' }) });
        return json({ intent: 'none', mode: null, correction: null, weight: null, pronunciation: null, used: [], missed: [], done: false, ...next });
      }
      if (body.mode === 'wrap') {
        s.wraps++;
        if (o.noWrap) return r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'The coach is busy. Please try again.' }) });
        return json({ summary: 'You kept talking and fixed a past tense by yourself.', wins: ['You answered in full sentences.'], next: ['Keep an eye on the past tense after did not.'], practice: [], scores: { grammar: 6, vocabulary: 6, fluency: 7, clarity: 7 }, overall: 6.5 });
      }
    }
    return json({ ok: true });
  });
  await p.goto(`http://localhost:${server.address().port}/car`);
  await p.waitForFunction(() => /Drive Mode|وضع القيادة/.test(document.body.innerText), null, { timeout: 20000 });
  return s;
}
const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
const text = (p) => p.evaluate(() => document.body.innerText);
const stored = (p) => p.evaluate(() => { const d = JSON.parse(localStorage.getItem('lango:v1')); return (d.learning?.skills || []).map((k) => ({ id: k.id, right: k.right, wrong: k.wrong, attempts: k.attempts.map((a) => ({ via: a.via, ok: a.ok, audio: !!a.audio, prompt: a.prompt })) })); });
/** Waits, with nothing pressed, until the summary shows (or the time is up). Notes each state the screen showed. */
async function ride(s, ms, names) {
  const seen = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const x = await text(s.p);
    for (const w of ['Listen', 'Your turn', 'Checking...', 'Thinking...', 'Paused', 'Tap the', 'The microphone is on. Say the sentence.', 'The microphone is on. Answer when you are ready.']) if (x.includes(w)) { if (!seen.has(w) && names?.[w]) await shot(s.p, names[w]); seen.add(w); }
    if (x.includes('Your drive') && !x.includes('Making your report')) break;
    if (names?.until && x.includes(names.until)) break;
    await s.p.waitForTimeout(120);
  }
  return { seen, sec: Math.round((Date.now() - t0) / 1000) };
}

async function drive(browser) {
  console.log('\nA drive with the learner\'s own recording: a wrong try, then right, then right');
  const s = await open(browser, { own: true, answers: ['We was playing football.', 'Um, we were playing football.', 'Yesterday I went to school.'] });
  await shot(s.p, 'en-390-1-start');
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 110000, { Listen: 'en-390-2-listen', 'The microphone is on. Say the sentence.': 'en-390-3-your-turn', 'Checking...': 'en-390-4-checking' });
  await s.p.waitForTimeout(1200);
  const end = await text(s.p);
  await shot(s.p, 'en-390-5-summary');
  const log = await s.p.evaluate(() => window.__log);
  const mic = await s.p.evaluate(() => window.__mic());
  const skills = await stored(s.p);
  console.log(`  ${r.sec} s, ${s.sent} answers written down, ${s.spoken.length} voice lines asked for, own recording played ${log.own}x`);
  check('the drive runs to its summary with nothing pressed after Start', end.includes('Your drive') && end.includes('2 of 2 said right'), end.slice(0, 200));
  check('three answers were written down, and no AI was asked to check them', s.sent === 3 && s.other.length === 0, { sent: s.sent, other: s.other });
  check('the learner\'s own recording was played for both cards', log.own === 2, log);
  check('the coach said the right sentence, and said it again after the wrong try', s.spoken.includes('Say it like this: We were playing football') && s.spoken.includes('Almost. Listen again: We were playing football'), s.spoken);
  check('no line was asked for twice', new Set(s.spoken).size === s.spoken.length, s.spoken);
  check('the coach greets the learner by name and says nothing needs touching', s.spoken.some((x) => x.startsWith('Hi Sam. Car mode is on, and you do not need to touch anything.')), s.spoken[0]);
  check('the screen never asked for a tap', !r.seen.has('Paused') && !r.seen.has('Tap the'), [...r.seen]);
  check('both answers are saved with their recordings, as right', skills.length === 2 && skills.every((k) => k.right === 1 && k.wrong === 0 && k.attempts[0]?.ok && k.attempts[0].audio && k.attempts[0].via === 'voice'), skills);
  check('points come from the saved answers: +20', end.includes('+20 points'), end.slice(0, 200));
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('the microphone is closed after the drive', !mic.live, mic);
  check('the screen showed when the microphone was on', r.seen.has('The microphone is on. Say the sentence.') && r.seen.has('Listen'), [...r.seen]);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function words(browser) {
  console.log('\nNo recording kept, and the learner says "say it again", "skip" and "stop"');
  const s = await open(browser, { answers: ['Say it again.', 'Skip', 'Stop.'] });
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 90000);
  await s.p.waitForTimeout(800);
  const end = await text(s.p);
  const log = await s.p.evaluate(() => window.__log);
  const skills = await stored(s.p);
  console.log(`  ${r.sec} s, ${s.sent} answers written down`);
  check('with no recording the coach quotes the words', s.spoken.includes('You said: We was playing football') && log.own === 0, s.spoken);
  check('"stop" ends the drive, and "skip" is shown as skipped', end.includes('Your drive') && end.includes('Skipped') && end.includes('0 of 1 said right'), end.slice(0, 240));
  check('nothing was saved as an answer', skills.every((k) => k.attempts.length === 0), skills);
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function iphone(browser) {
  console.log('\nThe iPhone path (Chromium that says it is an iPhone): one microphone connection, muted between turns');
  const s = await open(browser, { iphone: true, own: true, answers: ['We were playing football.', 'Yesterday I go to school.', 'Yesterday I go to school.'] });
  const first = await text(s.p);
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 110000);
  await s.p.waitForTimeout(1200);
  const end = await text(s.p);
  const log = await s.p.evaluate(() => window.__log);
  const mic = await s.p.evaluate(() => window.__mic());
  const skills = await stored(s.p);
  console.log(`  ${r.sec} s, ${s.sent} answers written down, microphone connected ${log.mics}x`);
  check('the start screen says the phone shows its microphone sign for the whole drive', first.includes('microphone sign for the whole drive'), first.slice(0, 300));
  check('the drive ends by itself: one right, one left for another day', end.includes('1 of 2 said right') && end.includes('Comes back another day'), end.slice(0, 240));
  check('the card missed twice is saved as not yet right', skills.some((k) => k.wrong === 1 && k.attempts[0] && !k.attempts[0].ok), skills);
  check('the microphone was connected once', log.mics === 1, log.mics);
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('the microphone is disconnected after the drive', !mic.live, mic);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function noTap(browser) {
  console.log('\nOpening the page, and ending early');
  const s = await open(browser, { answers: ['We were playing football.'] });
  await s.p.waitForTimeout(3000);
  const log = await s.p.evaluate(() => window.__log);
  check('opening car mode starts nothing: no request, no microphone, no sound', s.sent === 0 && s.spoken.length === 0 && s.other.length === 0 && log.mics === 0 && log.lines === 0, { sent: s.sent, spoken: s.spoken.length, log });
  await s.p.getByText('Start the drive').click();
  await ride(s, 30000, { until: 'The microphone is on. Say the sentence.' });
  await s.p.getByRole('button', { name: 'End the drive' }).click();
  await s.p.waitForTimeout(1500);
  const end = await text(s.p);
  const mic = await s.p.evaluate(() => window.__mic());
  check('End the drive stops at once, sends nothing, and closes the microphone', end.includes('Your drive') && s.sent === 0 && !mic.live, { end: end.slice(0, 120), sent: s.sent, mic });
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function silence(browser) {
  console.log('\nA person who says nothing: the drive ends by itself, with no tap');
  const s = await open(browser, { answers: ['should never be asked'] });
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 150000);
  await s.p.waitForTimeout(1500);
  const end = await text(s.p);
  const mic = await s.p.evaluate(() => window.__mic());
  console.log(`  ${r.sec} s`);
  check('the coach says the sentence once more, then leaves the card', s.spoken.includes('I did not hear you. Say: We were playing football') && s.spoken.includes('I still cannot hear you. Next one.'), s.spoken);
  check('after two silent cards it says so and ends by itself, and nothing was sent', end.includes('Your drive') && s.sent === 0 && !mic.live && s.spoken.some((x) => x.startsWith('I cannot hear you, so we stop here')), { sent: s.sent, mic, spoken: s.spoken, end: end.slice(0, 120) });
  check('the screen never asked for a tap', !r.seen.has('Paused') && !/Tap the/.test(end), [...r.seen]);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

/** The page is hidden or shown again, as when another app comes in front. */
const hide = (p, hidden) => p.evaluate((h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);

async function leaving(browser) {
  console.log('\nLeaving the app for a moment in the middle of an answer');
  const s = await open(browser, { answers: ['We were playing football.', 'Yesterday I went to school.'] });
  await s.p.getByText('Start the drive').click();
  await ride(s, 30000, { until: 'The microphone is on. Say the sentence.' });
  await hide(s.p, true);
  await s.p.waitForTimeout(2500);
  const gone = await s.p.evaluate(() => window.__mic());
  const sentAway = s.sent;
  const saidAway = s.spoken.length;
  await s.p.waitForTimeout(2500);
  check('while the app is not in front the microphone is closed, and nothing is sent or said', !gone.live && sentAway === 0 && s.sent === 0 && s.spoken.length === saidAway, { gone, sent: s.sent });
  await hide(s.p, false);
  const r = await ride(s, 90000);
  await s.p.waitForTimeout(1000);
  const end = await text(s.p);
  const log = await s.p.evaluate(() => window.__log);
  check('back in the app it says so and goes on by itself to the end, with no tap', s.spoken.includes('Welcome back. Let us go on.') && end.includes('2 of 2 said right'), { spoken: s.spoken, end: end.slice(0, 120) });
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

const savedDrives = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1')).sessions.filter((x) => x.drive).map((x) => ({ source: x.source, words: x.wordCount, transcript: x.transcript, grammar: x.analysis.grammar.length, summary: x.analysis.summary, drive: x.drive })));
const profileNow = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1')).profile);

async function talk(browser) {
  console.log('\nA conversation about the learner\'s own mistakes: corrected, said again right, "speak slower", "end the session"');
  const s = await open(browser, { mode: 'mistakes', answers: ["I didn't went to the gym.", "Okay. I didn't go to the gym.", 'Can you speak slower please?', 'We were playing football with my brother.', "Let's end the session."],
    coach: [
      { reply: "Almost. Say: I didn't go to the gym. After didn't we use the base form. Can you say the whole sentence again?", correction: { said: "I didn't went", better: "I didn't go to the gym", why: 'After did not, the verb stays in its base form.', issue: 'Past tense' }, weight: 'repeat' },
      { reply: 'Perfect, that was right. What did you do after work?' },
      { reply: 'Of course, I will speak slower. What did you do after work?', intent: 'slower' },
      { reply: 'Nice, were playing, that was exactly right. Who won?', used: [0] },
      { reply: 'Good work today. Talk soon.', intent: 'end' },
    ] });
  // The learning profile is read from the phone after the first paint, so the line about it comes a moment later.
  await s.p.waitForFunction(() => /Lango will work on: |Lango knows no mistakes/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
  const first = await text(s.p);
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 150000, { 'The microphone is on. Answer when you are ready.': 'talk-390-2-your-turn', 'Thinking...': 'talk-390-3-thinking' });
  await s.p.waitForTimeout(1500);
  const end = await text(s.p);
  await shot(s.p, 'talk-390-4-report');
  const log = await s.p.evaluate(() => window.__log);
  const mic = await s.p.evaluate(() => window.__mic());
  const drives = await savedDrives(s.p);
  const skills = await stored(s.p);
  const prof = await profileNow(s.p);
  const d = drives[0]?.drive;
  console.log(`  ${r.sec} s, ${s.sent} answers written down, ${s.turns.length} coach turns, ${s.spoken.length} voice lines asked for`);
  check('the start screen names the mistakes it will work on, from the learner\'s own recordings', /Lango will work on: /.test(first), first.slice(-500));
  check('it runs to its report with nothing pressed after Start', end.includes('Your drive') && end.includes('CORRECTED DURING THE DRIVE'), end.slice(0, 300));
  check('the first line is fixed, so opening the drive asked no AI: five answers, five coach turns', s.turns.length === 5 && s.sent === 5, { turns: s.turns.length, sent: s.sent });
  check('each turn carries the kind of drive, the learner\'s own focus points and how much to correct', s.turns.every((x) => x.drive === 'mistakes' && x.focus.length === 2 && x.focus.every((f) => f.wrong && f.right) && x.fix === 'after' && x.history[x.history.length - 1].role === 'me'), s.turns[0]);
  check('the coach said hello by name and said how to stop', s.spoken.some((x) => x.startsWith('Hi Sam. Drive mode is on.') && x.includes('end the session')), s.spoken.slice(0, 2));
  check('the correction was said out loud, not shown', s.spoken.some((x) => x.includes("Say: I didn't go to the gym")), s.spoken);
  check('"speak slower" was understood and kept as the voice setting', prof.slowVoice === true, prof.slowVoice);
  check('the goodbye says what happened: one mistake fixed, and where the report is', s.spoken.some((x) => x.includes('You said one corrected sentence again, and got it right.') && x.includes('Your report is in Lango')), s.spoken[s.spoken.length - 1]);
  check('one drive is saved, once, as a conversation with its corrections', drives.length === 1 && drives[0].source === 'talk' && d.mode === 'mistakes' && d.turns === 5 && d.corrections.length === 1 && d.corrections[0].fixed === true && d.corrections[0].weight === 'repeat' && drives[0].grammar === 1 && s.wraps === 1, { drives, wraps: s.wraps });
  check('speaking time is the real length of the answers', d && d.spokeSec > 5 && d.spokeSec < d.totalSec, d && { spoke: d.spokeSec, total: d.totalSec });
  check('the focus point used right in a sentence of their own is counted, and saved to the learning profile', d && d.focus.some((f) => f.used === 1) && skills.some((k) => k.attempts.some((a) => a.via === 'voice' && a.ok)), { focus: d && d.focus, skills });
  check('the report shows the sentence said again right, and no comparison without an earlier drive', end.includes('You said it again, right') && !end.includes('COMPARED WITH YOUR LAST DRIVES'), end.slice(0, 600));
  check('the screen never asked for a tap', !r.seen.has('Paused') && !r.seen.has('Tap the'), [...r.seen]);
  check('the screen showed when the microphone was on', r.seen.has('The microphone is on. Answer when you are ready.') && r.seen.has('Listen'), [...r.seen]);
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('the microphone is closed after the drive', !mic.live, mic);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function menu(browser) {
  console.log('\n"Ask me when I start": the learner says they have a presentation, then "stop". The summary cannot be had');
  const s = await open(browser, { mode: 'ask', noWrap: true, answers: ['I have a presentation tomorrow, help me prepare.', 'It is about our new app for small shops.', 'Stop.'],
    coach: [
      { reply: "Let's get your presentation ready. What is it about?", intent: 'mode', mode: 'presentation' },
      { reply: 'A new app for small shops, nice. Who is the audience?' },
    ] });
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 120000);
  await s.p.waitForTimeout(1500);
  const end = await text(s.p);
  const drives = await savedDrives(s.p);
  const log = await s.p.evaluate(() => window.__log);
  console.log(`  ${r.sec} s, ${s.sent} answers written down, ${s.turns.length} coach turns`);
  check('the coach asks what to practise, and the answer in the learner\'s own words chooses the drive', s.spoken.some((x) => x.startsWith('What would you like to do?')) && s.turns[0]?.drive === 'menu' && s.turns[1]?.drive === 'presentation', { spoken: s.spoken, drives: s.turns.map((x) => x.drive) });
  check('the first lines of the preparation are sent as its setup', s.turns[1]?.setup?.some((m) => m.text.includes('What is it about?')), s.turns[1]?.setup);
  check('"stop" ends it at once on the phone: no coach turn for it', s.turns.length === 2 && s.sent === 3, { turns: s.turns.length, sent: s.sent });
  check('the drive is saved even though the summary could not be had, and the report says so', drives.length === 1 && drives[0].drive.mode === 'presentation' && end.includes('could not write a summary'), { drives, end: end.slice(0, 300) });
  check('what was said to the menu is not part of the practice', drives[0] && !drives[0].transcript.includes('help me prepare') && drives[0].transcript.includes('small shops'), drives[0]?.transcript);
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('the screen never asked for a tap', !r.seen.has('Paused') && !r.seen.has('Tap the'), [...r.seen]);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function trouble(browser) {
  console.log('\nThe coach cannot be reached during a conversation');
  const s = await open(browser, { mode: 'daily', answers: ['My day is good.', 'My day is good.'], coach: [{ fail: true }, { fail: true }] });
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 120000);
  await s.p.waitForTimeout(1200);
  const end = await text(s.p);
  const mic = await s.p.evaluate(() => window.__mic());
  const drives = await savedDrives(s.p);
  console.log(`  ${r.sec} s`);
  check('it asks for the answer once more, then says it cannot go on and ends by itself', s.spoken.includes('I did not hear you. Take your time, and answer when you can.') && s.spoken.some((x) => x.startsWith('I cannot go on right now')) && end.includes('Your drive') && !mic.live, { spoken: s.spoken, end: end.slice(0, 200) });
  check('what the learner said is still saved, once, with why the drive ended', drives.length === 1 && drives[0].drive.turns === 1 && drives[0].drive.ended === 'trouble' && drives[0].transcript === 'My day is good.', drives);
  check('the screen never asked for a tap', !r.seen.has('Paused') && !r.seen.has('Tap the'), [...r.seen]);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function quiet(browser) {
  console.log('\nA conversation with a person who says nothing: it ends by itself');
  const s = await open(browser, { mode: 'daily', answers: ['should never be asked'], coach: [] });
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 150000);
  await s.p.waitForTimeout(1200);
  const end = await text(s.p);
  const mic = await s.p.evaluate(() => window.__mic());
  console.log(`  ${r.sec} s`);
  check('the coach asks once more, then says so and ends by itself; nothing was sent', s.spoken.includes('I did not hear you. Take your time, and answer when you can.') && s.spoken.some((x) => x.startsWith('I still cannot hear you, so I am ending the drive')) && end.includes('Your drive') && s.sent === 0 && s.turns.length === 0 && !mic.live, { spoken: s.spoken, sent: s.sent, mic });
  check('the screen never asked for a tap', !r.seen.has('Paused') && !/Tap the/.test(end), [...r.seen]);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function away(browser) {
  console.log('\nLeaving the app while the coach is still thinking, and coming back before its answer arrives');
  const s = await open(browser, { mode: 'daily', answers: ['My day is good.', 'My day is very good.', 'Stop.'], coach: [{ reply: 'This late answer must never be said.', delay: 7000 }, { reply: 'Glad to hear it. What will you do tonight?' }] });
  await s.p.getByText('Start the drive').click();
  await ride(s, 40000, { until: 'Thinking...' });
  await hide(s.p, true);
  await s.p.waitForTimeout(1500);
  const draft = await savedDrives(s.p);
  const readEarly = await s.p.evaluate(() => { const d = JSON.parse(localStorage.getItem('lango:v1')); return d.sessions.filter((x) => x.drive).some((x) => (d.learning?.seen || []).includes(x.id)); });
  const gone = await s.p.evaluate(() => window.__mic());
  await hide(s.p, false);
  const r = await ride(s, 120000);
  await s.p.waitForTimeout(1500);
  const drives = await savedDrives(s.p);
  const log = await s.p.evaluate(() => window.__log);
  const all = await s.p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1')).sessions.length);
  console.log(`  ${r.sec} s, ${s.sent} answers written down, ${s.turns.length} coach turns`);
  check('what was said so far is saved the moment the app is left, and the microphone is closed', draft.length === 1 && draft[0].transcript === 'My day is good.' && !gone.live, { draft, gone });
  check('back in the app it says so, asks its question again and goes on by itself', s.spoken.includes('Welcome back. Let us go on.') && s.spoken.includes('Glad to hear it. What will you do tonight?'), s.spoken);
  const readLate = await s.p.evaluate(() => { const d = JSON.parse(localStorage.getItem('lango:v1')); return d.sessions.filter((x) => x.drive).every((x) => (d.learning?.seen || []).includes(x.id)); });
  check('the drive is read into the learning profile once, when it ends, not while it is only kept', !readEarly && readLate, { readEarly, readLate });
  check('the answer that arrived late is never said and changes nothing', !s.spoken.includes('This late answer must never be said.'), s.spoken);
  check('the answer said again is counted once: one session, one answer in it', all === 2 && drives.length === 1 && drives[0].drive.turns === 1 && drives[0].transcript === 'My day is very good.', { all, drives });
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function endThinking(browser) {
  console.log('\nEnd tapped while the coach is thinking, and asking for the mistake cards in a conversation');
  const s = await open(browser, { mode: 'daily', answers: ['My day is good so far.'], coach: [{ reply: 'Too late.', delay: 9000 }] });
  await s.p.getByText('Start the drive').click();
  await ride(s, 40000, { until: 'Thinking...' });
  await s.p.getByRole('button', { name: 'End the drive' }).click();
  await s.p.waitForTimeout(2500);
  const end = await text(s.p);
  const drives = await savedDrives(s.p);
  const mic = await s.p.evaluate(() => window.__mic());
  check('End stops at once, and the answer just given is in the saved drive', end.includes('Your drive') && drives.length === 1 && drives[0].transcript === 'My day is good so far.' && drives[0].drive.turns === 1 && !mic.live, { end: end.slice(0, 200), drives, mic });
  check('the summary is asked for once', s.wraps === 1, s.wraps);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();

  const c = await open(browser, { mode: 'daily', answers: ['Can we do my mistake cards instead?', 'We were playing football.', 'Yesterday I went to school.'], coach: [{ reply: 'Sure, here are your cards.', intent: 'mode', mode: 'cards' }] });
  await c.p.getByText('Start the drive').click();
  const r = await ride(c, 120000);
  await c.p.waitForTimeout(1500);
  const done = await text(c.p);
  const cd = await savedDrives(c.p);
  const skills = await stored(c.p);
  check('asked for in their own words, the mistake cards take over and run to the end with no AI', c.turns.length === 1 && done.includes('2 of 2 said right') && skills.every((k) => k.right === 1), { turns: c.turns.length, done: done.slice(0, 300), skills });
  check('the conversation before the cards is saved under its own kind of drive', cd.length === 1 && cd[0].drive.mode === 'daily', cd);
  check('the screen never asked for a tap', !r.seen.has('Paused') && !r.seen.has('Tap the'), [...r.seen]);
  check('no page errors', !c.errs.length, c.errs);
  await c.ctx.close();
}

async function looks(browser) {
  if (!SHOTS) return;
  for (const [lang, width] of [['ar', 390], ['en', 320]]) {
    const s = await open(browser, { lang, width, own: true, answers: ['We were playing football.', 'Yesterday I went to school.'] });
    await s.p.waitForTimeout(600);
    await shot(s.p, `${lang}-${width}-1-start`);
    await s.p.screenshot({ path: path.join(SHOTS, `${lang}-${width}-0-start-full.png`), fullPage: true });
    await s.p.locator('[role="button"]').filter({ hasText: lang === 'ar' ? 'ابدأ الرحلة' : 'Start the drive' }).click();
    const t0 = Date.now();
    let turn = false;
    while (Date.now() - t0 < 90000) {
      const x = await text(s.p);
      if (!turn && x.includes(lang === 'ar' ? 'الميكروفون يعمل' : 'The microphone is on')) { turn = true; await shot(s.p, `${lang}-${width}-3-your-turn`); }
      if (x.includes(lang === 'ar' ? 'رحلتك' : 'Your drive')) break;
      await s.p.waitForTimeout(150);
    }
    await s.p.waitForTimeout(1000);
    await shot(s.p, `${lang}-${width}-5-summary`);
    await s.ctx.close();
  }
}

const launch = (mic) => chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${mic}`, '--autoplay-policy=no-user-gesture-required'] });
server.listen(0, async () => {
  const run = async (f, b) => f(b).catch((e) => check(f.name, false, e.message.split('\n')[0]));
  let b = await launch(MIC);
  await Promise.all([run(drive, b), run(words, b)]);
  await Promise.all([run(iphone, b), run(noTap, b)]);
  await run(leaving, b);
  await Promise.all([run(talk, b), run(menu, b)]);
  await Promise.all([run(trouble, b), run(away, b)]);
  await run(endThinking, b);
  await run(looks, b);
  await b.close();
  b = await launch(SILENT);
  await Promise.all([run(silence, b), run(quiet, b)]);
  await b.close();
  server.close();
  console.log(bad ? `\n${bad} checks failed` : '\nall checks passed  (not a real phone or car, all AI answers and voices mocked)');
  process.exit(bad ? 1 : 0);
});
