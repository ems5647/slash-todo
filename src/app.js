'use strict';

// ---------- Storage ----------
// In the desktop app, window.todoStore (from preload.js) saves to a JSON file.
// Opened in a plain browser, it falls back to localStorage so the page still works.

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
  setTheme() {},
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
};

const THEMES = {
  blush: { next: 'winter', label: 'Switch to Winter theme' },
  winter: { next: 'blush', label: 'Switch to Blush theme' },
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

let state = { theme: 'blush', tasks: [], float: false };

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
const template = $('task-template');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// ---------- Rendering ----------

function render() {
  const active = document.activeElement?.closest('[data-id]') ? document.activeElement : null;
  const focusId = active?.closest('[data-id]').dataset.id;
  const focusClass = active?.classList[0];

  list.replaceChildren(...state.tasks.map(renderTask));
  renderSummary();

  // Re-rendering replaces the row elements, so put keyboard focus back where it was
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
  progressFill.style.transform = `translateX(${total ? (done / total) * 100 - 100 : -100}%)`;
  progress.setAttribute('aria-valuemax', String(total));
  progress.setAttribute('aria-valuenow', String(done));
}

function applyTheme() {
  const theme = THEMES[state.theme];
  document.documentElement.dataset.theme = state.theme;
  themeSwitch.setAttribute('aria-label', theme.label);
  themeSwitch.title = theme.label;
  store.setTheme(state.theme);
}

// "Float" keeps the window above every other window
function applyFloat() {
  const label = state.float ? 'Stop floating on top' : 'Float on top of other windows';
  floatToggle.setAttribute('aria-pressed', String(state.float));
  floatToggle.setAttribute('aria-label', label);
  floatToggle.title = label;
  store.setFloat(state.float);
}

// Tell the app how tall the content wants to be, so the window hugs the card
function fitWindow() {
  const body = getComputedStyle(document.body);
  const hidden = listScroll.scrollHeight - listScroll.clientHeight;
  const height = parseFloat(body.paddingTop) + card.offsetHeight + hidden + parseFloat(body.paddingBottom);
  store.fitHeight(height);
}

// ---------- Smooth moves ----------
// Note where each row sits on screen, re-render, then slide every row from its old
// spot to its new one, so you can see where a task went instead of it jumping.

function rowPositions() {
  const positions = new Map();
  for (const li of list.children) {
    if (li.dataset.id) positions.set(li.dataset.id, li.getBoundingClientRect().top);
  }
  return positions;
}

function slideFrom(before) {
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
  list.getBoundingClientRect(); // lock in the start positions before animating
  for (const li of moved) {
    li.style.transition = 'transform 0.26s cubic-bezier(0.2, 0.7, 0.3, 1), background-color 0.15s ease';
    li.style.transform = '';
    li.addEventListener('transitionend', () => (li.style.transition = ''), { once: true });
  }
}

// Change the list, save it, and animate rows into their new places
function update(change) {
  const before = rowPositions();
  change();
  persist();
  render();
  slideFrom(before);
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
      state.tasks.unshift(task); // finished tasks move to the top
    } else {
      const firstOpen = state.tasks.findIndex((t) => !t.done);
      state.tasks.splice(firstOpen < 0 ? state.tasks.length : firstOpen, 0, task); // back to the top of the open tasks
    }
  });
}

function move(from, to) {
  if (from === to || from < 0 || to < 0 || to >= state.tasks.length) return;
  update(() => {
    const [task] = state.tasks.splice(from, 1);
    state.tasks.splice(to, 0, task);
  });
}

function remove(id) {
  const index = indexOf(id);
  if (index < 0) return;
  update(() => state.tasks.splice(index, 1));
  // Keep keyboard users in the list: focus the next row, or the add button
  const next = list.children[index] ?? list.children[index - 1];
  (next?.querySelector('.box') ?? addRow).focus();
}

function rename(id, text) {
  const task = findTask(id);
  if (!task) return;
  const clean = text.trim();
  if (!clean) return remove(id);
  task.text = clean;
  persist();
}

// Swap a row's label for a text field. onDone(text | null) runs once: null means cancelled.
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
      if (clean) {
        state.tasks.push({ id: newId(), text: clean, done: false });
        persist();
      }
      addRow.hidden = false;
      render();
      if (keepGoing) openDraft(); // Enter adds the task and opens a fresh line for the next one
      else if (text === null) addRow.focus();
    },
  });
}

// ---------- Drag to reorder ----------
// Press on a task and move at least a few pixels to pick it up. The other rows slide
// aside to show where it will land. Near the top or bottom of a long list, it scrolls.

const DRAG_START_DISTANCE = 5;
const EDGE_SCROLL_ZONE = 36;
let drag = null;
let ignoreClicksUntil = 0;

list.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || drag) return;
  const li = e.target.closest('.task');
  if (!li?.dataset.id || e.target.closest('.delete')) return;
  if (list.querySelector('.editing')) return; // finish the edit first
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
    // Row centers in list coordinates, so scrolling during the drag doesn't skew them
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
  // Keep the lifted row between the first and last slots so the list edge never clips it
  const first = drag.centers[0] - drag.centers[drag.from];
  const last = drag.centers[drag.centers.length - 1] - drag.centers[drag.from];
  const dy = Math.min(last, Math.max(first, raw));
  drag.li.style.transform = `translateY(${unzoom(dy)}px) scale(1.015)`;
  const center = drag.centers[drag.from] + raw; // drop spot follows the pointer, even past the ends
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
  // The click that follows releasing the mouse shouldn't also check the task off
  ignoreClicksUntil = performance.now() + 300;

  const before = rowPositions(); // where rows are drawn right now, mid-drag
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

// Single click on a task's text checks it off; double click edits it.
// The short delay lets a double click cancel the pending toggle.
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

themeSwitch.addEventListener('click', () => {
  state.theme = THEMES[state.theme].next;
  applyTheme();
  persist();
});

floatToggle.addEventListener('click', () => {
  state.float = !state.float;
  applyFloat();
  persist();
});

// Closing the window: finish any edit still being typed, then save before the window goes away.
// (Every other change is already saved the moment it happens.)
window.addEventListener('beforeunload', () => {
  if (document.activeElement?.classList.contains('edit')) document.activeElement.blur();
  store.saveNow(state);
});

// Ctrl/Cmd+N starts a new task from anywhere
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !addRow.hidden) {
    e.preventDefault();
    openDraft();
  }
});

new ResizeObserver(fitWindow).observe(card);

// Once you've resized the window yourself, the card fills it instead of the window hugging the card
store.onSized((sized) => {
  document.documentElement.toggleAttribute('data-sized', sized);
  if (!sized) fitWindow();
});
store.onRefit(fitWindow);

// ---------- Text size ----------
// Ctrl/Cmd + = / - / scroll change only the text (--text), not the window, cards, icons or spacing.
// The title grows and shrinks much less than the rest (TITLE_SHARE of the change, and never past
// TITLE_MAX), so even the biggest text setting leaves it a heading, not the whole window.
const TITLE_SHARE = 0.35;
const TITLE_MAX = 1.2;
store.onTextScale((scale) => {
  const root = document.documentElement.style;
  root.setProperty('--text', String(scale));
  root.setProperty('--title-text', String(Math.min(TITLE_MAX, 1 + (scale - 1) * TITLE_SHARE)));
});

// ---------- Legible at any size ----------
// When the text size or window gets very small, everything shrinks together, except the task cards,
// the window buttons and the footer: those stop at LEGIBLE_SCALE of their normal size so they stay readable.
// They're enlarged back up with CSS zoom (--legible), so pixel moves inside the list are divided by it.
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
});

// ---------- Jiggle ----------
// Dragging the window makes the card behave like soft goo: it's held at the top (where you grab it),
// so the bottom trails behind, leaning and squishing, then slowly oozes back.
// Runs once per screen frame from the window's smoothed speed (move events arrive unevenly).
// The faster you drag, the further it leans. Leaning in is quick, so it reacts right away; dragging back
// and forth makes it swing across, a little past center, like a pendulum of goo; once you stop, it oozes
// back slowly. Swinging and oozing both have speed limits, so it never snaps.
// The window's position comes from the page itself on Windows, and from the app on Mac, where the page
// only learns the new position once the drag ends.
const JIGGLE_MAX = 10; // px the bottom edge can trail, at most (soft limit, never a hard stop)
const JIGGLE_LEAN = 0.012; // px of lean per px/s of drag speed
const JIGGLE_SMOOTHING = 0.3; // 0..1, higher = follows the drag speed more closely, lower = smoother
const JIGGLE_IN = { stiffness: 220, damping: 30 }; // leaning into a drag: quick, no wobble
const JIGGLE_OUT = { stiffness: 30, damping: 7.5 }; // oozing back: slow, one soft sway
const JIGGLE_OUT_SPEED = 45; // px/s, the fastest it may ooze back
const JIGGLE_SWING = { stiffness: 90, damping: 8 }; // changing direction mid-drag: swings across, a bit past
const JIGGLE_SWING_SPEED = 150; // px/s, the fastest it may swing across
const JIGGLE_MOVING = 40; // px/s of drag speed that counts as still dragging (vs. let go)
const reported = { x: 0, y: 0, at: -1 }; // latest window position sent by the app (Mac)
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
  const lean = (Math.atan(x / h) * 180) / Math.PI; // bottom trails sideways
  const stretch = y / h; // bottom trails up (squash) or down (stretch)
  card.style.transform =
    `translateX(${(x * 0.15).toFixed(2)}px) skewX(${lean.toFixed(3)}deg) ` +
    `scale(${(1 - stretch * 0.5).toFixed(4)}, ${(1 + stretch).toFixed(4)})`;
}

function jiggleStep(now) {
  const dt = Math.max(0.004, Math.min(0.05, (now - jiggle.time) / 1000));
  jiggle.time = now;
  // Window speed this frame (screen px/s), smoothed, in page pixels
  const [sx, sy] = windowPosition();
  const rawX = (sx - jiggle.sx) / dt / pageZoom;
  const rawY = (sy - jiggle.sy) / dt / pageZoom;
  jiggle.sx = sx;
  jiggle.sy = sy;
  jiggle.wx += (rawX - jiggle.wx) * JIGGLE_SMOOTHING;
  jiggle.wy += (rawY - jiggle.wy) * JIGGLE_SMOOTHING;

  for (const [p, v, w] of [['x', 'vx', 'wx'], ['y', 'vy', 'wy']]) {
    const target = soft(-jiggle[w] * JIGGLE_LEAN); // trails opposite to the drag
    const dragging = Math.abs(jiggle[w]) > JIGGLE_MOVING;
    const leaningIn = Math.abs(target) > Math.abs(jiggle[p]) && target * jiggle[p] >= 0;
    const swinging = dragging && !leaningIn && target * jiggle[p] < 0; // drag reversed: swing across
    const mode = leaningIn ? JIGGLE_IN : swinging ? JIGGLE_SWING : JIGGLE_OUT;
    const limit = leaningIn ? Infinity : swinging ? JIGGLE_SWING_SPEED : JIGGLE_OUT_SPEED;
    jiggle[v] += (mode.stiffness * (target - jiggle[p]) - mode.damping * jiggle[v]) * dt;
    jiggle[v] = Math.max(-limit, Math.min(limit, jiggle[v]));
    jiggle[p] += jiggle[v] * dt;
  }
  drawJiggle();

  // Stop once the window has been still for a moment and the goo has settled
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

// The app says when the window starts moving; from there the frame loop takes over
store.onMoved(() => {
  if (reduceMotion.matches || drag || jiggle.frame) return;
  // Start measuring from here (the page's idea of the position may lag this message by a frame)
  [jiggle.sx, jiggle.sy] = windowPosition();
  jiggle.time = performance.now() - 16;
  jiggle.still = 0;
  jiggle.frame = requestAnimationFrame(jiggleStep);
});

// Minimize / maximize / close, in the card's top-right corner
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

// Ctrl+scroll (Cmd+scroll on Mac) changes the text size
let wheelAt = 0;
window.addEventListener(
  'wheel',
  (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 60 || e.deltaY === 0) return; // one step per notch, even on touchpads
    wheelAt = now;
    store.textSize(e.deltaY < 0 ? 1 : -1);
  },
  { passive: false },
);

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
    ? { theme: THEMES[saved.theme] ? saved.theme : 'blush', tasks: saved.tasks, float: saved.float === true }
    : { ...structuredClone(SAMPLE), float: false };
  if (!isValid) persist();
  applyTheme();
  applyFloat();
  render();
})();
