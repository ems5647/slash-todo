const { app, BrowserWindow, Menu, ipcMain, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const WIDTH = 480; // starting width; the window can be resized from there
const MIN_HEIGHT = 320;
// Everything (text, checkboxes, spacing) scales together, between these limits
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.8;
// Text size (Ctrl/Cmd + = / - / scroll) changes only the text, never the window or anything else
const TEXT_STEP = 1.1; // one press
const TEXT_MIN = 0.85; // smallest text: 85% of normal
const TEXT_MAX = 1.6; // biggest text: 160% of normal (the title grows much less, see src/app.js)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isMac = process.platform === 'darwin';

// Outer background + title-bar symbol color for each theme (matches src/styles.css)
const THEMES = {
  blush: { bg: '#F7DCD6', symbol: '#3E2B2B' },
  winter: { bg: '#DCE8F6', symbol: '#25364F' },
};

// ---------- Storage: one small JSON file in the app's user-data folder ----------

const dataFile = () => path.join(app.getPath('userData'), 'todos.json');

// The app used to be called "Little List", and Electron names the data folder after the app.
// On the first run under the new name, copy the old list over (the old file stays as a backup).
function bringOverOldList() {
  const file = dataFile();
  const usingDefaultFolder = path.dirname(file) === path.join(app.getPath('appData'), app.getName());
  if (!usingDefaultFolder || fs.existsSync(file)) return;
  const old = path.join(app.getPath('appData'), 'Little List', 'todos.json');
  try {
    if (fs.existsSync(old)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.copyFileSync(old, file);
    }
  } catch (err) {
    console.error('Could not copy tasks from Little List', err);
  }
}

function readData() {
  try {
    return sanitize(JSON.parse(fs.readFileSync(dataFile(), 'utf8')));
  } catch {
    return null; // first run, or unreadable file: the window starts with the sample list
  }
}

function sanitize(data) {
  if (!data || typeof data !== 'object') return null;
  const theme = Object.hasOwn(THEMES, data.theme) ? data.theme : 'blush';
  const tasks = Array.isArray(data.tasks)
    ? data.tasks
        .filter((t) => t && typeof t.id === 'string' && typeof t.text === 'string')
        .map((t) => ({ id: t.id.slice(0, 64), text: t.text.slice(0, 500), done: t.done === true }))
    : [];
  return { theme, tasks, float: data.float === true };
}

function writeData(data) {
  const clean = sanitize(data);
  if (!clean) return;
  const file = dataFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2));
  fs.renameSync(tmp, file); // atomic swap so a crash mid-write never corrupts the list
}

// ---------- App icon: follows the theme ----------

const icons = {};
function themeIcon(theme) {
  icons[theme] ??= nativeImage.createFromPath(path.join(__dirname, 'assets', `icon-${theme}.png`));
  return icons[theme];
}

function applyIcon(w, theme) {
  const icon = themeIcon(theme);
  if (icon.isEmpty()) return;
  if (isMac) app.dock?.setIcon(icon);
  else w.setIcon(icon);
}

// ---------- Window size: remembered between launches ----------
// Until you resize the window yourself, it grows and shrinks to fit the list ("fit" mode).
// Once you resize, maximize or go full screen, it keeps the size you chose.
// Ctrl+= / Ctrl+- (or Ctrl+scroll) make the text bigger or smaller on top of that.
// Ctrl+0 (Cmd+0 on Mac) goes back to normal text size, fitted to the list.

const stateFile = () => path.join(app.getPath('userData'), 'window.json');

function readWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const num = (v) => (Number.isFinite(v) ? Math.round(v) : undefined);
    return {
      sized: s.sized === true,
      textScale: Number.isFinite(s.textScale) ? clamp(s.textScale, TEXT_MIN, TEXT_MAX) : 1,
      x: num(s.x),
      y: num(s.y),
      width: num(s.width),
      height: num(s.height),
      maximized: s.maximized === true,
      fullscreen: s.fullscreen === true,
    };
  } catch {
    return { sized: false, textScale: 1 };
  }
}

function writeWindowState(state) {
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(state, null, 2));
  } catch (err) {
    console.error('Could not save window size', err);
  }
}

// Only reuse a saved position if it's still on one of the connected screens
function onSomeScreen(b) {
  if (b.x === undefined || b.y === undefined) return false;
  return screen.getAllDisplays().some(({ workArea: a }) =>
    b.x + 40 < a.x + a.width && b.x + (b.width ?? WIDTH) - 40 > a.x && b.y >= a.y - 10 && b.y + 40 < a.y + a.height,
  );
}

// ---------- Window ----------

let win;

let windowState = { sized: false, textScale: 1 };

function createWindow() {
  const saved = readData();
  const theme = THEMES[saved?.theme] ? saved.theme : 'blush';
  windowState = readWindowState();
  const restore = windowState.sized && windowState.width && windowState.height;
  const position = onSomeScreen(windowState) ? { x: windowState.x, y: windowState.y } : {};

  win = new BrowserWindow({
    width: restore ? windowState.width : WIDTH,
    height: restore ? windowState.height : 600,
    ...position,
    minWidth: Math.round(WIDTH * MIN_ZOOM),
    minHeight: Math.round(MIN_HEIGHT * MIN_ZOOM),
    useContentSize: true,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    icon: themeIcon(theme),
    show: false,
    title: 'Slash Todo',
    backgroundColor: THEMES[theme].bg,
    // No system title bar: minimize / maximize / close live inside the card (see src/index.html)
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  // The page is local-only: never navigate away or open new windows
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // "Float": stay above other windows, if that was switched on last time
  if (saved?.float) win.setAlwaysOnTop(true, 'floating');

  applyIcon(win, theme);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  // Show once the page has sized the window to fit its content (fallback after 1.5s)
  const w = win;
  const reveal = () => {
    if (w.isDestroyed() || w.isVisible()) return;
    if (windowState.maximized) w.maximize();
    w.show();
    if (windowState.fullscreen) w.setFullScreen(true);
  };
  w.once('ready-to-show', () => setTimeout(reveal, windowState.sized ? 0 : 1500));
  w.webContents.once('ipc-message', (_e, channel) => channel === 'window:fit' && setTimeout(reveal, 30));
  w.webContents.on('did-finish-load', () => {
    sendSized(w);
    scaleToWindow(w, true); // the page starts without knowing the zoom, so always tell it
    sendTextScale(w);
  });
  w.webContents.setVisualZoomLevelLimits(1, 1); // no pinch-zoom; text size goes through changeTextSize

  // Dragging an edge or corner means "I'll pick the size": stop fitting the list
  w.on('will-resize', () => setSized(w, true));
  w.on('maximize', () => setSized(w, true));
  w.on('enter-full-screen', () => setSized(w, true));
  // Tell the page, so the maximize button can switch to "restore"
  const sendMaximized = () => !w.isDestroyed() && w.webContents.send('window:maximized', w.isMaximized() || w.isFullScreen());
  for (const event of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) w.on(event, sendMaximized);
  w.webContents.on('did-finish-load', sendMaximized);
  w.on('resize', () => {
    scaleToWindow(w);
    rememberSoon(w);
  });
  // Tell the page how far the window just moved, so the card can wobble a little (src/app.js)
  let last = w.getBounds();
  w.on('move', () => {
    rememberSoon(w);
    const now = w.getBounds();
    // At 125%/150% display scaling Windows reports the size ±1px while moving; that still counts as a move
    const sameSize = Math.abs(now.width - last.width) <= 2 && Math.abs(now.height - last.height) <= 2;
    if (sameSize && !w.isMaximized() && !w.isFullScreen()) {
      w.webContents.send('window:moved', { dx: now.x - last.x, dy: now.y - last.y });
    }
    last = now;
  });
  w.on('resize', () => (last = w.getBounds()));

  // Mac: the page only hears about the new position after a drag ends, so while the window is being
  // dragged, read its position every frame here and pass it along (for the jiggle).
  if (isMac) {
    let timer = null;
    let prev = null;
    let stillFor = 0;
    const track = () => {
      if (timer) return;
      prev = null;
      stillFor = 0;
      timer = setInterval(() => {
        if (w.isDestroyed()) return clearInterval(timer);
        const [x, y] = w.getPosition();
        const same = prev && prev[0] === x && prev[1] === y;
        stillFor = same ? stillFor + 16 : 0;
        if (!same) {
          if (!prev) w.webContents.send('window:moved', { dx: 0, dy: 0 });
          w.webContents.send('window:position', { x, y });
        }
        prev = [x, y];
        if (stillFor > 400) {
          clearInterval(timer);
          timer = null;
        }
      }, 16);
    };
    w.on('will-move', track);
    w.on('move', track);
  }
  w.on('leave-full-screen', () => rememberSoon(w));
  w.on('unmaximize', () => rememberSoon(w));
  w.on('close', () => remember(w));

  // Ctrl/Cmd + = or - : text size.  Ctrl/Cmd + 0 : normal text size, window fitted to the list
  w.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return;
    if (!isMac && input.key.toLowerCase() === 'w') {
      e.preventDefault(); // Ctrl+W closes, like Cmd+W on Mac
      w.close();
    } else if (input.key === '0') {
      e.preventDefault();
      fitToList(w);
    } else if (input.key === '=' || input.key === '+') {
      e.preventDefault();
      changeTextSize(w, TEXT_STEP);
    } else if (input.key === '-' || input.key === '_') {
      e.preventDefault();
      changeTextSize(w, 1 / TEXT_STEP);
    }
  });

  w.on('closed', () => (win = null));
}

function sendSized(w) {
  if (!w.isDestroyed()) w.webContents.send('window:sized', windowState.sized);
}

function setSized(w, sized) {
  if (windowState.sized === sized) return;
  windowState.sized = sized;
  sendSized(w);
}

// How much the window's own size scales things: a narrower window than usual shrinks everything,
// a bigger one grows it. While the window fits the list, only the text size setting counts.
function windowScale(w) {
  if (!windowState.sized) return 1;
  const [width, height] = w.getContentSize();
  return width < WIDTH ? width / WIDTH : Math.max(1, Math.min(width / WIDTH, height / 640));
}

function scaleToWindow(w, always = false) {
  if (w.isDestroyed()) return;
  const zoom = clamp(windowScale(w), MIN_ZOOM, MAX_ZOOM);
  if (always || Math.abs(w.webContents.getZoomFactor() - zoom) > 0.005) {
    w.webContents.setZoomFactor(zoom);
    w.webContents.send('window:zoom', zoom);
    if (!windowState.sized) w.webContents.send('window:refit');
  }
}

function changeTextSize(w, factor) {
  const next = clamp(windowState.textScale * factor, TEXT_MIN, TEXT_MAX);
  if (Math.abs(next - windowState.textScale) < 0.001) return; // already at the limit
  windowState.textScale = next;
  // Keep the window exactly as it is: stop fitting it to the list (the list scrolls if it needs to)
  setSized(w, true);
  sendTextScale(w);
  rememberSoon(w);
}

function sendTextScale(w) {
  if (!w.isDestroyed()) w.webContents.send('window:text-scale', windowState.textScale);
}

function remember(w) {
  if (w.isDestroyed()) return;
  const fullscreen = w.isFullScreen();
  const maximized = w.isMaximized();
  const state = { sized: windowState.sized, textScale: windowState.textScale, maximized, fullscreen };
  // Save the normal (not maximized / full screen) size and position, so un-maximizing returns to it
  const normal = w.getNormalBounds();
  const [frameW, frameH] = w.getSize();
  const [contentW, contentH] = w.getContentSize();
  Object.assign(state, {
    x: normal.x,
    y: normal.y,
    width: normal.width - (frameW - contentW),
    height: normal.height - (frameH - contentH),
  });
  windowState = { ...windowState, ...state };
  writeWindowState(state);
}

let rememberTimer;
function rememberSoon(w) {
  clearTimeout(rememberTimer);
  rememberTimer = setTimeout(() => remember(w), 400);
}

function fitToList(w) {
  if (w.isFullScreen()) w.setFullScreen(false);
  if (w.isMaximized()) w.unmaximize();
  setSized(w, false);
  windowState.textScale = 1;
  sendTextScale(w);
  w.webContents.setZoomFactor(1);
  w.webContents.send('window:zoom', 1);
  w.setContentSize(WIDTH, w.getContentSize()[1]);
  w.webContents.send('window:refit');
  rememberSoon(w);
}

ipcMain.handle('store:load', () => readData());
ipcMain.handle('store:save', (_e, data) => writeData(data));

// Used while the window is closing: blocks until the file is written, so nothing is lost
ipcMain.on('store:save-now', (e, data) => {
  try {
    writeData(data);
    e.returnValue = true;
  } catch (err) {
    console.error('Could not save tasks on close', err);
    e.returnValue = false;
  }
});

ipcMain.on('window:float', (e, on) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) w.setAlwaysOnTop(on === true, 'floating');
});

// The renderer reports how tall its content is; grow or shrink the window to match
ipcMain.on('window:fit', (e, height) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || !Number.isFinite(height) || windowState.sized) return;
  const area = screen.getDisplayMatching(w.getBounds()).workArea;
  // The page measures in its own (zoomed) pixels; the window needs real ones
  const zoom = w.webContents.getZoomFactor();
  const width = Math.round(WIDTH * zoom);
  const target = Math.max(Math.round(MIN_HEIGHT * zoom), Math.min(Math.ceil(height * zoom), area.height - 40));
  const [currentW, currentH] = w.getContentSize();
  if (currentW !== width || currentH !== target) w.setContentSize(width, target);
});

// Ctrl+scroll in the page: +1 bigger text, -1 smaller
ipcMain.on('window:text-size', (e, direction) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && (direction === 1 || direction === -1)) changeTextSize(w, direction > 0 ? TEXT_STEP : 1 / TEXT_STEP);
});

ipcMain.on('window:theme', (e, theme) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  const t = THEMES[theme];
  if (!w || !t) return;
  w.setBackgroundColor(t.bg);
  applyIcon(w, theme);
});

// The window buttons in the card
ipcMain.on('window:control', (e, action) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (action === 'minimize') w.minimize();
  else if (action === 'close') w.close();
  else if (action === 'maximize') {
    if (w.isFullScreen()) w.setFullScreen(false);
    else if (w.isMaximized()) w.unmaximize();
    else w.maximize();
  }
});

// ---------- Menu: the same shortcuts on Mac and Windows ----------
// Mac needs a menu bar (and its Edit menu makes copy/paste work while typing a task); Windows has none.
// Neither has the developer items (Reload, Developer Tools) that Electron adds by default.
// Shortcuts on both: Ctrl/Cmd+N new task, Ctrl/Cmd+W close, Ctrl/Cmd + = / - / 0 text size,
// plus Cmd+Q / Cmd+M on Mac and Alt+F4 on Windows, as each system expects.
function setUpMenu() {
  if (!isMac) {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
      { role: 'editMenu' },
      { role: 'windowMenu', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'close' }] },
    ]),
  );
}

app.whenReady().then(() => {
  setUpMenu();
  bringOverOldList();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Same on Mac and Windows: closing the window quits the app (it's a single-window app)
app.on('window-all-closed', () => app.quit());
