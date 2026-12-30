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
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, clipboard, session, screen, systemPreferences } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const detect = require('./detect');
const { LANGS, NOTICE, say } = require('./words');

const HOME = (process.env.LANGO_URL || 'https://lango-ai-alpha.vercel.app').replace(/\/$/, '');
const ORIGIN = new URL(HOME).origin;
/** Browser tests only (scripts/e2e/desktop.cjs): a fake microphone, and a file that plays the part of "which apps have the microphone". */
const TEST = process.env.LANGO_TEST === '1';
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

/** What the page last said about the Live Coach. Never on until the page says so. */
let live = { on: false, listening: false, saved: 0, note: '', lang: 'en' };
/** The call being noticed. answered: the person already said yes or no for this call. */
let call = { active: false, app: '', answered: false };
/** The coach was turned on from the question about a call, so the end of that call turns it off. */
let byCall = false;
/** A tap on "Turn on Lango" in the small window is on its way to the page. */
let pendingByCall = false;
/** What the small window shows: '' (hidden), 'ask', 'on', 'ended', 'mic'. */
let view = '';
let copied = false;
let copiedTimer = null;
let detectState = detect.idle();
let probe = { available: false, users: [] };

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
      // The page keeps listening and sending while its window is hidden behind a call or closed to the menu bar.
      backgroundThrottling: false,
    },
  });
  main.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) main.show(); });
  // Closing the window keeps Lango in the menu bar. Quit (menu, or Cmd+Q) really ends it.
  main.on('close', (e) => { if (!quitting) { e.preventDefault(); main.hide(); } });
  const wc = main.webContents;
  // Links to other sites open in the person's browser. Lango's window only ever shows Lango.
  wc.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => {
    if (originOf(url) === ORIGIN) return;
    e.preventDefault();
    if (/^https:\/\//.test(url)) shell.openExternal(url);
  });
  // The page is gone (reload, or it could not be reached): the coach in it is gone too.
  wc.on('did-start-navigation', (_e, _url, inPlace, mainFrame) => { if (mainFrame && !inPlace) pageGone(); });
  wc.on('render-process-gone', () => { pageGone(); if (!quitting) wc.reload(); });
  wc.on('did-fail-load', (_e, code, _desc, url, mainFrame) => {
    if (!mainFrame || code === -3 || originOf(url) !== ORIGIN) return; // -3: the load was replaced by another one
    const page = fs.readFileSync(path.join(__dirname, 'offline.html'), 'utf8').replace('href="#"', `href="${HOME}/"`);
    wc.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`);
  });
  wc.loadURL(`${HOME}/`);
}

function showMain(route) {
  if (!main || main.isDestroyed()) return;
  if (route && onLango()) main.webContents.loadURL(`${HOME}${route}`);
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

function pageGone() {
  pendingByCall = false;
  setLiveState({ on: false, listening: false, saved: 0, note: '', lang: live.lang });
}

/** The person's tap, passed to the page. Turning on may need their answer in Lango's window (the AI agreement). */
function command(c) {
  if (!onLango()) { showMain(); return; }
  main.webContents.send('lango:command', c);
  if (c === 'on') setTimeout(() => { if (!live.on && view !== 'mic') showMain(); }, 1500);
}

ipcMain.on('lango:state', (e, s) => {
  if (!fromLango(e) || !s || typeof s !== 'object') return;
  setLiveState({
    on: s.on === true, listening: s.listening === true,
    saved: Number.isFinite(s.saved) ? Math.max(0, Math.min(9999, Math.round(s.saved))) : 0,
    note: ['mic', 'lost', 'load'].includes(s.note) ? s.note : '',
    lang: LANGS.includes(s.lang) ? s.lang : 'en',
  });
});

ipcMain.on('lango:switched', (e, on, ok) => {
  if (!fromLango(e)) return;
  if (on && !ok) {
    const asked = pendingByCall;
    pendingByCall = false;
    // It could not be turned on. Say why where the person is looking.
    if (live.note === 'mic' && asked) { view = 'mic'; refresh(); } else if (!live.on) showMain();
  }
});

function setLiveState(next) {
  const was = live;
  live = next;
  if (next.on && !was.on) { byCall = pendingByCall; pendingByCall = false; view = 'on'; if (call.active) call.answered = true; }
  if (!next.on && was.on) {
    // Turned off by the person (here or in Lango), or by the end of the call (then 'ended' is already set).
    if (view === 'on') view = next.note === 'mic' ? 'mic' : '';
    byCall = false;
  }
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
  widget.on('close', (e) => { if (!quitting) { e.preventDefault(); if (!live.on) { view = ''; refresh(); } } });
  widget.webContents.on('will-navigate', (e) => e.preventDefault());
  widget.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  widget.loadFile(path.join(__dirname, 'widget.html'));
}

ipcMain.on('widget:ready', (e) => { if (widget && e.sender === widget.webContents) { widgetReady = true; refresh(); } });

ipcMain.on('widget:press', (e, id) => {
  if (!widget || e.sender !== widget.webContents) return;
  if (id === 'on') { call.answered = true; pendingByCall = true; command('on'); }
  else if (id === 'later') { call.answered = true; view = ''; refresh(); }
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
  else if (id === 'open') { const done = view === 'ended'; view = ''; refresh(); showMain(done ? '/weekly' : undefined); }
  else if (id === 'close') { view = ''; refresh(); }
});

/** What the small window says right now, in the app language. null: nothing to show. */
function model() {
  const base = { lang: live.lang, rtl: live.lang === 'ar' };
  const savedLine = live.saved === 1 ? t('1 conversation added to your report.') : live.saved > 1 ? t('{n} conversations added to your report.', { n: live.saved }) : '';
  if (live.on) {
    return { ...base, view: 'on', dot: live.listening ? 'live' : 'idle', title: live.listening ? t('Lango is listening') : t('Lango is paused'),
      sub: copied ? t('Copied. Paste it in the chat.') : live.note === 'lost' ? t('Part of what was heard could not be sent.') : savedLine || t('Wear headphones so it hears only you.'),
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
  tray.setImage(nativeImage.createFromPath(path.join(__dirname, 'assets', live.on ? 'tray-on.png' : 'tray.png')));
  tray.setToolTip(live.on ? (live.listening ? t('Lango is listening') : t('Lango is paused')) : 'Lango AI');
  const items = [
    { label: live.on ? (live.listening ? t('Lango is listening') : t('Lango is paused')) : t('Live Coach is off'), enabled: false },
    live.on ? { label: t('Turn off Live Coach'), click: () => command('off') } : { label: t('Turn on Live Coach'), click: () => command('on') },
    { type: 'separator' },
    { label: t('Open Lango'), click: () => showMain() },
    probe.available
      ? { label: t('Ask me when a call starts'), type: 'checkbox', checked: settings.askOnCall, click: (item) => { settings.askOnCall = item.checked; saveSettings(); if (!item.checked && view === 'ask') { view = ''; refresh(); } } }
      : { label: t('Noticing calls is not available on this computer yet'), enabled: false },
  ];
  if (MAC || process.platform === 'win32') {
    items.push({ label: t('Open Lango when I log in'), type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] }) });
  }
  items.push({ type: 'separator' }, { label: t('Quit Lango'), click: () => { quitting = true; app.quit(); } });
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
    if (!probe.available) return;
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
        else if (Array.isArray(msg.users)) { const first = !probe.available; probe.available = true; probe.users = msg.users; if (first) drawTray(); }
      } catch {}
    }
  });
  child.on('error', () => {});
  child.on('exit', () => {
    probe.users = [];
    if (quitting) return;
    // It stopped by itself: start it again a few times, then say that calls are not noticed.
    if (restarts < 3) setTimeout(() => runHelper(helper, restarts + 1), 5000);
    else { probe.available = false; drawTray(); }
  });
  app.on('before-quit', () => { try { child.kill(); } catch {} });
}

function callStarted(name) {
  call = { active: true, app: name, answered: live.on };
  // Only a question. The coach stays off until "Turn on Lango" is tapped.
  if (!live.on && settings.askOnCall) { view = 'ask'; refresh(); }
}

function callEnded() {
  call = { active: false, app: '', answered: false };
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
  app.on('before-quit', () => { quitting = true; });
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
if (TEST) global.__lango = { state: async () => ({ live, call, byCall, view, probe: { available: probe.available }, model: model(), widgetVisible: !!widget && widget.isVisible(), mainVisible: !!main && main.isVisible(), clipboard: String(await Promise.resolve(clipboard.readText()).catch(() => '')) }) };
