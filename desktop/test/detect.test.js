const test = require('node:test');
const assert = require('node:assert');
const { START_MS, END_MS, appOf, others, idle, step } = require('../detect');

const ZOOM = { pid: 10, path: '/Applications/zoom.us.app/Contents/MacOS/zoom.us' };
const CHROME = { pid: 11, path: '/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Versions/1/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper' };
const SIRI = { pid: 12, path: '/System/Library/PrivateFrameworks/CoreSpeech.framework/corespeechd' };
const SAFARI = { pid: 13, path: '/System/Library/Frameworks/WebKit.framework/Versions/A/XPCServices/com.apple.WebKit.GPU.xpc/Contents/MacOS/com.apple.WebKit.GPU' };
const LANGO = { pid: 14, path: '/Applications/Lango AI.app/Contents/Frameworks/Lango AI Helper.app/Contents/MacOS/Lango AI Helper' };
const OWN = '/Applications/Lango AI.app';

/** Runs the looks one after the other and returns what happened, with the time of each. */
function run(looks) {
  let state = idle();
  const events = [];
  for (const [t, users] of looks) {
    const r = step(state, others(users, OWN), t);
    state = r.state;
    if (r.event) events.push({ t, ...r.event });
  }
  return { state, events };
}

test('an app is named by its outermost .app folder', () => {
  assert.equal(appOf(ZOOM.path), 'Zoom');
  assert.equal(appOf(CHROME.path), 'Chrome');
  assert.equal(appOf(SAFARI.path), 'Safari');
  assert.equal(appOf('/Applications/Slack.app/Contents/MacOS/Slack'), 'Slack');
  assert.equal(appOf('/usr/local/bin/ffmpeg'), '');
});

test('Lango itself, the system and programs without an app are not a call', () => {
  assert.deepEqual(others([LANGO, SIRI, { pid: 1, path: '/usr/local/bin/ffmpeg' }, { pid: 2 }, null], OWN), []);
  assert.deepEqual(others([ZOOM, LANGO, ZOOM, SAFARI], OWN), ['Zoom', 'Safari']);
  assert.deepEqual(others(undefined, OWN), []);
});

test('a call starts only after the microphone was held for a few seconds', () => {
  const { events } = run([[0, []], [1000, [ZOOM]], [3000, [ZOOM]], [1000 + START_MS, [ZOOM]], [20000, [ZOOM]]]);
  assert.deepEqual(events, [{ t: 1000 + START_MS, type: 'start', app: 'Zoom' }]);
});

test('a short blip of the microphone is not a call', () => {
  const { events, state } = run([[0, [CHROME]], [2000, [CHROME]], [3000, []], [9000, []]]);
  assert.deepEqual(events, []);
  assert.equal(state.phase, 'idle');
});

test('Lango listening by itself never looks like a call, and never keeps one alive', () => {
  assert.deepEqual(run([[0, [LANGO]], [60000, [LANGO]]]).events, []);
  const { events } = run([[0, [ZOOM, LANGO]], [START_MS, [ZOOM, LANGO]], [10000, [LANGO]], [10000 + END_MS, [LANGO]]]);
  assert.deepEqual(events.map((e) => e.type), ['start', 'end']);
});

test('the call ends only after the microphone stayed free, and a short gap does not end it', () => {
  const { events } = run([[0, [ZOOM]], [START_MS, [ZOOM]], [10000, []], [12000, [ZOOM]], [30000, []], [30000 + END_MS - 1, []], [30000 + END_MS, []]]);
  assert.deepEqual(events, [{ t: START_MS, type: 'start', app: 'Zoom' }, { t: 30000 + END_MS, type: 'end', app: 'Zoom' }]);
});

test('a second call after the first is noticed again', () => {
  const { events } = run([[0, [ZOOM]], [START_MS, [ZOOM]], [10000, []], [10000 + END_MS, []], [40000, [CHROME]], [40000 + START_MS, [CHROME]]]);
  assert.deepEqual(events.map((e) => `${e.type}:${e.app}`), ['start:Zoom', 'end:Zoom', 'start:Chrome']);
});
