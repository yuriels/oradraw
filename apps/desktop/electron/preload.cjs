const { contextBridge, ipcRenderer } = require('electron');

const versionArg = process.argv.find((arg) => arg.startsWith('--oradraw-version='));
const version = versionArg ? versionArg.slice('--oradraw-version='.length) : '';

contextBridge.exposeInMainWorld('oradrawDesktop', {
  isDesktop: true,
  platform: process.platform,
  version,
  saveFile: (name, data) => ipcRenderer.invoke('oradraw:save-file', String(name), data),
  checkUpdate: (query) => {
    const source = typeof query === 'string' ? query : query && typeof query.source === 'string' ? query.source : '';
    return ipcRenderer.invoke('oradraw:check-update', source);
  },
  onMenuAction: (callback) => {
    if (typeof callback !== 'function') return undefined;
    const listener = (_event, action) => callback(String(action));
    ipcRenderer.on('oradraw:menu-action', listener);
    return () => ipcRenderer.removeListener('oradraw:menu-action', listener);
  },
  reportMenuState: (state) =>
    ipcRenderer.send('oradraw:menu-state', {
      theme: String(state && state.theme ? state.theme : ''),
      lang: String(state && state.lang ? state.lang : ''),
      nav: Array.isArray(state && state.nav)
        ? state.nav.map((group) => ({
            label: String(group && group.label ? group.label : ''),
            tools: Array.isArray(group && group.tools)
              ? group.tools.map((tool) => ({
                  id: String(tool && tool.id ? tool.id : ''),
                  label: String(tool && tool.label ? tool.label : ''),
                }))
              : [],
          }))
        : undefined,
    }),
});
