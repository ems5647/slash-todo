// Colors panel (its own window, beside the app): theme palettes, and the five key colors to edit
// with the wheel and lightness bar, a hex code, or the eyedropper (clicking a color box starts it)
const api = window.colors;
const $ = (id) => document.getElementById(id);
const picker = $('picker');
const palettes = $('palettes');
const roles = $('roles');
const wheel = $('wheel');
const wheelDot = $('wheel-dot');
const lightness = $('lightness');
const hint = $('picker-hint');

const THEMES = { blush: 'Blush', winter: 'Winter', nature: 'Nature', summer: 'Summer', custom: 'Custom' };
const ROLES = [
  { key: 'outer', name: 'Background' },
  { key: 'card', name: 'Card' },
  { key: 'ink', name: 'Text' },
  { key: 'fill', name: 'Accent' },
  { key: 'done-box', name: 'Done' },
];

let state = { theme: 'blush', custom: null, dark: false };
let selectedRole = 'fill';
let hs = { h: 0, s: 0 }; // kept at black or white, where hue and saturation are lost
let eyedropping = false;

const presetCache = {};
const keysOf = (theme) =>
  theme === 'custom' ? state.custom : (presetCache[theme] ??= window.themes.presetKeys(theme));
const currentKeys = () => keysOf(state.theme) ?? keysOf('blush');
const isLight = (hex) => window.themes.toOklch(hex).L > 0.66;

for (const [theme, name] of Object.entries(THEMES)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'palette';
  button.dataset.palette = theme;
  button.setAttribute('role', 'radio');
  const strip = document.createElement('span');
  strip.className = 'palette-strip';
  if (theme !== 'custom') strip.dataset.theme = theme;
  for (const { key } of ROLES) {
    const seg = document.createElement('span');
    seg.dataset.key = key;
    if (theme !== 'custom') seg.style.background = `var(--${key})`;
    strip.append(seg);
  }
  button.append(name, strip);
  button.addEventListener('click', () => {
    state.theme = theme;
    render();
    api.setTheme(theme);
  });
  palettes.append(button);
}

for (const { key, name } of ROLES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'role';
  button.dataset.key = key;
  button.setAttribute('role', 'radio');
  button.title = 'Double-click to type a hex code';
  const label = document.createElement('span');
  label.textContent = name;
  const hex = document.createElement('span');
  hex.className = 'role-hex';
  button.append(label, hex);
  button.addEventListener('click', () => {
    selectRole(key);
    setEyedrop(true);
  });
  button.addEventListener('dblclick', () => {
    setEyedrop(false);
    editHex(button);
  });
  roles.append(button);
}

const roleButton = (key) => roles.querySelector(`[data-key="${key}"]`);

function showRole(key, hex) {
  const button = roleButton(key);
  button.style.background = hex;
  button.querySelector('.role-hex').textContent = hex;
  button.classList.toggle('light', isLight(hex));
}

function render() {
  document.documentElement.dataset.theme = state.theme;
  window.themes.apply({ keys: state.theme === 'custom' ? state.custom : null, dark: state.dark });
  const keys = currentKeys();
  for (const button of palettes.children) {
    const theme = button.dataset.palette;
    button.setAttribute('aria-checked', String(theme === state.theme));
    if (theme !== 'custom') continue;
    button.hidden = !state.custom;
    if (state.custom) for (const seg of button.querySelectorAll('[data-key]')) seg.style.background = state.custom[seg.dataset.key];
  }
  for (const { key } of ROLES) {
    showRole(key, keys[key]);
    roleButton(key).setAttribute('aria-checked', String(key === selectedRole));
  }
  showEditor(keys[selectedRole]);
}

// ---------- Wheel ----------
// Hue around the circle, saturation from the center (gray) out to the edge (full color).
// Lightness is the bar below it: black, the color, then white. The wheel itself never changes.

function toHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l };
}

function hslRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

const toHex = (rgb) => `#${rgb.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const fromHsl = (h, s, l) => toHex(hslRgb(h, s, l));

function showEditor(hex) {
  const c = toHsl(hex);
  if (c.l > 0.004 && c.l < 0.996) hs = { h: c.s > 0.004 ? c.h : hs.h, s: c.s };
  const a = (hs.h * Math.PI) / 180;
  wheelDot.style.left = `${50 + hs.s * 50 * Math.cos(a)}%`;
  wheelDot.style.top = `${50 - hs.s * 50 * Math.sin(a)}%`;
  wheelDot.style.background = hex;
  lightness.value = String(Math.round(c.l * 1000));
  lightness.style.setProperty('--lightness-track', `linear-gradient(90deg, #000, ${fromHsl(hs.h, hs.s, 0.5)}, #fff)`);
  lightness.style.setProperty('--lightness-thumb', hex);
}

function drawWheel() {
  const size = Math.max(1, Math.round(wheel.getBoundingClientRect().width * window.devicePixelRatio));
  if (wheel.width === size) return;
  wheel.width = wheel.height = size;
  const ctx = wheel.getContext('2d');
  const image = ctx.createImageData(size, size);
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - half;
      const dy = y + 0.5 - half;
      const r = Math.hypot(dx, dy) / half;
      if (r > 1) continue;
      const h = ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360;
      const rgb = hslRgb(h, r, 0.5);
      const i = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) image.data[i + k] = Math.round(rgb[k] * 255);
      image.data[i + 3] = Math.round(Math.min(1, (1 - r) * half) * 255);
    }
  }
  ctx.putImageData(image, 0, 0);
}

function selectRole(key) {
  selectedRole = key;
  hs = { h: hs.h, s: 0 };
  render();
}

// Editing a preset starts a custom theme from its colors
function setRole(key, hex, final) {
  state.custom = { ...currentKeys(), [key]: hex };
  state.theme = 'custom';
  render();
  api.setRole(key, hex, final);
}

const wheelColor = (e) => {
  const box = wheel.getBoundingClientRect();
  const dx = (e.clientX - box.left) / box.width - 0.5;
  const dy = (e.clientY - box.top) / box.height - 0.5;
  const s = Math.min(1, Math.hypot(dx, dy) * 2);
  const h = ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360;
  hs = { h, s };
  // At black or white the pick wouldn't show, so the wheel brings it back to the middle
  const l = Number(lightness.value) / 1000;
  return fromHsl(h, s, l < 0.05 || l > 0.95 ? 0.5 : l);
};

wheel.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  setEyedrop(false);
  wheel.setPointerCapture(e.pointerId);
  setRole(selectedRole, wheelColor(e), false);
});
wheel.addEventListener('pointermove', (e) => {
  if (wheel.hasPointerCapture(e.pointerId)) setRole(selectedRole, wheelColor(e), false);
});
wheel.addEventListener('pointerup', (e) => {
  if (wheel.hasPointerCapture(e.pointerId)) setRole(selectedRole, wheelColor(e), true);
});

const lightnessColor = () => fromHsl(hs.h, hs.s, Number(lightness.value) / 1000);
lightness.addEventListener('pointerdown', () => setEyedrop(false));
lightness.addEventListener('input', () => setRole(selectedRole, lightnessColor(), false));
lightness.addEventListener('change', () => setRole(selectedRole, lightnessColor(), true));

// ---------- Eyedropper ----------
// On after a color box is clicked: a click anywhere on screen picks into that color. Esc stops it.

function setEyedrop(on) {
  if (eyedropping === on) return;
  showEyedrop(on);
  api.eyedrop(on);
}

function showEyedrop(on) {
  eyedropping = on;
  roles.toggleAttribute('data-picking', on);
  hint.textContent = on ? 'click on screen · Esc to stop' : 'click one to pick from screen';
  if (!on) showRole(selectedRole, currentKeys()[selectedRole]);
}

function editHex(button) {
  if (button.querySelector('input')) return;
  selectRole(button.dataset.key);
  const input = document.createElement('input');
  input.className = 'role-input';
  input.type = 'text';
  input.maxLength = 7;
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', `${button.firstChild.textContent} hex color`);
  const hexText = button.querySelector('.role-hex');
  input.value = hexText.textContent;
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    const hex = window.themes.parseHex(input.value);
    input.remove();
    hexText.hidden = false;
    if (save && hex) setRole(button.dataset.key, hex, true);
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());
  hexText.hidden = true;
  button.append(input);
  input.focus();
  input.select();
}

$('close').addEventListener('click', () => api.close());

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (eyedropping) setEyedrop(false);
  else api.close();
});

// The window fits the panel
new ResizeObserver(() => {
  const r = document.body.getBoundingClientRect();
  api.size(Math.ceil(r.width), Math.ceil(r.height));
}).observe(document.body);

api.onState((s) => {
  state = { theme: s.theme, custom: s.custom ?? null, dark: s.dark === true };
  if (!roles.querySelector('input')) render();
});
api.onEyedrop((on) => eyedropping !== on && showEyedrop(on));
api.onHover((hex) => {
  if (!eyedropping || roles.querySelector('input')) return;
  showRole(selectedRole, window.themes.parseHex(hex ?? '') ?? currentKeys()[selectedRole]);
});
api.onPick((hex) => {
  const clean = window.themes.parseHex(hex);
  if (clean) setRole(selectedRole, clean, true);
});

drawWheel();
showEyedrop(false);
render();
