// Theme colors: presets live in styles.css; custom colors and dark mode are derived here (OKLCH).
window.themes = (() => {
  const TOKENS = [
    'outer', 'card', 'card-edge', 'ink', 'muted', 'row', 'row-hover', 'done-row', 'done-box',
    'done-ink', 'check', 'box-border', 'accent', 'add-border', 'add-hover', 'track', 'fill',
  ];

  // ---------- Color math ----------

  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

  function parseHex(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return `#${h.toUpperCase()}`;
  }

  const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const rgbToHex = (rgb) =>
    `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

  function toOklch(hex) {
    const [r, g, b] = hexToRgb(hex).map(toLinear);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { L, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
  }

  function oklchToRgb(L, C, h) {
    const a = C * Math.cos((h * Math.PI) / 180);
    const b = C * Math.sin((h * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map(toGamma);
  }

  // Out-of-gamut colors keep their lightness and hue and lose chroma
  const fits = (rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);
  function inGamut(L, C, h) {
    const rgb = oklchToRgb(L, C, h);
    if (fits(rgb)) return rgb;
    let lo = 0;
    let hi = C;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (fits(oklchToRgb(L, mid, h))) lo = mid;
      else hi = mid;
    }
    return oklchToRgb(L, lo, h);
  }

  const oklch = (L, C, h) => rgbToHex(inGamut(L, C, h));

  const rgbTriple = (hex) => hexToRgb(hex).map((c) => Math.round(c * 255)).join(' ');

  // ---------- Custom theme from its key colors ----------
  // The five colors you pick; everything else is mixed from them
  const KEYS = ['outer', 'card', 'ink', 'fill', 'done-box'];

  const toLab = (hex) => {
    const { L, C, h } = toOklch(hex);
    const r = (h * Math.PI) / 180;
    return [L, C * Math.cos(r), C * Math.sin(r)];
  };
  const fromLab = ([L, a, b]) => oklch(L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360);
  const mix = (x, y, t) => {
    const p = toLab(x);
    const q = toLab(y);
    return fromLab(p.map((v, i) => v + (q[i] - v) * t));
  };

  function fromKeys(keys) {
    const { outer, card, ink, fill } = keys;
    const done = keys['done-box'];
    const f = toOklch(fill);
    const row = mix(card, outer, 0.3);
    return {
      outer,
      card,
      ink,
      fill,
      'done-box': done,
      'card-edge': toOklch(card).L > 0.9 ? '#FFFFFF' : mix(card, '#FFFFFF', 0.08),
      muted: mix(mix(ink, card, 0.3), fill, 0.12),
      row,
      'row-hover': mix(card, outer, 0.55),
      'done-row': mix(card, done, 0.1),
      'done-ink': mix(done, ink, 0.2),
      check: toOklch(done).L < 0.72 ? '#FFFFFF' : ink,
      'box-border': mix(mix(outer, ink, 0.3), fill, 0.2),
      accent: oklch(Math.min(f.L - 0.1, 0.52), f.C, f.h),
      'add-border': mix(outer, ink, 0.14),
      'add-hover': row,
      track: mix(outer, card, 0.1),
    };
  }

  // A preset's key colors, read from its block in styles.css
  function presetKeys(theme) {
    const probe = document.createElement('div');
    probe.dataset.theme = theme;
    probe.hidden = true;
    document.body.append(probe);
    const css = getComputedStyle(probe);
    const keys = Object.fromEntries(KEYS.map((k) => [k, parseHex(css.getPropertyValue(`--${k}`)) ?? '#808080']));
    probe.remove();
    return keys;
  }

  // ---------- Dark mode ----------
  // Each color keeps its hue and moves to a dark-mode lightness for its role.
  // [lightness, chroma cap, is a surface (borrows the theme's hue if nearly gray)]
  const DARK = {
    outer: [0.19, 0.03, true],
    card: [0.245, 0.022, true],
    'card-edge': [0.3, 0.02, true],
    ink: [0.93, 0.03],
    muted: [0.74, 0.05],
    row: [0.29, 0.025, true],
    'row-hover': [0.325, 0.03, true],
    'done-row': [0.27, 0.025, true],
    'done-box': [0.7, 0.14],
    'done-ink': [0.76, 0.06],
    check: [0.22, 0.02, true],
    'box-border': [0.55, 0.06],
    accent: [0.78, 0.12],
    'add-border': [0.42, 0.04, true],
    'add-hover': [0.29, 0.025, true],
    track: [0.33, 0.04, true],
    fill: [0.7, 0.14],
  };

  function darken(light) {
    const outer = toOklch(light.outer);
    const fill = toOklch(light.fill);
    const themeHue = outer.C >= 0.02 ? outer.h : fill.h;
    const tokens = {};
    for (const [name, [L, cap, surface]] of Object.entries(DARK)) {
      const c = toOklch(light[name]);
      const gray = c.C < 0.02;
      const hue = gray && surface ? themeHue : c.h;
      const chroma = gray && surface ? Math.min(outer.C, fill.C) * 0.5 : c.C;
      tokens[name] = oklch(L, Math.min(chroma, cap), hue);
    }
    return tokens;
  }

  // ---------- Apply ----------

  function apply({ keys, dark }) {
    const root = document.documentElement;
    for (const t of [...TOKENS, 'shadow']) root.style.removeProperty(`--${t}`);
    let tokens = keys ? fromKeys(keys) : null;
    if (dark) {
      if (!tokens) {
        const css = getComputedStyle(root);
        tokens = Object.fromEntries(TOKENS.map((t) => [t, parseHex(css.getPropertyValue(`--${t}`)) ?? '#808080']));
      }
      tokens = darken(tokens);
    }
    if (tokens) {
      for (const [name, value] of Object.entries(tokens)) root.style.setProperty(`--${name}`, value);
      root.style.setProperty('--shadow', dark ? '0 0 0' : rgbTriple(tokens.ink));
    }
    root.style.colorScheme = dark ? 'dark' : 'light';
    root.toggleAttribute('data-dark', Boolean(dark));
  }

  return { apply, presetKeys, KEYS, parseHex, toOklch, oklch, inGamut };
})();
