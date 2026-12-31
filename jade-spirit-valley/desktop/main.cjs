const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ORIGIN = 'app://realm', ROOT = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '../dist');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.commandLine.appendSwitch('force_high_performance_gpu');

/** @type {BrowserWindow | undefined} */
let win;

function serve(request) {
  const url = new URL(request.url), file = path.join(ROOT, decodeURIComponent(url.pathname));
  if (url.host !== 'realm' || !file.startsWith(ROOT + path.sep)) return new Response(null, { status: 404 });
  return net.fetch(pathToFileURL(file).href).catch(() => new Response(null, { status: 404 }));
}

function open() {
  win = new BrowserWindow({ width: 1280, height: 720, minWidth: 640, minHeight: 400, show: false, backgroundColor: '#09100d', autoHideMenuBar: true, webPreferences: { spellcheck: false } });
  const page = win.webContents;
  page.setUserAgent(`${page.getUserAgent()} ImmortalRealmApp`);
  page.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' }; });
  page.on('will-navigate', (e) => { if (!e.url.startsWith(`${ORIGIN}/`)) e.preventDefault(); });
  page.on('before-input-event', (e, key) => {
    if (key.type === 'keyDown' && (key.key === 'F11' || (key.key === 'Enter' && key.alt))) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('closed', () => { win = undefined; });
  void win.loadURL(`${ORIGIN}/index.html`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    // the default menu would take Ctrl+W and Ctrl+R away from walking and sprinting players
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'togglefullscreen' }] }]) : null);
    const allowed = new Set(['pointerLock', 'fullscreen']);
    session.defaultSession.setPermissionRequestHandler((_page, permission, done) => done(allowed.has(permission)));
    protocol.handle('app', serve);
    open();
  });
}
