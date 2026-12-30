// Runs inside Lango's own window, before the page. It gives the page three small functions and nothing
// else of the computer: say whether the Live Coach is on, say how a switch went, and hear "on", "off" or "show the report"
// from the buttons of the frame. The frame ignores anything that does not come from Lango's own address.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('langoDesktop', {
  state: (s) => ipcRenderer.send('lango:state', s),
  switched: (on, ok, note) => ipcRenderer.send('lango:switched', !!on, !!ok, String(note || '')),
  onCommand: (f) => {
    const h = (_e, c) => { if (c === 'on' || c === 'off' || c === 'report') f(c); };
    ipcRenderer.on('lango:command', h);
    return () => ipcRenderer.removeListener('lango:command', h);
  },
});
