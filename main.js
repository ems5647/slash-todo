const { app, BrowserWindow, Menu, desktopCapturer, ipcMain, nativeImage, screen, shell } = require('electron');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const ico = require('./ico');

// The eyedropper's see-through overlay would otherwise count as covering the window,
// and Windows stops painting it, freezing the live color preview
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

const WIDTH = 480;
const MIN_HEIGHT = 320;
// Page zoom range
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.8;
// Text size range (text only)
const TEXT_STEP = 1.1;
const TEXT_MIN = 0.85;
const TEXT_MAX = 1.6;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isMac = process.platform === 'darwin';

const DEFAULT_BG = '#F7DCD6';
const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

// ---------- Storage ----------

const dataFile = () => path.join(app.getPath('userData'), 'todos.json');

// Copy tasks over from the old "Little List" data folder on first run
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
    return null;
  }
}

function sanitize(data) {
  if (!data || typeof data !== 'object') return null;
  const theme = typeof data.theme === 'string' && /^[a-z0-9-]{1,32}$/.test(data.theme) ? data.theme : 'blush';
  const tasks = Array.isArray(data.tasks)
    ? data.tasks
        .filter((t) => t && typeof t.id === 'string' && typeof t.text === 'string')
        .map((t) => ({ id: t.id.slice(0, 64), text: t.text.slice(0, 500), done: t.done === true }))
    : [];
  const KEYS = ['outer', 'card', 'ink', 'fill', 'done-box'];
  const custom =
    data.custom && typeof data.custom === 'object' && KEYS.every((k) => isColor(data.custom[k]))
      ? Object.fromEntries(KEYS.map((k) => [k, data.custom[k]]))
      : undefined;
  const dark = typeof data.dark === 'boolean' ? data.dark : null;
  const volume = Number.isFinite(data.volume) ? clamp(data.volume, 0, 1) : undefined;
  return { theme, custom, dark, tasks, float: data.float === true, volume };
}

function writeData(data) {
  const clean = sanitize(data);
  if (!clean) return;
  const file = dataFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2));
  fs.renameSync(tmp, file);
}

// ---------- Icon ----------

// Drawn by the page from the theme colors (src/icon.js); the latest is kept for the next launch
const ICO_SIZES = new Set([16, 20, 24, 32, 40, 48, 64, 96, 128, 256]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const savedIcon = () => path.join(app.getPath('userData'), isMac ? 'app-icon.png' : 'app-icon.ico');

function startIcon() {
  if (fs.existsSync(savedIcon())) return savedIcon();
  return path.join(__dirname, 'assets', isMac ? 'icon.png' : 'icon.ico');
}

function pngFrom(dataURL) {
  const prefix = 'data:image/png;base64,';
  if (typeof dataURL !== 'string' || !dataURL.startsWith(prefix)) return null;
  const png = Buffer.from(dataURL.slice(prefix.length), 'base64');
  return png.subarray(0, 8).equals(PNG_SIGNATURE) ? png : null;
}

function applyIcon(w, file) {
  const icon = nativeImage.createFromPath(file);
  if (icon.isEmpty()) return;
  if (isMac) app.dock?.setIcon(icon);
  else w.setIcon(icon);
}

// For the installed Windows app, the taskbar ignores the window's icon and shows the one on the
// app's shortcut. So the shortcuts (Start menu, desktop, pinned) get the themed icon too.
// (Giving the window its own app ID instead doesn't last: right-clicking its taskbar button makes
// Windows save a hidden shortcut with the exe's icon, which then always wins.)
const SHORTCUT_DELAY = 700; // ms; waits out color dragging
const TASKBAR_DELAY = 3500; // ms; Windows takes up to ~3s to notice a changed shortcut
let shortcutTimer;
let taskbarTimer;

function ownShortcuts() {
  const pinned = path.join(app.getPath('appData'), 'Microsoft/Internet Explorer/Quick Launch/User Pinned/TaskBar');
  const folders = [path.join(app.getPath('appData'), 'Microsoft/Windows/Start Menu/Programs'), app.getPath('desktop'), pinned];
  const found = [];
  for (const folder of folders) {
    let names = [];
    try {
      names = fs.readdirSync(folder).filter((name) => /^slash todo.*\.lnk$/i.test(name));
    } catch {
      continue;
    }
    for (const name of names) {
      const file = path.join(folder, name);
      try {
        const link = shell.readShortcutLink(file);
        if (link.target.toLowerCase() === process.execPath.toLowerCase()) found.push({ file, link });
      } catch {
        // Not a readable shortcut
      }
    }
  }
  return found;
}

function themeShortcuts(w, data) {
  // The portable exe has no shortcuts of its own
  if (process.platform !== 'win32' || !app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) return;
  clearTimeout(shortcutTimer);
  shortcutTimer = setTimeout(() => {
    try {
      // Windows caches icons by path, so every look gets a file name of its own
      const folder = app.getPath('userData');
      const name = `shortcut-${crypto.createHash('sha1').update(data).digest('hex').slice(0, 12)}.ico`;
      const icon = path.join(folder, name);
      if (!fs.existsSync(icon)) fs.writeFileSync(icon, data);

      let changed = false;
      for (const { file, link } of ownShortcuts()) {
        if (link.icon === icon) continue;
        if (shell.writeShortcutLink(file, 'update', { ...link, icon, iconIndex: 0 })) changed = true;
      }
      if (!changed) return;
      for (const old of fs.readdirSync(folder)) {
        if (/^shortcut-[0-9a-f]{12}\.ico$/.test(old) && old !== name) fs.rmSync(path.join(folder, old), { force: true });
      }
      // The taskbar only rereads the shortcut when the button is added, so take it out and put it back
      clearTimeout(taskbarTimer);
      taskbarTimer = setTimeout(() => {
        if (w.isDestroyed() || !w.isVisible()) return;
        w.flashFrame(false);
        w.setSkipTaskbar(true);
        setTimeout(() => !w.isDestroyed() && w.setSkipTaskbar(false), 60);
      }, TASKBAR_DELAY);
    } catch (err) {
      console.error('Could not update the shortcut icons', err);
    }
  }, SHORTCUT_DELAY);
}

// ---------- Window state ----------
// Fits the list until the user resizes; Ctrl/Cmd+0 goes back to fitting.

const stateFile = () => path.join(app.getPath('userData'), 'window.json');

function readWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const num = (v) => (Number.isFinite(v) ? Math.round(v) : undefined);
    return {
      sized: s.sized === true,
      textScale: Number.isFinite(s.textScale) ? clamp(s.textScale, TEXT_MIN, TEXT_MAX) : 1,
      bg: isColor(s.bg) ? s.bg : undefined,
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
    icon: startIcon(),
    show: false,
    title: 'Slash Todo',
    backgroundColor: windowState.bg ?? DEFAULT_BG,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (saved?.float) win.setAlwaysOnTop(true, 'floating');

  applyIcon(win, startIcon());
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  // Show once the page has fitted the window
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
    scaleToWindow(w, true);
    sendTextScale(w);
  });
  w.webContents.setVisualZoomLevelLimits(1, 1);

  w.on('will-resize', () => setSized(w, true));
  w.on('maximize', () => setSized(w, true));
  w.on('enter-full-screen', () => setSized(w, true));
  const sendMaximized = () => !w.isDestroyed() && w.webContents.send('window:maximized', w.isMaximized() || w.isFullScreen());
  for (const event of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) w.on(event, sendMaximized);
  w.webContents.on('did-finish-load', sendMaximized);
  w.on('resize', () => {
    scaleToWindow(w);
    rememberSoon(w);
  });
  // For the jiggle
  let last = w.getBounds();
  w.on('move', () => {
    rememberSoon(w);
    const now = w.getBounds();
    // Windows reports ±1px size changes while moving
    const sameSize = Math.abs(now.width - last.width) <= 2 && Math.abs(now.height - last.height) <= 2;
    if (sameSize && !w.isMaximized() && !w.isFullScreen()) {
      w.webContents.send('window:moved', { dx: now.x - last.x, dy: now.y - last.y });
    }
    last = now;
  });
  w.on('resize', () => (last = w.getBounds()));

  // Mac only reports the position after a drag ends, so poll it during the drag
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
  // Colors panel: keep the eyedropper above the app, follow the app, close with it
  w.on('focus', () => {
    if (colors?.owner === w) for (const { win: o } of colors.overlays) if (alive(o) && o.isVisible()) o.moveTop();
  });
  w.on('blur', () => colors?.owner === w && checkFocus());
  w.on('move', () => colors?.owner === w && followOwner());
  w.on('resize', () => colors?.owner === w && followOwner());
  w.on('minimize', () => colors?.owner === w && closeColors());
  w.on('closed', () => colors?.owner === w && closeColors());
  w.on('leave-full-screen', () => rememberSoon(w));
  w.on('unmaximize', () => rememberSoon(w));
  w.on('close', () => remember(w));

  w.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta)) return;
    // Cmd/Ctrl + Option/Alt + Up/Down: confetti volume (also listed in the Mac Sound menu)
    if (input.alt && !input.shift && (input.key === 'ArrowUp' || input.key === 'ArrowDown')) {
      e.preventDefault();
      w.webContents.send('sound:step', input.key === 'ArrowUp' ? 1 : -1);
      return;
    }
    if (input.alt) return;
    if (!isMac && input.key.toLowerCase() === 'w') {
      e.preventDefault();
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

function windowScale(w) {
  if (!windowState.sized) return 1;
  const [width, height] = w.getContentSize();
  const zoom = width < WIDTH ? width / WIDTH : Math.max(1, Math.min(width / WIDTH, height / 640));
  return Math.min(zoom, heightZoom(height));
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
  if (Math.abs(next - windowState.textScale) < 0.001) return;
  windowState.textScale = next;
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
  const state = { sized: windowState.sized, textScale: windowState.textScale, bg: windowState.bg, maximized, fullscreen };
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

// Sync save on close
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

// Height the card needs without its task list (see reportMinHeight in app.js)
const LEGIBLE_SCALE = 0.85;
let cardNeed = null;
ipcMain.on('window:card-need', (e, need) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || w.isDestroyed() || !Number.isFinite(need?.scaled) || !Number.isFinite(need?.legible)) return;
  cardNeed = { scaled: Math.max(0, need.scaled), legible: Math.max(0, need.legible) };
  const min = Math.ceil(MIN_ZOOM * cardNeed.scaled + LEGIBLE_SCALE * cardNeed.legible);
  const minHeight = Math.max(Math.round(MIN_HEIGHT * MIN_ZOOM), min);
  w.setMinimumSize(Math.round(WIDTH * MIN_ZOOM), minHeight);
  const [width, height] = w.getContentSize();
  if (height < minHeight && !w.isMaximized() && !w.isFullScreen()) w.setContentSize(width, minHeight);
  scaleToWindow(w);
});

// Largest zoom at which the card fits the height; the legible part stops shrinking at LEGIBLE_SCALE
function heightZoom(height) {
  if (!cardNeed) return Infinity;
  const { scaled, legible } = cardNeed;
  const zoom = height / (scaled + legible);
  if (zoom >= LEGIBLE_SCALE || !scaled) return zoom;
  return Math.max(MIN_ZOOM, (height - LEGIBLE_SCALE * legible) / scaled);
}

ipcMain.on('window:fit', (e, height) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || !Number.isFinite(height) || windowState.sized) return;
  const area = screen.getDisplayMatching(w.getBounds()).workArea;
  const zoom = w.webContents.getZoomFactor();
  const width = Math.round(WIDTH * zoom);
  const target = Math.max(Math.round(MIN_HEIGHT * zoom), Math.min(Math.ceil(height * zoom), area.height - 40));
  const [currentW, currentH] = w.getContentSize();
  if (currentW !== width || currentH !== target) w.setContentSize(width, target);
});

ipcMain.on('window:text-size', (e, direction) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && (direction === 1 || direction === -1)) changeTextSize(w, direction > 0 ? TEXT_STEP : 1 / TEXT_STEP);
});

ipcMain.on('window:appearance', (e, images) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || !images) return;
  if (isColor(images.bg)) {
    w.setBackgroundColor(images.bg);
    windowState.bg = images.bg;
    rememberSoon(w);
  }
  let data = null;
  if (isMac) {
    data = pngFrom(images.big);
  } else if (Array.isArray(images.ico)) {
    const pngs = images.ico
      .filter((i) => ICO_SIZES.has(i?.size))
      .map((i) => ({ size: i.size, png: pngFrom(i.png) }))
      .filter((i) => i.png);
    if (pngs.length) data = ico(pngs);
  }
  if (!data) return;
  try {
    fs.mkdirSync(path.dirname(savedIcon()), { recursive: true });
    fs.writeFileSync(savedIcon(), data);
    applyIcon(w, savedIcon());
    themeShortcuts(w, data);
  } catch (err) {
    console.error('Could not update the icon', err);
  }
});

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

// ---------- Colors panel + eyedropper ----------
// The panel is its own small window beside the app. When the panel asks for the eyedropper, a
// see-through window covers each display and samples a frame of the screen taken at that moment,
// so a click anywhere picks a color. The panel and the app's palette button stay clickable.

let colors = null; // { owner, panel, button, offset, overlays: [{ win, display }], eyedrop, openedAt }
const colorsState = new WeakMap(); // last theme state each app window sent
const PANEL_GAP = 10;

const isRect = (r) => r && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k]));
const alive = (w) => w && !w.isDestroyed();

// Beside the app (left if it fits, else right), bottoms lined up, kept on screen
function placePanel() {
  if (!colors || !alive(colors.panel) || !alive(colors.owner)) return;
  const app = colors.owner.getBounds();
  const { width, height } = colors.panel.getBounds();
  const area = screen.getDisplayMatching(app).workArea;
  let x = app.x - width - PANEL_GAP;
  if (x < area.x) x = app.x + app.width + PANEL_GAP;
  if (x + width > area.x + area.width) x = Math.max(area.x, app.x - width - PANEL_GAP);
  let y = app.y + app.height - height;
  y = Math.min(Math.max(y, area.y), area.y + area.height - height);
  colors.offset = { x: Math.round(x) - app.x, y: Math.round(y) - app.y };
  colors.panel.setPosition(Math.round(x), Math.round(y));
  sendEyedropRects();
}

// Follow the app when it's dragged
function followOwner() {
  if (!colors || !alive(colors.panel) || !colors.offset) return;
  const app = colors.owner.getBounds();
  colors.panel.setPosition(app.x + colors.offset.x, app.y + colors.offset.y);
  sendEyedropRects();
}

function sendEyedropRects() {
  if (!colors || !alive(colors.owner)) return;
  const rects = [];
  if (alive(colors.panel)) rects.push(colors.panel.getBounds());
  if (colors.button) {
    const content = colors.owner.getContentBounds();
    rects.push({ ...colors.button, x: content.x + colors.button.x, y: content.y + colors.button.y });
  }
  for (const { win: o, display } of colors.overlays) {
    if (!alive(o)) continue;
    o.webContents.send(
      'eyedrop:rects',
      rects.map((r) => ({ ...r, x: r.x - display.bounds.x, y: r.y - display.bounds.y })),
    );
  }
}

function openColors(owner, button) {
  closeColors();
  const session = {
    owner,
    panel: null,
    button: isRect(button) ? button : null,
    offset: null,
    overlays: [],
    eyedrop: null,
    openedAt: Date.now(),
  };
  colors = session;
  const panel = new BrowserWindow({
    width: 360,
    height: 440,
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    parent: owner,
    alwaysOnTop: owner.isAlwaysOnTop(),
    title: 'Colors',
    webPreferences: {
      preload: path.join(__dirname, 'colors-preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  session.panel = panel;
  panel.webContents.on('will-navigate', (e) => e.preventDefault());
  panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  panel.on('blur', checkFocus);
  panel.on('closed', () => colors === session && closeColors());
  panel.webContents.once('did-finish-load', () => {
    if (colors !== session) return;
    const s = colorsState.get(owner);
    if (s) panel.webContents.send('colors:state', s);
  });
  panel.loadFile(path.join(__dirname, 'src', 'colors.html'));
  owner.webContents.send('colors:open', true);
  makeOverlays(session);
}

function closeColors() {
  if (!colors) return;
  const { owner, panel, overlays } = colors;
  colors = null;
  for (const { win: o } of overlays) if (alive(o)) o.destroy();
  if (alive(panel)) panel.destroy();
  if (alive(owner)) owner.webContents.send('colors:open', false);
}

// Clicking anywhere outside the app, the panel and the eyedropper (e.g. another app) closes it
function checkFocus() {
  const session = colors;
  setTimeout(() => {
    if (colors !== session || !session || Date.now() - session.openedAt < 800) return;
    const focused = BrowserWindow.getFocusedWindow();
    if (focused !== session.owner && focused !== session.panel) closeColors();
  }, 0);
}

// Listing screens stalls the app for a moment, so it's done once in the background and again only
// when displays change
let screenSources = null;
function loadScreenSources() {
  screenSources = desktopCapturer
    .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
    .catch((err) => {
      console.error('Could not list screens for the eyedropper', err);
      screenSources = null;
      return [];
    });
  return screenSources;
}
app.whenReady().then(() => {
  setTimeout(loadScreenSources, 2500);
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(event, () => {
      screenSources = null;
    });
  }
});

// The eyedropper windows are made once per panel and only shown while picking
function makeOverlays(session) {
  for (const display of screen.getAllDisplays()) {
    const o = new BrowserWindow({
      ...display.bounds,
      show: false,
      frame: false,
      transparent: true,
      focusable: false,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      hasShadow: false,
      enableLargerThanScreen: true,
      alwaysOnTop: true,
      webPreferences: {
        preload: path.join(__dirname, 'eyedrop-preload.js'),
        backgroundThrottling: false,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    o.setAlwaysOnTop(true, 'screen-saver');
    o.setBounds(display.bounds);
    o.webContents.on('will-navigate', (e) => e.preventDefault());
    o.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const loaded = new Promise((resolve) => o.webContents.once('did-finish-load', resolve));
    o.loadFile(path.join(__dirname, 'src', 'eyedrop.html'));
    session.overlays.push({ win: o, display, loaded });
  }
}

function stopEyedrop() {
  if (!colors) return;
  colors.eyedrop = null;
  for (const { win: o } of colors.overlays) {
    if (!alive(o)) continue;
    o.hide();
    o.setIgnoreMouseEvents(false);
    o.webContents.send('eyedrop:stop');
  }
  if (alive(colors.panel)) colors.panel.webContents.send('colors:eyedrop', false);
}

// Each eyedropper window grabs a frame of its own display, then shows itself
async function startEyedrop(session) {
  if (session.eyedrop) return;
  const run = {};
  session.eyedrop = run;
  const ids = screen.getAllDisplays().map((d) => d.id).join();
  if (ids !== session.overlays.map((o) => o.display.id).join()) {
    for (const { win: o } of session.overlays) if (alive(o)) o.destroy();
    session.overlays = [];
    makeOverlays(session);
  }
  const sources = await (screenSources ?? loadScreenSources());
  if (colors !== session || session.eyedrop !== run) return;
  for (const overlay of session.overlays) {
    const source =
      sources.find((src) => src.display_id === String(overlay.display.id)) ??
      (session.overlays.length === 1 ? sources[0] : null);
    if (!source) continue;
    await overlay.loaded;
    if (colors !== session || session.eyedrop !== run || !alive(overlay.win)) return;
    overlay.run = run;
    overlay.win.webContents.send('eyedrop:start', source.id);
  }
}

const fromOverlay = (e) => colors?.overlays.some((o) => o.win === BrowserWindow.fromWebContents(e.sender));
const fromPanel = (e) => alive(colors?.panel) && colors.panel === BrowserWindow.fromWebContents(e.sender);

// From the app
ipcMain.on('colors:toggle', (e, button) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (colors?.owner === w) closeColors();
  else openColors(w, button);
});
ipcMain.on('colors:button', (e, button) => {
  if (colors?.owner === BrowserWindow.fromWebContents(e.sender) && isRect(button)) {
    colors.button = button;
    sendEyedropRects();
  }
});
ipcMain.on('colors:state', (e, s) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || !s || typeof s !== 'object') return;
  colorsState.set(w, s);
  if (colors?.owner === w && alive(colors.panel)) colors.panel.webContents.send('colors:state', s);
});

// From the panel
ipcMain.on('colors:theme', (e, theme) => {
  if (fromPanel(e) && typeof theme === 'string') colors.owner.webContents.send('colors:theme', theme);
});
ipcMain.on('colors:role', (e, edit) => {
  if (fromPanel(e) && edit && typeof edit.key === 'string' && isColor(edit.hex)) colors.owner.webContents.send('colors:role', edit);
});
ipcMain.on('colors:size', (e, size) => {
  if (!fromPanel(e) || !size) return;
  const width = Math.min(800, Math.max(100, Math.round(size.width)));
  const height = Math.min(1000, Math.max(100, Math.round(size.height)));
  const first = !colors.offset;
  const [w, h] = colors.panel.getContentSize();
  if (!first && w === width && h === height) return;
  colors.panel.setContentSize(width, height);
  placePanel();
  if (first) colors.panel.showInactive();
});
ipcMain.on('colors:close', (e) => fromPanel(e) && closeColors());
ipcMain.on('colors:eyedrop', (e, on) => {
  if (!fromPanel(e)) return;
  if (on) startEyedrop(colors);
  else stopEyedrop();
});

// From the eyedropper
ipcMain.on('eyedrop:ready', (e, ok) => {
  if (!fromOverlay(e) || !colors.eyedrop) return;
  const overlay = colors.overlays.find((o) => o.win === BrowserWindow.fromWebContents(e.sender));
  if (!ok || overlay.run !== colors.eyedrop) return;
  sendEyedropRects();
  overlay.win.showInactive();
  overlay.win.moveTop();
});
ipcMain.on('eyedrop:ignore', (e, on) => {
  if (!fromOverlay(e)) return;
  const o = BrowserWindow.fromWebContents(e.sender);
  if (on) o.setIgnoreMouseEvents(true, { forward: true });
  else o.setIgnoreMouseEvents(false);
});
ipcMain.on('eyedrop:hover', (e, hex) => {
  if (fromOverlay(e) && alive(colors.panel) && (hex === null || isColor(hex))) colors.panel.webContents.send('colors:hover', hex);
});
ipcMain.on('eyedrop:pick', (e, hex) => {
  if (!fromOverlay(e) || !isColor(hex)) return;
  if (alive(colors.panel)) colors.panel.webContents.send('colors:pick', hex);
  stopEyedrop();
});
ipcMain.on('eyedrop:cancel', (e) => fromOverlay(e) && stopEyedrop());

// ---------- Menu (Mac only; Edit menu enables copy/paste) ----------
// Confetti volume levels; the page keeps the setting and reports it back here for the Sound menu
const VOLUME_LEVELS = [0, 0.25, 0.5, 0.75, 1];
let volume = null;
const toPage = (channel, value) => win && !win.isDestroyed() && win.webContents.send(channel, value);

function setUpMenu() {
  if (!isMac) {
    Menu.setApplicationMenu(null);
    return;
  }
  // The volume shortcuts are handled in before-input-event on every platform, so here they're only shown
  const soundMenu = {
    label: 'Sound',
    submenu: [
      { label: 'Louder', accelerator: 'CmdOrCtrl+Alt+Up', registerAccelerator: false, click: () => toPage('sound:step', 1) },
      { label: 'Quieter', accelerator: 'CmdOrCtrl+Alt+Down', registerAccelerator: false, click: () => toPage('sound:step', -1) },
      { type: 'separator' },
      ...VOLUME_LEVELS.map((level) => ({
        label: level ? `${Math.round(level * 100)}%` : 'Off',
        type: 'checkbox',
        checked: volume !== null && Math.abs(volume - level) < 0.01,
        click: () => toPage('sound:set', level),
      })),
    ],
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
      { role: 'editMenu' },
      soundMenu,
      { role: 'windowMenu', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'close' }] },
    ]),
  );
}

ipcMain.on('sound:volume', (_e, v) => {
  if (!Number.isFinite(v)) return;
  volume = clamp(v, 0, 1);
  setUpMenu();
});

app.whenReady().then(() => {
  setUpMenu();
  bringOverOldList();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());
