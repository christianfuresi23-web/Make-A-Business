// Desktop shell (Windows .exe): one window, no menu bar, keeps running when minimised so the host's game goes on.
const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { pickRelease, updateScript } = require('./updater.cjs');
const { googleSignIn } = require('./oauth.cjs');

const REPO = 'christianfuresi23-web/Make-A-Business';
const UA = { 'User-Agent': 'MakeABusiness-updater', Accept: 'application/vnd.github+json' };

app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
// Old or blocklisted graphics drivers: still try the GPU, and fall back to software WebGL instead of failing.
// Only the game's own local files are ever loaded in this window.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

let win = null;

function create() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1366,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'Make A Business',
    backgroundColor: '#120d22',
    icon: path.join(__dirname, '..', 'dist', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); event.preventDefault(); }
    if (input.key === 'I' && input.control && input.shift) win.webContents.toggleDevTools();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

// ------------------------------------------------------------------ self-update (portable .exe)
// The portable .exe lives wherever the player put it (PORTABLE_EXECUTABLE_FILE): the new version is
// downloaded next to it; when the game closes a small script removes the old file and starts the new one.
let update = null; // { latest, url, name, file }

ipcMain.handle('update:check', async () => {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: UA });
    if (!res.ok) return { ok: false, status: res.status };
    const info = pickRelease(await res.json(), app.getVersion());
    update = info.available ? info : null;
    return { ok: true, current: app.getVersion(), ...info, portable: !!process.env.PORTABLE_EXECUTABLE_FILE };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

ipcMain.handle('update:download', async (event) => {
  if (!update) throw new Error('no update');
  const exe = process.env.PORTABLE_EXECUTABLE_FILE;
  let dir = exe ? path.dirname(exe) : os.tmpdir();
  try { fs.accessSync(dir, fs.constants.W_OK); } catch { dir = os.tmpdir(); }
  const finalExe = path.join(dir, update.name);
  const same = exe && path.resolve(finalExe).toLowerCase() === path.resolve(exe).toLowerCase();
  const file = same ? `${finalExe}.new` : finalExe;
  const part = `${file}.part`;
  const res = await fetch(update.url, { headers: { 'User-Agent': UA['User-Agent'] }, redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
  const total = Number(res.headers.get('content-length')) || update.size || 0;
  const out = fs.createWriteStream(part);
  const reader = res.body.getReader();
  let got = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
    const f = total ? got / total : 0;
    if (f - last > 0.01) { last = f; event.sender.send('update:progress', f); }
  }
  await new Promise((r, j) => { out.on('error', j); out.end(r); });
  fs.rmSync(file, { force: true });
  fs.renameSync(part, file);
  update.file = file; update.finalExe = same ? exe : finalExe;
  event.sender.send('update:progress', 1);
  return true;
});

ipcMain.handle('update:install', () => {
  const exe = process.env.PORTABLE_EXECUTABLE_FILE;
  if (!update?.file || !exe) return false;
  const script = path.join(os.tmpdir(), `mab-update-${Date.now()}.cmd`);
  fs.writeFileSync(script, updateScript(exe, update.file, update.finalExe));
  spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  setTimeout(() => app.quit(), 300);
  return true;
});

// ------------------------------------------------------------------ "Continue with Google" (see oauth.cjs)
let googleAbort = null;

ipcMain.handle('account:google', async (_event, opts) => {
  const clientId = String(opts?.clientId || '');
  const clientSecret = String(opts?.clientSecret || '');
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId) || !clientSecret) return { ok: false, code: 'not-configured' };
  googleAbort?.abort();
  const ctrl = new AbortController();
  googleAbort = ctrl;
  const page = opts?.page || {};
  try {
    const tokens = await googleSignIn({
      clientId,
      clientSecret,
      signal: ctrl.signal,
      openExternal: (url) => shell.openExternal(url),
      text: { ok: String(page.ok || ''), fail: String(page.fail || '') },
    });
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    return { ok: true, idToken: tokens.idToken };
  } catch (e) {
    return { ok: false, code: (e && e.code) || 'exchange' };
  } finally {
    if (googleAbort === ctrl) googleAbort = null;
  }
});

ipcMain.handle('account:google-cancel', () => {
  googleAbort?.abort();
  return true;
});

// a second copy of the game would fight over the same save files: focus the open one instead
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(create);
  app.on('window-all-closed', () => app.quit());
}
