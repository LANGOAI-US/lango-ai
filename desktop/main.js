// Lango AI for the laptop. It is a frame around Lango's own web app, with three things a browser tab
// cannot do:
//  1. It stays running in the menu bar when its window is closed, so the Live Coach can keep listening.
//  2. It notices that a call started (another app opened the microphone) and ASKS whether to turn Lango on.
//     Noticing a call never turns the coach on: that still needs the person's tap, as everywhere in Lango.
//  3. It keeps a small window on top of the call while the coach is on, with the way to turn it off and a
//     note to copy for the other people in the call. When the call ends it turns the coach it started off.
// The frame hears nothing itself. The page listens (the same Live Coach as on the web), through this
// computer's microphone only. The frame is told: on, listening, how many conversations were saved.
// It logs nothing that was said, and nothing about which apps were used.
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, clipboard, session, screen, systemPreferences, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const detect = require('./detect');
const { LANGS, NOTICE, say } = require('./words');

/** Browser tests only (scripts/e2e/desktop.cjs): a fake microphone, and a file that plays the part of "which apps have the microphone". Never in an installed app. */
const TEST = !app.isPackaged && process.env.LANGO_TEST === '1';
const LIVE_SITE = 'https://lango-ai-alpha.vercel.app';
/** Another copy of the web app (a test link) can be opened while developing: https only, or this computer. An installed app always opens the live site. */
function siteFromEnv() {
  if (app.isPackaged || !process.env.LANGO_URL) return LIVE_SITE;
  try {
    const u = new URL(process.env.LANGO_URL);
    if (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return u.origin;
  } catch {}
  return LIVE_SITE;
}
const HOME = siteFromEnv();
const ORIGIN = new URL(HOME).origin;
const FAKE_PROBE = TEST ? process.env.LANGO_FAKE_PROBE || '' : '';
const MAC = process.platform === 'darwin';

// The web app opens its own small window in Chrome (Document Picture-in-Picture). Here the frame's window
// does that job, so the page must not open a second one.
app.commandLine.appendSwitch('disable-features', 'DocumentPictureInPictureAPI');
if (TEST) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  if (process.env.LANGO_FAKE_MIC) app.commandLine.appendSwitch('use-file-for-fake-audio-capture', process.env.LANGO_FAKE_MIC);
  if (process.env.LANGO_USER_DATA) app.setPath('userData', process.env.LANGO_USER_DATA);
}

let main = null;
let widget = null;
let widgetReady = false;
let tray = null;
let quitting = false;

/** What the page last said about the Live Coach. busy: another part of Lango (a take, a call with Santa) has the microphone. */
let live = { on: false, listening: false, saved: 0, note: '', lang: 'en', busy: false };
/** The page in the window has said hello (it carries DesktopBridge). Until then the frame knows nothing about the coach. */
let bridged = false;
/** The call being noticed. */
let call = { active: false, app: '' };
/** The coach was turned on from the question about a call, so the end of that call turns it off. */
let byCall = false;
/** A tap on "Turn on Lango" in the small window is on its way to the page. */
let pendingByCall = false;
let pendingTimer = null;
/** A "turn on" is on its way to the page: a second tap is not sent on top of it. */
let turningOn = 0;
let crashes = 0;
/** What the small window shows: '' (hidden), 'ask', 'on', 'ended', 'mic'. */
let view = '';
let copied = false;
let copiedTimer = null;
let detectState = detect.idle();
/** paused: the helper stopped and is being started again; until it speaks, nothing is concluded about the call. */
let probe = { available: false, users: [], paused: false };
/** The microphone is open or about to be: the sign must show. `on` goes false a moment before the microphone really closes. */
const active = (l = live) => l.on || l.listening;

const settingsFile = () => path.join(app.getPath('userData'), 'lango-desktop.json');
let settings = { askOnCall: true };
function loadSettings() {
  try { const s = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); if (typeof s.askOnCall === 'boolean') settings.askOnCall = s.askOnCall; } catch {}
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch {}
}

const t = (text, vars) => say(live.lang, text, vars);
const originOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };
const onLango = () => !!main && !main.isDestroyed() && originOf(main.webContents.getURL()) === ORIGIN;
const fromLango = (e) => !!main && !main.isDestroyed() && e.sender === main.webContents && !!e.senderFrame && e.senderFrame === main.webContents.mainFrame && originOf(e.senderFrame.url) === ORIGIN;

// ---------------------------------------------------------------- Lango's own window

function createMain() {
  main = new BrowserWindow({
    width: 1180, height: 800, minWidth: 380, minHeight: 560, show: false, title: 'Lango AI', backgroundColor: '#F6F6F9',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false,
      // A hidden window is told it is hidden, like a hidden browser tab, so a take or a call with Santa ends when
      // the window is closed. Only while the Live Coach alone is listening is that lifted (see throttle()).
      backgroundThrottling: true,
    },
  });
  main.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) main.show(); });
  // Closing the window keeps Lango in the menu bar. Quit (menu, or Cmd+Q) really ends it.
  main.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    main.hide();
    // A page that cannot tell the frame what it is doing is loaded afresh when its window is closed, so that
    // nothing in it keeps listening where no sign can show it.
    if (!bridged) main.webContents.reload();
  });
  const wc = main.webContents;
  // Links to other sites open in the person's browser. Lango's window only ever shows Lango.
  wc.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  const stay = (e, url) => {
    if (originOf(url) === ORIGIN) return;
    e.preventDefault();
    if (/^https:\/\//.test(url)) shell.openExternal(url);
  };
  wc.on('will-navigate', stay);
  wc.on('will-redirect', stay);
  // The page is gone (reload, or it could not be reached): the coach in it is gone too.
  wc.on('did-start-navigation', (_e, _url, inPlace, mainFrame) => { if (mainFrame && !inPlace) pageGone(); });
  wc.on('render-process-gone', () => { pageGone(); crashes += 1; if (!quitting && crashes <= 3) wc.reload(); });
  wc.on('did-fail-load', (_e, code, _desc, url, mainFrame) => {
    if (!mainFrame || code === -3 || originOf(url) !== ORIGIN) return; // -3: the load was replaced by another one
    const page = fs.readFileSync(path.join(__dirname, 'offline.html'), 'utf8').replace('href="#"', `href="${HOME}/"`);
    wc.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`);
  });
  wc.loadURL(`${HOME}/`);
}

function showMain() {
  if (!main || main.isDestroyed()) return;
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

function pageGone() {
  bridged = false;
  clearPending();
  setLiveState({ on: false, listening: false, saved: 0, note: '', lang: live.lang, busy: false });
}

function clearPending() {
  pendingByCall = false;
  turningOn = 0;
  clearTimeout(pendingTimer);
}

/**
 * Whether the hidden page is told that it is hidden. It is, except while the Live Coach alone is listening:
 * then the page must keep its timers and its network to send what it hears. When another part of Lango has
 * the microphone (a take, a call with Santa), the page is told again, and those stop as they do in a browser.
 */
function throttle() {
  if (main && !main.isDestroyed()) main.webContents.setBackgroundThrottling(!(active() && !live.busy));
}

/** The person's tap, passed to the page. Turning on may need their answer in Lango's window (the AI agreement). */
function command(c) {
  if (!onLango() || !bridged) { showMain(); return; }
  if (c === 'on') {
    if (live.on || Date.now() - turningOn < 30000) return;
    turningOn = Date.now();
    // Not on after a moment: the page is asking something first (the AI agreement). Show it.
    setTimeout(() => { if (turningOn && !live.on && view !== 'mic') showMain(); }, 2500);
  }
  main.webContents.send('lango:command', c);
}

ipcMain.on('lango:state', (e, s) => {
  if (!fromLango(e) || !s || typeof s !== 'object') return;
  bridged = true;
  setLiveState({
    busy: s.busy === true,
    on: s.on === true, listening: s.listening === true,
    saved: Number.isFinite(s.saved) ? Math.max(0, Math.min(9999, Math.round(s.saved))) : 0,
    note: ['mic', 'lost', 'load'].includes(s.note) ? s.note : '',
    lang: LANGS.includes(s.lang) ? s.lang : 'en',
  });
});

ipcMain.on('lango:switched', (e, on, ok, note) => {
  if (!fromLango(e) || !on) return;
  const asked = pendingByCall;
  if (ok) { turningOn = 0; return; }
  clearPending();
  // It could not be turned on. Say why where the person is looking.
  if (note === 'mic' && asked) { view = 'mic'; refresh(); } else if (!live.on) showMain();
});

function setLiveState(next) {
  const was = live;
  live = next;
  if (next.on && !was.on) { byCall = pendingByCall && call.active; clearPending(); view = 'on'; }
  if (!next.on && was.on) byCall = false;
  // Turned off by the person (here or in Lango), or by the end of the call (then 'ended' is already set).
  if (!active(next) && active(was) && view === 'on') view = next.note === 'mic' ? 'mic' : '';
  throttle();
  refresh();
}

// ---------------------------------------------------------------- the small window on top of the call

function createWidget() {
  widget = new BrowserWindow({
    width: 340, height: 132, show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: true, backgroundColor: '#1C2033', title: 'Lango AI', hiddenInMissionControl: true,
    webPreferences: { preload: path.join(__dirname, 'widget-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // Above other windows, on every desktop, and above a call that fills the screen.
  widget.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform !== 'win32') widget.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  const area = screen.getPrimaryDisplay().workArea;
  widget.setPosition(area.x + area.width - 340 - 20, area.y + 20);
  // It is the sign that Lango is listening: while the coach is on it cannot be closed, only moved.
  widget.on('close', (e) => { if (!quitting) { e.preventDefault(); if (!active()) { view = ''; refresh(); } } });
  // Hidden by something else (Hide in the app menu): while it has something to say, it comes back.
  widget.on('hide', () => { if (!quitting && model()) setTimeout(refresh, 0); });
  // Its page crashed: load it again, so the sign and "Turn off" are never a blank box.
  widget.webContents.on('render-process-gone', () => { widgetReady = false; if (!quitting) widget.webContents.reload(); });
  widget.webContents.on('will-navigate', (e) => e.preventDefault());
  widget.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  widget.loadFile(path.join(__dirname, 'widget.html'));
}

ipcMain.on('widget:ready', (e) => { if (widget && e.sender === widget.webContents) { widgetReady = true; refresh(); } });

ipcMain.on('widget:press', (e, id) => {
  if (!widget || e.sender !== widget.webContents) return;
  if (id === 'on') {
    if (pendingByCall || !call.active) return;
    pendingByCall = true;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pendingByCall = false; }, 60000);
    command('on');
  }
  else if (id === 'later') { view = ''; refresh(); }
  else if (id === 'off') { command('off'); }
  else if (id === 'notice') {
    // It says "Copied" only once the note really is on the clipboard.
    Promise.resolve(clipboard.writeText(t(NOTICE))).then(() => {
      copied = true;
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => { copied = false; refresh(); }, 4000);
      refresh();
    }, () => {});
  }
  else if (id === 'open') {
    // The report opens inside the page, without loading it again: it may still be writing up the call.
    if (view === 'ended' && onLango() && bridged) main.webContents.send('lango:command', 'report');
    view = '';
    refresh();
    showMain();
  }
  else if (id === 'close') { view = ''; refresh(); }
});

/** What the small window says right now, in the app language. null: nothing to show. */
function model() {
  const base = { lang: live.lang, rtl: live.lang === 'ar' };
  const savedLine = live.saved === 1 ? t('1 conversation added to your report.') : live.saved > 1 ? t('{n} conversations added to your report.', { n: live.saved }) : '';
  if (active()) {
    return { ...base, view: 'on', dot: live.listening ? 'live' : 'idle', title: live.listening ? t('Lango is listening') : t('Lango is paused'),
      sub: copied ? t('Copied. Paste it in the chat.') : live.note === 'lost' ? t('Part of what was heard could not be sent.') : savedLine || t('With headphones, it does not hear the other people in the call.'),
      primary: { id: 'off', label: t('Turn off') }, secondary: { id: 'notice', label: t('Copy a note for the call') } };
  }
  if (view === 'ask') return { ...base, view, dot: 'none', title: t('A call seems to have started in {app}.', { app: call.app }), sub: t('Turn on Lango to see how you speak in it.'), primary: { id: 'on', label: t('Turn on Lango') }, secondary: { id: 'later', label: t('Not now') } };
  if (view === 'ended') return { ...base, view, dot: 'idle', title: t('The call ended. Lango stopped listening.'), sub: savedLine || t('Open Lango to see how you did.'), primary: { id: 'open', label: t('See how you did') }, secondary: { id: 'close', label: t('Close') } };
  if (view === 'mic') return { ...base, view, dot: 'idle', title: t('Lango could not open the microphone.'), sub: t('Allow the microphone for Lango, then try again.'), primary: { id: 'open', label: t('Open Lango') }, secondary: { id: 'close', label: t('Close') } };
  return null;
}

function refresh() {
  const m = model();
  if (widget && !widget.isDestroyed() && widgetReady) {
    if (m) {
      widget.webContents.send('widget:show', m);
      // Without taking the keyboard away from the call.
      if (!widget.isVisible()) widget.showInactive();
    } else if (widget.isVisible()) widget.hide();
  }
  drawTray();
}

// ---------------------------------------------------------------- the menu bar

function drawTray() {
  if (!tray) return;
  const on = active();
  tray.setImage(nativeImage.createFromPath(path.join(__dirname, 'assets', on ? 'tray-on.png' : 'tray.png')));
  tray.setToolTip(on ? (live.listening ? t('Lango is listening') : t('Lango is paused')) : 'Lango AI');
  const items = [];
  // Until the page has said hello the frame does not know, so it does not say "off".
  if (bridged) {
    items.push(
      { label: on ? (live.listening ? t('Lango is listening') : t('Lango is paused')) : t('Live Coach is off'), enabled: false },
      on ? { label: t('Turn off Live Coach'), click: () => command('off') } : { label: t('Turn on Live Coach'), click: () => command('on') },
      { type: 'separator' },
    );
  }
  items.push(
    { label: t('Open Lango'), click: () => showMain() },
    probe.available
      ? { label: t('Ask me when a call starts'), type: 'checkbox', checked: settings.askOnCall, click: (item) => { settings.askOnCall = item.checked; saveSettings(); if (!item.checked && view === 'ask') { view = ''; refresh(); } } }
      : { label: t('Noticing calls is not available on this computer yet'), enabled: false },
  );
  if (MAC || process.platform === 'win32') {
    items.push({ label: t('Open Lango when I log in'), type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] }) });
  }
  items.push({ type: 'separator' }, { label: t('Quit Lango'), click: () => app.quit() });
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

// ---------------------------------------------------------------- noticing a call

/** Where this app is on disk, so its own microphone is never taken for a call. */
function ownRoot() {
  const exe = app.getPath('exe');
  const i = exe.indexOf('.app/');
  return i > 0 ? exe.slice(0, i + 4) : path.dirname(exe);
}

function startProbe() {
  if (FAKE_PROBE) {
    probe.available = true;
    setInterval(() => { try { probe.users = JSON.parse(fs.readFileSync(FAKE_PROBE, 'utf8')); } catch { probe.users = []; } }, 250);
  } else if (MAC) {
    // A small program that asks macOS which apps have the microphone open (native/mic-users.swift).
    const helper = app.isPackaged ? path.join(process.resourcesPath, 'mic-users') : path.join(__dirname, 'native', 'mic-users');
    if (fs.existsSync(helper)) runHelper(helper, 0);
  }
  const root = ownRoot();
  setInterval(() => {
    if (!probe.available || probe.paused) return;
    const r = detect.step(detectState, detect.others(probe.users, root), Date.now());
    detectState = r.state;
    if (r.event && r.event.type === 'start') callStarted(r.event.app);
    if (r.event && r.event.type === 'end') callEnded();
  }, TEST ? 250 : 1000);
}

function runHelper(helper, restarts) {
  let buf = '';
  let child;
  try { child = spawn(helper, [], { stdio: ['pipe', 'pipe', 'ignore'] }); } catch { return; }
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try {
        const msg = JSON.parse(line);
        if (msg.unsupported) { probe.available = false; probe.users = []; drawTray(); }
        else if (Array.isArray(msg.users)) { const first = !probe.available; probe.available = true; probe.paused = false; probe.users = msg.users; restarts = 0; if (first) drawTray(); }
      } catch {}
    }
  });
  child.on('error', () => {});
  child.on('exit', () => {
    // Not knowing is not "the call ended": nothing is concluded until the helper speaks again.
    probe.paused = true;
    if (quitting) return;
    // It stopped by itself: start it again a few times, then say that calls are not noticed.
    if (restarts < 3) setTimeout(() => runHelper(helper, restarts + 1), 5000);
    else { probe.available = false; drawTray(); }
  });
  app.on('before-quit', () => { try { child.kill(); } catch {} });
}

function callStarted(name) {
  call = { active: true, app: name };
  // Only a question. The coach stays off until "Turn on Lango" is tapped.
  if (!active() && settings.askOnCall) { view = 'ask'; refresh(); }
}

function callEnded() {
  call = { active: false, app: '' };
  // A "Turn on Lango" that was still waiting for an answer in Lango's window no longer belongs to a call.
  pendingByCall = false;
  clearTimeout(pendingTimer);
  if (view === 'ask') view = '';
  // The coach that was turned on for this call ends with it. One turned on for the day stays on.
  if (live.on && byCall) { view = 'ended'; command('off'); }
  refresh();
}

// ---------------------------------------------------------------- start

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showMain());
  // Quitting while it listens loses what has not been written up yet: ask first.
  let sure = false;
  app.on('before-quit', (e) => {
    if (active() && !sure && !TEST) {
      e.preventDefault();
      dialog.showMessageBox({ type: 'question', message: t('Lango is listening'), detail: t('If you quit now, what it has not written up yet is lost.'), buttons: [t('Quit Lango'), t('Keep listening')], defaultId: 1, cancelId: 1 })
        .then((r) => { if (r.response === 0) { sure = true; app.quit(); } });
      return;
    }
    quitting = true;
  });
  app.on('activate', () => showMain());
  // It lives in the menu bar: closing every window does not end it.
  app.on('window-all-closed', () => {});
  app.on('web-contents-created', (_e, wc) => { wc.on('will-attach-webview', (e) => e.preventDefault()); });

  app.whenReady().then(() => {
    loadSettings();
    const ses = session.defaultSession;
    // Lango's own address may use the microphone (never the camera), copy text and show notifications.
    // Nothing else, and no other address, is given anything.
    const ALLOWED = ['media', 'clipboard-sanitized-write', 'notifications', 'fullscreen'];
    ses.setPermissionCheckHandler((_wc, permission, origin) => originOf(origin) === ORIGIN && ALLOWED.includes(permission));
    ses.setPermissionRequestHandler(async (wc, permission, done, details) => {
      const ours = !!main && wc === main.webContents && originOf(details.requestingUrl || wc.getURL()) === ORIGIN;
      if (!ours || !ALLOWED.includes(permission)) return done(false);
      if (permission !== 'media') return done(true);
      if ((details.mediaTypes || []).includes('video')) return done(false);
      // macOS asks the person once whether Lango may use the microphone.
      if (MAC) { try { return done(await systemPreferences.askForMediaAccess('microphone')); } catch { return done(false); } }
      done(true);
    });

    createMain();
    createWidget();
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')));
    tray.on('click', () => { if (!MAC) showMain(); });
    drawTray();
    startProbe();
  });
}

// For the browser test only: lets it read what the frame believes, without touching the screen.
if (TEST) global.__lango = { state: async () => ({ live, call, byCall, view, bridged, throttled: !!main && main.webContents.getBackgroundThrottling(), probe: { available: probe.available }, model: model(), widgetVisible: !!widget && widget.isVisible(), mainVisible: !!main && main.isVisible(), clipboard: String(await Promise.resolve(clipboard.readText()).catch(() => '')) }) };
