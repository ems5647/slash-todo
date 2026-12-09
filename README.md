# Slash Todo

A tiny desktop to-do list for Windows and Mac.
It has two themes, **Blush** and **Winter**, and both use the same layout.

Built with [Electron](https://www.electronjs.org/).

## Run it

You need [Node.js](https://nodejs.org/) installed.

```
npm install
npm start
```

## Install it

### Windows

The built files are in `dist/`:

| File | What it is |
|---|---|
| `Slash Todo Setup 1.0.0.exe` | Installer. Double-click it: it installs for you only (no admin needed), adds Start menu and desktop shortcuts, and opens the app. Uninstall from **Settings → Apps** |
| `Slash Todo 1.0.0.exe` | Portable. Runs straight away without installing; good for a USB stick. It starts a little slower because it unpacks itself each time |

Both use the same saved list, so you can switch between them.

The app isn't code-signed, so the first time Windows may show **"Windows protected your PC"**.
Click **More info → Run anyway**.

### Mac

A Mac `.dmg` can only be built **on a Mac** (Apple's packaging tools don't run on Windows).
On a Mac with [Node.js](https://nodejs.org/) installed, copy this folder over (without `node_modules` and `dist`) and run:

```
npm install
npm run dist:mac
```

That makes `dist/Slash Todo-1.0.0-universal.dmg`, which runs on both Apple Silicon and Intel Macs.
Open the `.dmg` and drag **Slash Todo** into **Applications**.

The app isn't signed by Apple, so the first time macOS blocks it. Right-click Slash Todo in Applications → **Open** → **Open**
(on newer macOS: try to open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**).

### Rebuilding after changes

| System | Command |
|---|---|
| Windows | `npm run dist:win` |
| Mac | `npm run dist:mac` |

The built app contains a copy of the code from when it was built, so changes to how the app looks or works
need a rebuild before they show up in the `.exe`/`.dmg`. Changing only comments doesn't: the app works exactly the same.
`npm start` always runs the latest code without building.

The app icons come from `build/icon.html`. After editing it, run `npx electron build/make-icon.js` to update
`build/icon.png` and `assets/icon-blush.png` / `assets/icon-winter.png`, then rebuild.

## How to use it

| Do this | To |
|---|---|
| Click a checkbox or a task's text | Check it off (it moves to the top) / uncheck it (it goes back to the top of the open tasks) |
| Drag a task up or down | Change the order. Near the top or bottom of a long list, it scrolls for you |
| Double-click a task's text | Edit it (Enter saves, Esc cancels, clearing the text deletes it) |
| Hover a task, click **×** | Delete it |
| Click **Add a task** or press `Ctrl+N` (`Cmd+N` on Mac) | Add a task. Enter adds it and opens a new line; Esc stops |
| Click the icon at the lower left | Switch theme (snowflake → Winter, flower → Blush). The app's icon in the taskbar/Dock changes to match |
| Click the pin at the lower right | Float: keep the window on top of all other windows. The pin fills in while it's on; click again to stop |

Keyboard: `Tab` to a checkbox, then `Space` checks it, `F2` edits, `Delete` removes,
and `Alt+↑` / `Alt+↓` moves it up or down.

### Window size

At first, the window grows and shrinks to fit the list. Past the height of your screen, the list scrolls.

There's no system title bar. Minimize, maximize and close are the small icons at the top right of the card,
and you move the window by dragging the margin around the card or the **//TODO:** heading
(double-clicking those maximizes on Windows).
While you drag the window, the card behaves like soft goo: its bottom trails behind (further the faster you drag),
swings across when you drag back and forth, and slowly oozes back into place when you stop. It's turned off if your
system's "reduce motion" setting is on. To tune it, change the `JIGGLE_` values in `src/app.js` (each one is explained there).

### Mac and Windows

The app looks and works the same on both: same card, buttons in the card, jiggle, text sizing, themes, float pin,
and saved list. Closing the window quits the app on both. Shortcuts are the same, with `Cmd` on Mac where Windows uses `Ctrl`:
`Ctrl/Cmd+N` new task, `Ctrl/Cmd+W` close, `Ctrl/Cmd` + `=` / `-` / `0` text size.
The few differences are what each system expects: Mac has a small menu bar (Slash Todo, Edit, Window) and `Cmd+Q` to quit;
on Windows, double-clicking the margin or heading maximizes, and `Alt+F4` closes.

You can also resize it yourself: drag an edge or corner, maximize it, or on Mac go full screen with `Ctrl+Cmd+F`.
Once you do, the card fills the window and everything scales with it: make the window narrower and the
text, checkboxes and spacing shrink; make it bigger and they grow. The app remembers the size and position for next time.

### Text size

| Do this | To |
|---|---|
| `Ctrl+-` / `Ctrl+=` (`Cmd` on Mac) | Make the text smaller / bigger, one step at a time |
| `Ctrl` + scroll wheel (`Cmd` on Mac) | Same, with the mouse or touchpad |
| `Ctrl+0` (`Cmd+0`) | Back to normal text size, with the window fitted to the list |

This changes only the text. The window, cards, checkboxes, icons and spacing stay the same size;
if the list no longer fits, it scrolls. Task text goes from 85% to 160% of normal (about 13–24px).
The title changes much less (at most 120%), so it stays a heading instead of filling the window.
The text size is remembered.

Resizing the window is different: that scales everything together. Make the window narrower and it all shrinks,
except the task cards, the minimize/maximize/close buttons and the footer (theme icon, count, pin), which stop
shrinking at 85% so they stay readable; task text never drops below about 11px. Make the window bigger and it all grows, up to 1.8×.

To change these limits: `TEXT_MIN` / `TEXT_MAX` in `main.js`, `TITLE_SHARE` / `TITLE_MAX` and `LEGIBLE_SCALE` in `src/app.js`.

The `.exe` file and its shortcuts always show the Blush icon. Windows and macOS give a program file a single icon,
so only the open app's icon can follow the theme.

## Where tasks are saved

Every change is saved the moment you make it, so your list is still there after you close or quit the app,
restart your computer, or the app crashes. If you close the window while typing a task, that text is saved too.
Your theme and float setting are remembered as well.

It's all in `todos.json` in the app's data folder:

- Windows: `%APPDATA%\Slash Todo\todos.json`
- Mac: `~/Library/Application Support/Slash Todo/todos.json`

The app was first called "Little List". The first time Slash Todo opens, it copies the list from the old
`Little List` folder, and that old file stays put as a backup.

## Files

| File | What it does |
|---|---|
| `main.js` | Opens the window, saves/loads `todos.json`, fits/resizes/scales the window and remembers its size (`window.json`), runs the minimize/maximize/close buttons, swaps the app icon with the theme |
| `preload.js` | The safe bridge the page uses to talk to `main.js` |
| `src/index.html` | The card's structure |
| `src/styles.css` | All colors (top of the file, one block per theme) and layout |
| `src/app.js` | The to-do logic: add, check, edit, delete, reorder, theme switch, float |
| `build/icon.html`, `build/make-icon.js` | The app icon's design and the script that renders it |
| `assets/icon-blush.png`, `assets/icon-winter.png` | The icon shown while each theme is on |

## Changing the look

- **Colors:** edit the `[data-theme="blush"]` and `[data-theme="winter"]` blocks at the top of `src/styles.css`.
- **Font:** everything uses *Averia Serif Libre* (Bold for the title and "Add a task", Regular for the rest),
  installed from npm (`@fontsource/averia-serif-libre`) so it works offline.
  To swap one, install another `@fontsource` font, change the `<link>` lines in `src/index.html`,
  and change `font-family` in `src/styles.css` (`body` for the tasks, `.title` for the heading).
- **A new theme:** copy one theme block in `styles.css` with a new name, and add it to `THEMES` in `src/app.js` and `main.js`.
  Keep the layout the same as the other themes.
