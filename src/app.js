'use strict';

// ---------- Storage ----------
// Falls back to localStorage outside Electron

const STORAGE_KEY = 'slash-todo';

const store = window.todoStore ?? {
  platform: null,
  async load() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch {
      return null;
    }
  },
  async save(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* storage unavailable: keep working in memory */
    }
  },
  saveNow(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* storage unavailable */
    }
  },
  fitHeight() {},
  setAppearance() {},
  colorsToggle() {},
  colorsButton() {},
  colorsState() {},
  onColorsOpen() {},
  onColorsTheme() {},
  onColorsRole() {},
  onSized() {},
  onRefit() {},
  onZoom() {},
  onTextScale() {},
  windowControl() {},
  onWindowPosition() {},
  onMoved() {},
  onMaximized() {},
  textSize() {},
  setFloat() {},
  onSoundStep() {},
  onSoundSet() {},
  soundVolume() {},
};

// Preset themes live in styles.css; "custom" is built from five key colors (src/themes.js)
const THEMES = { blush: 'Blush', winter: 'Winter', nature: 'Nature', summer: 'Summer', custom: 'Custom' };
const ROLES = [
  { key: 'outer', name: 'Background' },
  { key: 'card', name: 'Card' },
  { key: 'ink', name: 'Text' },
  { key: 'fill', name: 'Accent' },
  { key: 'done-box', name: 'Done' },
];
const cleanKeys = (keys) => {
  if (!keys || typeof keys !== 'object') return null;
  const clean = {};
  for (const { key } of ROLES) {
    const hex = window.themes.parseHex(keys[key] ?? '');
    if (!hex) return null;
    clean[key] = hex;
  }
  return clean;
};

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const SAMPLE = {
  theme: 'blush',
  tasks: [
    { id: newId(), text: 'Water the plants', done: true },
    { id: newId(), text: 'Send the weekly update', done: false },
    { id: newId(), text: 'Pick up fresh fruit', done: false },
    { id: newId(), text: 'Take a 10-minute walk', done: false },
  ],
};

// Confetti sound volume: Off, 25%, 50%, 75%, 100% (Cmd/Ctrl + Option/Alt + Up/Down)
const VOLUME_LEVELS = [0, 0.25, 0.5, 0.75, 1];
const DEFAULT_VOLUME = 0.75;
const cleanVolume = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME);

let state = { theme: 'blush', custom: null, dark: null, tasks: [], float: false, volume: DEFAULT_VOLUME };

function persist() {
  store.save(state).catch((err) => console.error('Could not save tasks', err));
}

// ---------- Elements ----------

const $ = (id) => document.getElementById(id);
const card = $('card');
const listScroll = $('list-scroll');
const list = $('tasks');
const addRow = $('add-row');
const progress = $('progress');
const progressFill = $('progress-fill');
const count = $('count');
const themeSwitch = $('theme-switch');
const floatToggle = $('float-toggle');
const darkToggle = $('dark-toggle');
const template = $('task-template');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// ---------- Rendering ----------

function render() {
  const active = document.activeElement?.closest('[data-id]') ? document.activeElement : null;
  const focusId = active?.closest('[data-id]').dataset.id;
  const focusClass = active?.classList[0];

  list.replaceChildren(...state.tasks.map(renderTask));
  renderSummary();

  // Restore focus after re-render
  if (focusId && focusClass) {
    list.querySelector(`[data-id="${CSS.escape(focusId)}"] .${focusClass}`)?.focus({ preventScroll: true });
  }
  fitWindow();
}

function renderTask(task) {
  const li = template.content.firstElementChild.cloneNode(true);
  li.dataset.id = task.id;
  li.classList.toggle('done', task.done);

  const box = li.querySelector('.box');
  box.setAttribute('aria-checked', String(task.done));
  box.setAttribute('aria-label', task.text);

  li.querySelector('.label').textContent = task.text;
  li.querySelector('.delete').setAttribute('aria-label', `Delete "${task.text}"`);
  return li;
}

function renderSummary() {
  const total = state.tasks.length;
  const done = state.tasks.filter((t) => t.done).length;
  count.textContent = total ? `${done} / ${total}` : 'Nothing to do yet';
  setProgress(total ? done / total : 0);
  progress.setAttribute('aria-valuemax', String(total));
  progress.setAttribute('aria-valuenow', String(done));
}

// Dark mode follows the system until the moon button is used
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const isDark = () => state.dark ?? systemDark.matches;

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  window.themes.apply({ keys: state.theme === 'custom' ? state.custom : null, dark: isDark() });
  const darkLabel = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
  darkToggle.setAttribute('aria-pressed', String(isDark()));
  darkToggle.setAttribute('aria-label', darkLabel);
  darkToggle.title = darkLabel;
  store.colorsState({ theme: state.theme, custom: state.custom, dark: isDark() });
  sendAppearanceSoon();
}

systemDark.addEventListener('change', () => state.dark === null && applyTheme());

// Window background + app icon, drawn from the theme colors
let appearanceRun = 0;
let appearanceTimer;
function sendAppearanceSoon() {
  clearTimeout(appearanceTimer);
  appearanceTimer = setTimeout(sendAppearance, 120);
}
async function sendAppearance() {
  const run = ++appearanceRun;
  const images = await window.appIcon.images();
  if (run === appearanceRun) store.setAppearance(images);
}

function applyFloat() {
  const label = state.float ? 'Stop floating on top' : 'Float on top of other windows';
  floatToggle.setAttribute('aria-pressed', String(state.float));
  floatToggle.setAttribute('aria-label', label);
  floatToggle.title = label;
  store.setFloat(state.float);
}

function fitWindow() {
  const body = getComputedStyle(document.body);
  const hidden = listScroll.scrollHeight - listScroll.clientHeight;
  const height = parseFloat(body.paddingTop) + card.offsetHeight + hidden + parseFloat(body.paddingBottom);
  store.fitHeight(height);
}

// When the window is made flat, everything shrinks to fit instead of the footer falling out.
// Reports the card's height without its task list, split into the part that scales with the page
// and the part kept legible (footer plus one whole task), in unzoomed CSS px.
const LIST_PAD = 10; // px, the list's top and bottom padding
const ROW_FALLBACK = 46; // px
function listMin() {
  const row = listScroll.querySelector('.task, .add-row');
  const height = row ? row.getBoundingClientRect().height / legible : 0;
  return (height > 0 ? height : ROW_FALLBACK) + LIST_PAD;
}
let needSent = '';
function reportMinHeight() {
  const body = getComputedStyle(document.body);
  const footer = document.querySelector('.footer').getBoundingClientRect().height;
  const fixed =
    parseFloat(body.paddingTop) + card.offsetHeight - listScroll.offsetHeight + parseFloat(body.paddingBottom);
  const need = { scaled: Math.round(fixed - footer), legible: Math.round(footer / legible + listMin()) };
  const key = `${need.scaled}/${need.legible}`;
  if (key === needSent) return;
  needSent = key;
  store.cardNeed(need);
}
new ResizeObserver(() => requestAnimationFrame(reportMinHeight)).observe(card);

// ---------- Row animation (FLIP) ----------

function rowPositions() {
  const positions = new Map();
  for (const li of list.children) {
    if (li.dataset.id) positions.set(li.dataset.id, li.getBoundingClientRect().top);
  }
  return positions;
}

function slideFrom(before, easing = 'cubic-bezier(0.2, 0.7, 0.3, 1)') {
  if (reduceMotion.matches) return;
  const moved = [];
  for (const li of list.children) {
    const old = before.get(li.dataset.id);
    if (old === undefined) continue;
    const delta = old - li.getBoundingClientRect().top;
    if (Math.abs(delta) < 1) continue;
    li.style.transition = 'none';
    li.style.transform = `translateY(${unzoom(delta)}px)`;
    moved.push(li);
  }
  if (!moved.length) return;
  list.getBoundingClientRect();
  for (const li of moved) {
    li.style.transition = `transform 0.32s ${easing}, background-color 0.15s ease`;
    li.style.transform = '';
    li.addEventListener('transitionend', () => (li.style.transition = ''), { once: true });
  }
}

function update(change, easing) {
  const before = rowPositions();
  change();
  persist();
  render();
  slideFrom(before, easing);
}

// ---------- Jelly rows ----------
// Added tasks plop in and wobble like jelly; deleted ones squish flat and blob away.
// A springy height g drives the shape: g < 1 is squashed, g > 1 stretched. Width chases the
// opposite of the height on a softer spring of its own, so it lags behind and the row sloshes
// like a blob instead of scaling in step.
const JELLY_IN = { stiffness: 85, damping: 15 };
const JELLY_OUT = { stiffness: 55, damping: 13 };
const JELLY_WIDTH = { stiffness: 60, damping: 13 };
const JELLY_WIDE = 0.3; // how much wider a row gets per unit it squashes
const JELLY_SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)'; // rows ease softly into a gap

function drawJelly(li, height, width, fade = 1) {
  li.style.transform = `scale(${Math.max(0, width).toFixed(4)}, ${Math.max(0, height).toFixed(4)})`;
  li.style.opacity = fade >= 1 ? '' : fade.toFixed(3);
}

const jellyWidthFor = (g) => 1 + (1 - g) * JELLY_WIDE;

function jelly(li, { from, to, velocity = 0, spring, fade, done }) {
  let g = from;
  let v = velocity;
  let w = jellyWidthFor(from);
  let wv = 0;
  let last = performance.now();
  let stopped = false;
  const start = last;
  li.style.transition = 'none';
  li.style.willChange = 'transform';
  const step = (now) => {
    if (stopped) return;
    if (!li.isConnected) return done?.();
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    v += (spring.stiffness * (to - g) - spring.damping * v) * dt;
    g += v * dt;
    wv += (JELLY_WIDTH.stiffness * (jellyWidthFor(g) - w) - JELLY_WIDTH.damping * wv) * dt;
    w += wv * dt;
    drawJelly(li, g, w, fade ? fade(now - start, g) : 1);
    const still = Math.abs(v) < 0.02 && Math.abs(wv) < 0.02;
    if (still && Math.abs(to - g) < 0.002 && Math.abs(jellyWidthFor(to) - w) < 0.002) {
      li.style.transform = '';
      li.style.opacity = '';
      li.style.transition = '';
      li.style.willChange = '';
      return done?.();
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return () => (stopped = true);
}

function jellyIn(id) {
  if (reduceMotion.matches) return;
  const li = list.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!li) return;
  li.style.transformOrigin = '50% 100%';
  drawJelly(li, 0.55, jellyWidthFor(0.55));
  jelly(li, {
    from: 0.55,
    to: 1,
    velocity: 0,
    spring: JELLY_IN,
    done: () => (li.style.transformOrigin = ''),
  });
}

// Melts the row away: its height and the gap under it shrink on a soft spring while it spreads
// sideways and fades, so the tasks below ooze up with it instead of jumping once it's gone
const JELLY_OUT_MAX_MS = 900;
function jellyOut(li, done) {
  if (reduceMotion.matches || !li) return done();
  li.classList.add('leaving');
  const height = parseFloat(getComputedStyle(li).height);
  const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
  const last = li === list.lastElementChild;
  let g = 1;
  let v = 0;
  let w = 1;
  let wv = 0;
  let prev = performance.now();
  const start = prev;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    li.style.opacity = '0';
    done();
  };
  li.style.transition = 'none';
  li.style.willChange = 'transform, height';
  li.style.minHeight = '0';
  li.style.overflow = 'hidden';
  const step = (now) => {
    if (finished || !li.isConnected) return;
    const dt = Math.min(0.032, (now - prev) / 1000);
    prev = now;
    v += (JELLY_OUT.stiffness * (0 - g) - JELLY_OUT.damping * v) * dt;
    g = Math.max(0, g + v * dt);
    wv += (JELLY_WIDTH.stiffness * (jellyWidthFor(g) - w) - JELLY_WIDTH.damping * wv) * dt;
    w += wv * dt;
    li.style.height = `${(height * g).toFixed(2)}px`;
    li.style[last ? 'marginTop' : 'marginBottom'] = `${(-gap * (1 - g)).toFixed(2)}px`;
    li.style.transform = `scaleX(${w.toFixed(4)})`;
    li.style.opacity = Math.min(1, g * 1.3).toFixed(3);
    if (g < 0.01 || now - start > JELLY_OUT_MAX_MS) return finish();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- Actions ----------

const indexOf = (id) => state.tasks.findIndex((t) => t.id === id);
const findTask = (id) => state.tasks.find((t) => t.id === id);

function toggle(id) {
  const index = indexOf(id);
  if (index < 0) return;
  update(() => {
    const [task] = state.tasks.splice(index, 1);
    task.done = !task.done;
    if (task.done) {
      state.tasks.unshift(task);
    } else {
      const firstOpen = state.tasks.findIndex((t) => !t.done);
      state.tasks.splice(firstOpen < 0 ? state.tasks.length : firstOpen, 0, task);
    }
  });
  if (state.tasks.every((t) => t.done)) confetti();
}

function move(from, to) {
  if (from === to || from < 0 || to < 0 || to >= state.tasks.length) return;
  update(() => {
    const [task] = state.tasks.splice(from, 1);
    state.tasks.splice(to, 0, task);
  });
}

function remove(id) {
  if (indexOf(id) < 0) return;
  const li = list.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (li?.classList.contains('leaving')) return;
  const hadFocus = li?.contains(document.activeElement);
  if (hadFocus) addRow.focus({ preventScroll: true });
  jellyOut(li, () => {
    const index = indexOf(id);
    if (index < 0) return;
    update(() => state.tasks.splice(index, 1), JELLY_SETTLE);
    if (hadFocus) {
      const next = list.children[index] ?? list.children[index - 1];
      (next?.querySelector('.box') ?? addRow).focus();
    }
  });
}

function rename(id, text) {
  const task = findTask(id);
  if (!task) return;
  const clean = text.trim();
  if (!clean) return remove(id);
  task.text = clean;
  persist();
}

// onDone(text | null); null = cancelled
function openEditor(li, { value = '', placeholder = '', onDone }) {
  li.classList.add('editing');
  const input = document.createElement('input');
  input.className = 'edit';
  input.type = 'text';
  input.value = value;
  input.placeholder = placeholder;
  input.maxLength = 500;
  input.setAttribute('aria-label', placeholder || 'Edit task');
  li.querySelector('.label')?.replaceWith(input);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);

  let finished = false;
  const finish = (text) => {
    if (finished) return;
    finished = true;
    onDone(text);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(input.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(null);
    }
  });
  input.addEventListener('blur', () => finish(input.value));
  fitWindow();
  return input;
}

function editTask(li) {
  const task = findTask(li.dataset.id);
  if (!task || li.classList.contains('editing')) return;
  openEditor(li, {
    value: task.text,
    onDone: (text) => {
      if (text !== null) rename(task.id, text);
      if (findTask(task.id)) {
        render();
        list.querySelector(`[data-id="${CSS.escape(task.id)}"] .box`)?.focus();
      }
    },
  });
}

function openDraft() {
  addRow.hidden = true;
  const li = template.content.firstElementChild.cloneNode(true);
  li.classList.add('draft');
  li.querySelector('.box').disabled = true;
  li.querySelector('.box').tabIndex = -1;
  list.append(li);
  li.scrollIntoView({ block: 'nearest' });

  openEditor(li, {
    placeholder: 'What needs doing?',
    onDone: (text) => {
      const clean = text?.trim();
      const keepGoing = clean && document.activeElement?.classList.contains('edit');
      const task = clean ? { id: newId(), text: clean, done: false } : null;
      if (task) {
        state.tasks.push(task);
        persist();
      }
      addRow.hidden = false;
      render();
      if (task) jellyIn(task.id);
      if (keepGoing) openDraft();
      else if (text === null) addRow.focus();
    },
  });
}

// ---------- Drag to reorder ----------

const DRAG_START_DISTANCE = 5;
const EDGE_SCROLL_ZONE = 36;
let drag = null;
let ignoreClicksUntil = 0;

list.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || drag) return;
  const li = e.target.closest('.task');
  if (!li?.dataset.id || e.target.closest('.delete')) return;
  if (list.querySelector('.editing')) return;
  drag = { li, pointerId: e.pointerId, startY: e.clientY, lastY: e.clientY, active: false };
});

function startDrag() {
  const rows = [...list.children].filter((row) => row.dataset.id);
  const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
  const scroll = listScroll.scrollTop;
  Object.assign(drag, {
    active: true,
    rows,
    from: rows.indexOf(drag.li),
    startScroll: scroll,
    slot: drag.li.getBoundingClientRect().height + gap,
    centers: rows.map((row) => {
      const box = row.getBoundingClientRect();
      return box.top + box.height / 2 + scroll;
    }),
  });
  drag.to = drag.from;
  clearTimeout(clickTimer);
  try {
    drag.li.setPointerCapture(drag.pointerId);
  } catch {
    /* pointer already released */
  }
  drag.li.classList.add('dragging');
  list.classList.add('reordering');
  document.body.classList.add('is-dragging');
  drag.frame = requestAnimationFrame(scrollNearEdges);
}

function updateDrag() {
  const raw = drag.lastY - drag.startY + (listScroll.scrollTop - drag.startScroll);
  const first = drag.centers[0] - drag.centers[drag.from];
  const last = drag.centers[drag.centers.length - 1] - drag.centers[drag.from];
  const dy = Math.min(last, Math.max(first, raw));
  drag.li.style.transform = `translateY(${unzoom(dy)}px) scale(1.015)`;
  const center = drag.centers[drag.from] + raw;
  let to = drag.from;
  drag.rows.forEach((row, i) => {
    let shift = 0;
    if (i < drag.from && center < drag.centers[i]) {
      shift = drag.slot;
      to -= 1;
    } else if (i > drag.from && center > drag.centers[i]) {
      shift = -drag.slot;
      to += 1;
    }
    if (i !== drag.from) row.style.transform = shift ? `translateY(${unzoom(shift)}px)` : '';
  });
  drag.to = to;
}

function scrollNearEdges() {
  if (!drag?.active) return;
  const box = listScroll.getBoundingClientRect();
  const y = drag.lastY;
  let speed = 0;
  if (y < box.top + EDGE_SCROLL_ZONE) speed = -Math.min(12, Math.ceil((box.top + EDGE_SCROLL_ZONE - y) / 3));
  else if (y > box.bottom - EDGE_SCROLL_ZONE) speed = Math.min(12, Math.ceil((y - box.bottom + EDGE_SCROLL_ZONE) / 3));
  if (speed) {
    const before = listScroll.scrollTop;
    listScroll.scrollTop += speed;
    if (listScroll.scrollTop !== before) updateDrag();
  }
  drag.frame = requestAnimationFrame(scrollNearEdges);
}

window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  drag.lastY = e.clientY;
  if (!drag.active) {
    if (Math.abs(e.clientY - drag.startY) < DRAG_START_DISTANCE) return;
    startDrag();
  }
  e.preventDefault();
  updateDrag();
});

function endDrag(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const finished = drag;
  drag = null;
  if (!finished.active) return;

  cancelAnimationFrame(finished.frame);
  ignoreClicksUntil = performance.now() + 300;

  const before = rowPositions();
  list.classList.remove('reordering');
  document.body.classList.remove('is-dragging');
  finished.li.classList.remove('dragging');
  for (const row of finished.rows) row.style.transform = '';

  if (finished.to !== finished.from) {
    const [task] = state.tasks.splice(finished.from, 1);
    state.tasks.splice(finished.to, 0, task);
    persist();
  }
  render();
  slideFrom(before);
}

window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);

// ---------- Events ----------

// Click toggles, double click edits
let clickTimer = null;

list.addEventListener('click', (e) => {
  if (performance.now() < ignoreClicksUntil) return;
  const li = e.target.closest('.task');
  if (!li || li.classList.contains('editing') || li.classList.contains('draft')) return;
  if (e.target.closest('.delete')) return remove(li.dataset.id);
  if (e.target.closest('.box')) return toggle(li.dataset.id);
  if (e.target.closest('.label')) {
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => toggle(li.dataset.id), 220);
  }
});

list.addEventListener('dblclick', (e) => {
  const li = e.target.closest('.task');
  if (!li || !e.target.closest('.label')) return;
  clearTimeout(clickTimer);
  editTask(li);
});

list.addEventListener('keydown', (e) => {
  if (!e.target.classList.contains('box')) return;
  const li = e.target.closest('.task');
  const index = indexOf(li.dataset.id);
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    move(index, index + (e.key === 'ArrowUp' ? -1 : 1));
    list.querySelector(`[data-id="${CSS.escape(li.dataset.id)}"] .box`)?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'F2') {
    e.preventDefault();
    editTask(li);
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    remove(li.dataset.id);
  }
});

addRow.addEventListener('click', openDraft);

themeSwitch.addEventListener('click', () => store.colorsToggle(buttonRect()));

darkToggle.addEventListener('click', () => {
  state.dark = !isDark();
  applyTheme();
  persist();
});

floatToggle.addEventListener('click', () => {
  state.float = !state.float;
  applyFloat();
  persist();
});

// Save any open edit on close
window.addEventListener('beforeunload', () => {
  if (document.activeElement?.classList.contains('edit')) document.activeElement.blur();
  store.saveNow(state);
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !addRow.hidden) {
    e.preventDefault();
    openDraft();
  }
});

new ResizeObserver(fitWindow).observe(card);

store.onSized((sized) => {
  document.documentElement.toggleAttribute('data-sized', sized);
  if (!sized) fitWindow();
});
store.onRefit(fitWindow);

// ---------- Text size ----------
// Title gets TITLE_SHARE of the change, capped at TITLE_MAX
const TITLE_SHARE = 0.35;
const TITLE_MAX = 1.2;
store.onTextScale((scale) => {
  const root = document.documentElement.style;
  root.setProperty('--text', String(scale));
  root.setProperty('--title-text', String(Math.min(TITLE_MAX, 1 + (scale - 1) * TITLE_SHARE)));
});

// ---------- Minimum legible size ----------
// Cards, window buttons and footer never shrink below LEGIBLE_SCALE (CSS zoom --legible)
const LEGIBLE_SCALE = 0.85;
let legible = 1;
let pageZoom = 1;
function unzoom(px) {
  return px / legible;
}
store.onZoom((zoom) => {
  pageZoom = zoom;
  legible = Math.max(1, LEGIBLE_SCALE / zoom);
  document.documentElement.style.setProperty('--legible', String(legible));
  fitWindow();
  requestAnimationFrame(reportMinHeight);
});

// ---------- Jiggle ----------
// Card leans and squishes while the window is dragged, then settles
const JIGGLE_MAX = 10; // px
const JIGGLE_LEAN = 0.012; // px per px/s
const JIGGLE_SMOOTHING = 0.3;
const JIGGLE_IN = { stiffness: 220, damping: 30 };
const JIGGLE_OUT = { stiffness: 30, damping: 7.5 };
const JIGGLE_OUT_SPEED = 45; // px/s
const JIGGLE_SWING = { stiffness: 90, damping: 8 };
const JIGGLE_SWING_SPEED = 150; // px/s
const JIGGLE_MOVING = 40; // px/s
const reported = { x: 0, y: 0, at: -1 }; // Mac
store.onWindowPosition(({ x, y }) => Object.assign(reported, { x, y, at: performance.now() }));
const windowPosition = () =>
  store.platform === 'darwin' && reported.at >= 0 ? [reported.x, reported.y] : [window.screenX, window.screenY];
const jiggle = { x: 0, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, sx: 0, sy: 0, time: 0, still: 0, frame: 0 };
const soft = (v) => JIGGLE_MAX * Math.tanh(v / JIGGLE_MAX);

function drawJiggle() {
  const x = soft(jiggle.x);
  const y = soft(jiggle.y);
  if (Math.abs(x) < 0.02 && Math.abs(y) < 0.02) {
    card.style.transform = '';
    return;
  }
  const h = card.offsetHeight || 400;
  const lean = (Math.atan(x / h) * 180) / Math.PI;
  const stretch = y / h;
  card.style.transform =
    `translateX(${(x * 0.15).toFixed(2)}px) skewX(${lean.toFixed(3)}deg) ` +
    `scale(${(1 - stretch * 0.5).toFixed(4)}, ${(1 + stretch).toFixed(4)})`;
}

function jiggleStep(now) {
  const dt = Math.max(0.004, Math.min(0.05, (now - jiggle.time) / 1000));
  jiggle.time = now;
  const [sx, sy] = windowPosition();
  const rawX = (sx - jiggle.sx) / dt / pageZoom;
  const rawY = (sy - jiggle.sy) / dt / pageZoom;
  jiggle.sx = sx;
  jiggle.sy = sy;
  jiggle.wx += (rawX - jiggle.wx) * JIGGLE_SMOOTHING;
  jiggle.wy += (rawY - jiggle.wy) * JIGGLE_SMOOTHING;

  for (const [p, v, w] of [['x', 'vx', 'wx'], ['y', 'vy', 'wy']]) {
    const target = soft(-jiggle[w] * JIGGLE_LEAN);
    const dragging = Math.abs(jiggle[w]) > JIGGLE_MOVING;
    const leaningIn = Math.abs(target) > Math.abs(jiggle[p]) && target * jiggle[p] >= 0;
    const swinging = dragging && !leaningIn && target * jiggle[p] < 0;
    const mode = leaningIn ? JIGGLE_IN : swinging ? JIGGLE_SWING : JIGGLE_OUT;
    const limit = leaningIn ? Infinity : swinging ? JIGGLE_SWING_SPEED : JIGGLE_OUT_SPEED;
    jiggle[v] += (mode.stiffness * (target - jiggle[p]) - mode.damping * jiggle[v]) * dt;
    jiggle[v] = Math.max(-limit, Math.min(limit, jiggle[v]));
    jiggle[p] += jiggle[v] * dt;
  }
  drawJiggle();

  const moving = Math.abs(rawX) + Math.abs(rawY) > 1;
  jiggle.still = moving ? 0 : jiggle.still + dt;
  const calm = Math.hypot(jiggle.x, jiggle.y) < 0.03 && Math.hypot(jiggle.vx, jiggle.vy) < 0.3;
  if (jiggle.still > 0.25 && calm) {
    Object.assign(jiggle, { x: 0, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, frame: 0 });
    card.style.transform = '';
    return;
  }
  jiggle.frame = requestAnimationFrame(jiggleStep);
}

store.onMoved(() => {
  if (reduceMotion.matches || drag || jiggle.frame) return;
  [jiggle.sx, jiggle.sy] = windowPosition();
  jiggle.time = performance.now() - 16;
  jiggle.still = 0;
  jiggle.frame = requestAnimationFrame(jiggleStep);
});

const maximizeButton = document.querySelector('[data-window="maximize"]');
document.getElementById('window-controls').addEventListener('click', (e) => {
  const button = e.target.closest('[data-window]');
  if (button) store.windowControl(button.dataset.window);
});
store.onMaximized((on) => {
  document.documentElement.toggleAttribute('data-maximized', on);
  const label = on ? 'Restore window size' : 'Maximize';
  maximizeButton.setAttribute('aria-label', label);
  maximizeButton.title = label;
});

let wheelAt = 0;
window.addEventListener(
  'wheel',
  (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 60 || e.deltaY === 0) return;
    wheelAt = now;
    store.textSize(e.deltaY < 0 ? 1 : -1);
  },
  { passive: false },
);

// ---------- Progress bar ----------
// The fill springs to its new length, overshoots a little and settles; the bar puffs up as it moves.

const PROGRESS_SPRING = { stiffness: 260, damping: 22 };
const fillBar = { x: null, v: 0, target: 0, frame: 0, last: 0 };

function drawProgress() {
  const puff = Math.min(0.15, Math.abs(fillBar.v) * 0.05);
  progressFill.style.transform = `translateX(${(fillBar.x - 1) * 100}%)`;
  progress.style.transform = puff > 0.005 ? `scaleY(${1 + puff})` : '';
}

function setProgress(fraction) {
  fillBar.target = fraction;
  if (fillBar.x === null || reduceMotion.matches) {
    fillBar.x = fraction;
    fillBar.v = 0;
    drawProgress();
    return;
  }
  if (fillBar.frame) return;
  fillBar.last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.032, (now - fillBar.last) / 1000);
    fillBar.last = now;
    fillBar.v += (PROGRESS_SPRING.stiffness * (fillBar.target - fillBar.x) - PROGRESS_SPRING.damping * fillBar.v) * dt;
    fillBar.x += fillBar.v * dt;
    drawProgress();
    if (Math.abs(fillBar.target - fillBar.x) < 0.0005 && Math.abs(fillBar.v) < 0.005) {
      fillBar.x = fillBar.target;
      fillBar.v = 0;
      drawProgress();
      fillBar.frame = 0;
      return;
    }
    fillBar.frame = requestAnimationFrame(step);
  };
  fillBar.frame = requestAnimationFrame(step);
}

// ---------- Scrollbar ----------
// Drawn instead of the native one: wider to grab, and the thumb chases the scroll position on a
// spring, stretching with speed and wobbling a little when it stops.

const scrollbar = $('scrollbar');
const scrollThumb = scrollbar.querySelector('.scrollbar-thumb');
const SCROLL_SPRING = { stiffness: 600, damping: 26 };
const SCROLL_INSET = 4; // px kept clear at each end of the track
const bar = { track: 0, thumb: 0, y: null, v: 0, target: 0, frame: 0, last: 0, drag: null };

function layoutScrollbar() {
  const room = listScroll.scrollHeight - listScroll.clientHeight;
  scrollbar.hidden = room <= 1;
  if (scrollbar.hidden) return;
  bar.track = listScroll.clientHeight - SCROLL_INSET * 2;
  bar.thumb = Math.max(28, Math.round((bar.track * listScroll.clientHeight) / listScroll.scrollHeight));
  scrollbar.style.top = `${listScroll.offsetTop + SCROLL_INSET}px`;
  scrollbar.style.height = `${bar.track}px`;
  scrollThumb.style.height = `${bar.thumb}px`;
  moveScrollThumb();
}

function moveScrollThumb() {
  const room = listScroll.scrollHeight - listScroll.clientHeight;
  bar.target = room > 0 ? (listScroll.scrollTop / room) * (bar.track - bar.thumb) : 0;
  if (bar.y === null || reduceMotion.matches) {
    bar.y = bar.target;
    bar.v = 0;
    drawScrollThumb();
    return;
  }
  if (bar.frame) return;
  bar.last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.032, (now - bar.last) / 1000);
    bar.last = now;
    bar.v += (SCROLL_SPRING.stiffness * (bar.target - bar.y) - SCROLL_SPRING.damping * bar.v) * dt;
    bar.y += bar.v * dt;
    drawScrollThumb();
    if (Math.abs(bar.target - bar.y) < 0.2 && Math.abs(bar.v) < 4) {
      bar.y = bar.target;
      bar.v = 0;
      drawScrollThumb();
      bar.frame = 0;
      return;
    }
    bar.frame = requestAnimationFrame(step);
  };
  bar.frame = requestAnimationFrame(step);
}

function drawScrollThumb() {
  const stretch = Math.min(0.12, Math.abs(bar.v) * 0.00025);
  scrollThumb.style.transform = `translateY(${bar.y}px) scale(${1 - stretch * 0.5}, ${1 + stretch})`;
}

// Grab the thumb to drag; click the track to jump there
scrollbar.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  const room = listScroll.scrollHeight - listScroll.clientHeight;
  const box = scrollbar.getBoundingClientRect();
  const scale = box.height / bar.track || 1; // the card may be squished mid-jiggle
  const at = (e.clientY - box.top) / scale;
  if (at < bar.target || at > bar.target + bar.thumb) {
    listScroll.scrollTop = ((at - bar.thumb / 2) / (bar.track - bar.thumb)) * room;
  }
  bar.drag = { y: e.clientY, scroll: listScroll.scrollTop, perPx: room / (bar.track - bar.thumb) / scale };
  scrollbar.setPointerCapture(e.pointerId);
  scrollbar.classList.add('dragging');
});
scrollbar.addEventListener('pointermove', (e) => {
  if (bar.drag) listScroll.scrollTop = bar.drag.scroll + (e.clientY - bar.drag.y) * bar.drag.perPx;
});
const endScrollDrag = () => {
  bar.drag = null;
  scrollbar.classList.remove('dragging');
};
scrollbar.addEventListener('pointerup', endScrollDrag);
scrollbar.addEventListener('pointercancel', endScrollDrag);

listScroll.addEventListener('scroll', moveScrollThumb, { passive: true });
new ResizeObserver(layoutScrollbar).observe(listScroll);
new ResizeObserver(layoutScrollbar).observe(list);

// ---------- Confetti (all tasks done) ----------

// Played with the confetti (assets/sounds/shine.mp3)
const cheer = new Audio('../assets/sounds/shine.mp3');
cheer.preload = 'auto';
const CHEER_FADE = { start: 1800, end: 2600 }; // ms; the confetti is gone by the end
const PREVIEW_FADE = { start: 350, end: 700 }; // a short taste when the volume changes
let cheerFade = 0;
function popperSound(fadeTimes = CHEER_FADE) {
  cancelAnimationFrame(cheerFade);
  const volume = state.volume;
  if (!volume) {
    cheer.pause();
    return;
  }
  cheer.volume = volume;
  cheer.currentTime = 0;
  cheer.play().catch((err) => console.error('Could not play the confetti sound', err));
  const t0 = performance.now();
  const fade = (now) => {
    const left = 1 - (now - t0 - fadeTimes.start) / (fadeTimes.end - fadeTimes.start);
    cheer.volume = volume * Math.min(1, Math.max(0, left));
    if (left > 0) cheerFade = requestAnimationFrame(fade);
    else cheer.pause();
  };
  cheerFade = requestAnimationFrame(fade);
}

// Set from the Mac Sound menu or the shortcuts; plays a short preview at the new level
function setVolume(level) {
  const next = cleanVolume(level);
  if (next === state.volume) return;
  state.volume = next;
  persist();
  store.soundVolume(next);
  popperSound(PREVIEW_FADE);
}
function stepVolume(direction) {
  // Snap to the nearest level first, so a hand-edited value still steps cleanly
  const nearest = VOLUME_LEVELS.reduce((best, v, i) =>
    Math.abs(v - state.volume) < Math.abs(VOLUME_LEVELS[best] - state.volume) ? i : best, 0);
  const index = Math.min(VOLUME_LEVELS.length - 1, Math.max(0, nearest + (direction > 0 ? 1 : -1)));
  setVolume(VOLUME_LEVELS[index]);
}
store.onSoundStep((direction) => (direction === 1 || direction === -1) && stepVolume(direction));
store.onSoundSet((level) => VOLUME_LEVELS.includes(level) && setVolume(level));

// Little themed shapes mixed into the confetti for the preset themes.
// Each draws centered on 0,0 with radius r in the current fill color.
const CONFETTI_SHAPES = {
  blush(ctx, r, accent) {
    // Five-petal flower with a contrasting center
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  },
  winter(ctx, r) {
    // Six arms, each with a pair of small branches
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = Math.max(1.2, r * 0.18);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.moveTo(0, 0);
      ctx.lineTo(c * r, s * r);
      for (const side of [-1, 1]) {
        const b = a + side * 0.75;
        ctx.moveTo(c * r * 0.55, s * r * 0.55);
        ctx.lineTo(c * r * 0.55 + Math.cos(b) * r * 0.35, s * r * 0.55 + Math.sin(b) * r * 0.35);
      }
    }
    ctx.stroke();
  },
  nature(ctx, r, accent) {
    // Pointed leaf with a center vein
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.95, 0, 0, r);
    ctx.quadraticCurveTo(-r * 0.95, 0, 0, -r);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.globalAlpha *= 0.7;
    ctx.lineWidth = Math.max(0.7, r * 0.08);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.6);
    ctx.lineTo(0, r * 0.85);
    ctx.stroke();
  },
  summer(ctx, r) {
    // Round sun with eight rays
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = Math.max(1.2, r * 0.18);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.stroke();
  },
};

function confetti() {
  popperSound();
  if (reduceMotion.matches) return;
  document.querySelector('.confetti')?.remove();
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W = window.innerWidth;
  const H = window.innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  const css = getComputedStyle(document.body);
  const colors = ['--fill', '--accent', '--done-box', '--box-border'].map((v) => css.getPropertyValue(v).trim());
  colors.push('#E8B04B');
  const pick = (not) => {
    const options = colors.filter((c) => c !== not);
    return options[Math.floor(Math.random() * options.length)];
  };
  const cardColor = css.getPropertyValue('--card').trim();

  // Preset themes swap about a third of the pieces for their own shape
  const themed = CONFETTI_SHAPES[state.theme];

  // Burst up from the progress bar
  const bar = progress.getBoundingClientRect();
  const pieces = Array.from({ length: 90 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.3;
    const speed = 380 + Math.random() * 420;
    const color = colors[Math.floor(Math.random() * colors.length)];
    if (themed && Math.random() < 0.35) {
      return {
        x: bar.left + Math.random() * bar.width,
        y: bar.top,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        shape: themed,
        r: 4.5 + Math.random() * 2.5,
        detail: state.theme === 'nature' ? cardColor : pick(color),
        spin: (Math.random() - 0.5) * 6,
        turn: Math.random() * Math.PI * 2,
        flutter: Math.random() * Math.PI * 2,
        color,
      };
    }
    return {
      x: bar.left + Math.random() * bar.width,
      y: bar.top,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      w: 5 + Math.random() * 5,
      h: 3 + Math.random() * 4,
      round: Math.random() < 0.25,
      spin: (Math.random() - 0.5) * 12,
      turn: Math.random() * Math.PI * 2,
      flutter: Math.random() * Math.PI * 2,
      color,
    };
  });

  const LIFE = 2600;
  let start = null;
  let last = null;
  const frame = (now) => {
    start ??= now;
    const dt = Math.min(0.05, (now - (last ?? now)) / 1000);
    last = now;
    const age = now - start;
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = Math.min(1, (LIFE - age) / 600);
    for (const p of pieces) {
      p.vy += 900 * dt;
      p.vx *= 1 - 1.6 * dt;
      p.vy *= 1 - 1.6 * dt;
      p.flutter += 6 * dt;
      p.turn += p.spin * dt;
      p.x += (p.vx + Math.sin(p.flutter) * 30) * dt;
      p.y += p.vy * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.turn);
      ctx.fillStyle = p.color;
      // Flip like a tumbling flake: squash one axis as it turns over
      ctx.scale(1, Math.cos(p.flutter));
      if (p.shape) {
        p.shape(ctx, p.r, p.detail);
      } else if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.h / 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    if (age < LIFE) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

// ---------- Colors panel ----------
// Opens in its own window beside the app (src/colors.js); its edits are applied and saved here

// The palette button, in window pixels; the eyedropper leaves it clickable
function buttonRect() {
  const r = themeSwitch.getBoundingClientRect();
  return { x: r.left * pageZoom, y: r.top * pageZoom, width: r.width * pageZoom, height: r.height * pageZoom };
}

const presetCache = {};
const currentKeys = () =>
  (state.theme === 'custom' && state.custom) || (presetCache[state.theme] ??= window.themes.presetKeys(state.theme));

let colorsOpen = false;
store.onColorsOpen((open) => {
  colorsOpen = open;
  themeSwitch.setAttribute('aria-expanded', String(open));
});
window.addEventListener('resize', () => colorsOpen && store.colorsButton(buttonRect()));

store.onColorsTheme((theme) => {
  if (!THEMES[theme] || (theme === 'custom' && !state.custom)) return;
  state.theme = theme;
  applyTheme();
  persist();
});

// Editing a preset starts a custom theme from its colors
store.onColorsRole(({ key, hex, final }) => {
  const clean = window.themes.parseHex(hex);
  if (!clean || !ROLES.some((r) => r.key === key)) return;
  state.custom = { ...currentKeys(), [key]: clean };
  state.theme = 'custom';
  applyTheme();
  if (final) persist();
});

// ---------- Start ----------

(async function start() {
  if (store.platform) document.documentElement.dataset.platform = store.platform;
  let saved = null;
  try {
    saved = await store.load();
  } catch (err) {
    console.error('Could not load tasks', err);
  }
  const isValid = saved && Array.isArray(saved.tasks);
  state = isValid
    ? {
        theme: THEMES[saved.theme] && (saved.theme !== 'custom' || cleanKeys(saved.custom)) ? saved.theme : 'blush',
        custom: cleanKeys(saved.custom),
        dark: typeof saved.dark === 'boolean' ? saved.dark : null,
        tasks: saved.tasks,
        float: saved.float === true,
        volume: cleanVolume(saved.volume),
      }
    : { ...structuredClone(SAMPLE), custom: null, dark: null, float: false, volume: DEFAULT_VOLUME };
  store.soundVolume(state.volume);
  if (!isValid) persist();
  applyTheme();
  applyFloat();
  render();
})();
