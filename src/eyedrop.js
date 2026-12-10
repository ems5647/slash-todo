// Screen eyedropper: one transparent window per display, over everything. When started it grabs
// one frame of its own screen and samples that. Over the Colors panel, clicks pass through.
const api = window.eyedrop;
const canvas = document.getElementById('loupe');
const ctx = canvas.getContext('2d');
const GRID = 11; // pixels across the loupe
const CELL = 9; // drawn size of each pixel
const LOUPE = GRID * CELL;

let shot = null;
let rects = [];
let passThrough = false;
let last = null;
let lastHex = null;

function resize() {
  canvas.width = Math.round(innerWidth * devicePixelRatio);
  canvas.height = Math.round(innerHeight * devicePixelRatio);
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}
resize();
addEventListener('resize', () => {
  resize();
  if (last) move(last);
});

// One still frame of this display (RGBA), grabbed while the window is still hidden
let run = 0;
api.onStart(async (sourceId) => {
  const mine = ++run;
  shot = null;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId } },
    });
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
    const frame = new OffscreenCanvas(video.videoWidth, video.videoHeight);
    const fctx = frame.getContext('2d', { willReadFrequently: true });
    fctx.drawImage(video, 0, 0);
    if (mine === run) shot = { bitmap: fctx.getImageData(0, 0, frame.width, frame.height).data, width: frame.width, height: frame.height };
  } catch (err) {
    console.error('Could not capture the screen for the eyedropper', err);
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
  if (mine === run) api.ready(Boolean(shot));
});

api.onStop(() => {
  run++;
  shot = null;
  last = null;
  lastHex = null;
  passThrough = false;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
});
api.onRects((r) => {
  rects = r;
  if (last) move(last);
});

// Screenshot pixel under a point (window pixels)
function rgbAt(x, y) {
  const px = Math.min(shot.width - 1, Math.max(0, Math.floor((x * shot.width) / innerWidth)));
  const py = Math.min(shot.height - 1, Math.max(0, Math.floor((y * shot.height) / innerHeight)));
  const i = (py * shot.width + px) * 4;
  return [shot.bitmap[i], shot.bitmap[i + 1], shot.bitmap[i + 2]];
}
const hexOf = (rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const inside = (p) => rects.some((r) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height);

function draw(p) {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  // Loupe sits below-right of the pointer, flipped near the screen edges
  const gap = 22;
  let lx = p.x + gap;
  let ly = p.y + gap;
  if (lx + LOUPE + 8 > innerWidth) lx = p.x - gap - LOUPE;
  if (ly + LOUPE + 34 > innerHeight) ly = p.y - gap - LOUPE - 26;
  const stepX = shot.width / innerWidth;
  const stepY = shot.height / innerHeight;
  const cx = Math.floor(p.x * stepX);
  const cy = Math.floor(p.y * stepY);
  const half = (GRID - 1) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(lx + LOUPE / 2, ly + LOUPE / 2, LOUPE / 2, 0, Math.PI * 2);
  ctx.clip();
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const sx = Math.min(shot.width - 1, Math.max(0, cx + gx - half));
      const sy = Math.min(shot.height - 1, Math.max(0, cy + gy - half));
      const i = (sy * shot.width + sx) * 4;
      ctx.fillStyle = `rgb(${shot.bitmap[i]} ${shot.bitmap[i + 1]} ${shot.bitmap[i + 2]})`;
      ctx.fillRect(lx + gx * CELL, ly + gy * CELL, CELL + 0.5, CELL + 0.5);
    }
  }
  ctx.restore();

  // Center pixel and ring
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fff';
  ctx.strokeRect(lx + half * CELL - 1, ly + half * CELL - 1, CELL + 2, CELL + 2);
  ctx.strokeStyle = 'rgb(0 0 0 / 0.6)';
  ctx.strokeRect(lx + half * CELL - 2.5, ly + half * CELL - 2.5, CELL + 5, CELL + 5);
  ctx.beginPath();
  ctx.arc(lx + LOUPE / 2, ly + LOUPE / 2, LOUPE / 2, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgb(0 0 0 / 0.35)';
  ctx.stroke();

  // Hex label
  const hex = hexOf(rgbAt(p.x, p.y));
  ctx.font = '700 13px "Averia Serif Libre", Georgia, serif';
  const w = ctx.measureText(hex).width + 18;
  const tx = lx + LOUPE / 2 - w / 2;
  const ty = ly + LOUPE + 6;
  ctx.fillStyle = 'rgb(30 30 30 / 0.82)';
  ctx.beginPath();
  ctx.roundRect(tx, ty, w, 22, 11);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(hex, lx + LOUPE / 2, ty + 11.5);
  return hex;
}

function move(p) {
  last = p;
  const over = inside(p);
  if (over !== passThrough) {
    passThrough = over;
    api.ignore(over);
  }
  if (over || !shot) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (lastHex !== null) api.hover((lastHex = null));
    return;
  }
  const hex = draw(p);
  if (hex !== lastHex) api.hover((lastHex = hex));
}

addEventListener('mousemove', (e) => move({ x: e.clientX, y: e.clientY }));
addEventListener('mouseleave', () => {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  if (lastHex !== null) api.hover((lastHex = null));
});
addEventListener('mousedown', (e) => {
  if (passThrough || !shot) return;
  e.preventDefault();
  if (e.button === 2) api.cancel();
  else if (e.button === 0) api.pick(hexOf(rgbAt(e.clientX, e.clientY)));
});
addEventListener('contextmenu', (e) => e.preventDefault());
