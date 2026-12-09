// Saves the Blush icon for the .exe/.dmg and first launch, using the app's own drawing (src/icon.js).
// Run: npx electron build/make-icon.js
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ico = require('../ico');

app.disableHardwareAcceleration();

const root = path.join(__dirname, '..');
const pngFrom = (dataURL) => Buffer.from(dataURL.split(',')[1], 'base64');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true, partition: 'icon-render' } });
  await win.loadFile(path.join(root, 'src', 'index.html'));
  const images = await win.webContents.executeJavaScript(
    `document.documentElement.dataset.theme = 'blush'; window.appIcon.images()`,
  );
  const icoFile = ico(images.ico.map(({ size, png }) => ({ size, png: pngFrom(png) })));
  const big = pngFrom(images.big);
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), icoFile);
  fs.writeFileSync(path.join(__dirname, 'icon.png'), big);
  fs.writeFileSync(path.join(root, 'assets', 'icon.ico'), icoFile);
  fs.writeFileSync(path.join(root, 'assets', 'icon.png'), big);
  if (process.env.ICON_PREVIEW) {
    for (const { size, png } of images.ico) fs.writeFileSync(path.join(process.env.ICON_PREVIEW, `live-${size}.png`), pngFrom(png));
  }
  console.log('wrote build/icon.{ico,png} and assets/icon.{ico,png}');
  app.quit();
});
