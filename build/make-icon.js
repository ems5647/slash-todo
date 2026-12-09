// Renders build/icon.html into the app icons (1024x1024, transparent corners):
//   build/icon.png         - Blush; electron-builder turns it into the .exe/.ico and Mac .icns
//   assets/icon-blush.png  - shown on the window/taskbar/Dock while the Blush theme is on
//   assets/icon-winter.png - shown while the Winter theme is on
// Run from the project folder: npx electron build/make-icon.js
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
// Render at exactly 1024x1024 regardless of the screen's scaling or size
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const root = path.join(__dirname, '..');

// Keep running between renders (closing the first window would otherwise quit the app)
app.on('window-all-closed', () => {});

async function render(theme) {
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    transparent: true,
    frame: false,
    enableLargerThanScreen: true,
    useContentSize: true,
    webPreferences: { offscreen: true },
  });
  win.setContentSize(1024, 1024); // Windows caps new windows at the screen height; resize past it
  win.webContents.setZoomFactor(1);
  await win.loadFile(path.join(__dirname, 'icon.html'), { hash: theme });
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
  await new Promise((r) => setTimeout(r, 500));
  const image = await win.webContents.capturePage();
  win.destroy();
  return image.resize({ width: 1024, height: 1024, quality: 'best' }).toPNG();
}

app.whenReady().then(async () => {
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
  const blush = await render('blush');
  fs.writeFileSync(path.join(__dirname, 'icon.png'), blush);
  fs.writeFileSync(path.join(root, 'assets', 'icon-blush.png'), blush);
  fs.writeFileSync(path.join(root, 'assets', 'icon-winter.png'), await render('winter'));
  console.log('wrote build/icon.png, assets/icon-blush.png, assets/icon-winter.png');
  app.quit();
});
