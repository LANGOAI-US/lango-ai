// The small window's only link to the app: it is told what to show, and it says which button was pressed.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('widget', {
  onShow: (f) => ipcRenderer.on('widget:show', (_e, model) => f(model)),
  press: (id) => ipcRenderer.send('widget:press', String(id)),
  ready: () => ipcRenderer.send('widget:ready'),
});
