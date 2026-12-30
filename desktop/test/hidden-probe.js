// Run by scripts/e2e/desktop.cjs with plain Electron (the test tool itself keeps pages "visible", so it cannot
// see this). It prints whether a hidden window is told it is hidden, with the switch main.js uses.
const { app, BrowserWindow } = require('electron');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 900, height: 600, webPreferences: { backgroundThrottling: true } });
  await w.loadURL('data:text/html,<p>probe</p>');
  const vis = () => w.webContents.executeJavaScript('document.visibilityState');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { shown: await vis() };
  w.hide(); await wait(600); out.hidden = await vis();
  w.webContents.setBackgroundThrottling(false); await wait(300); out.keptAwake = await vis();
  w.webContents.setBackgroundThrottling(true); await wait(300); out.hiddenAgain = await vis();
  console.log(`PROBE ${JSON.stringify(out)}`);
  app.exit(0);
});
