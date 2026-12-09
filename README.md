# Slash Todo

A small desktop to-do list for Windows and Mac, built with Electron.

## Run

```
npm install
npm start
```

## Build

| System | Command | Output in `dist/` |
|---|---|---|
| Windows | `npm run dist:win` | `Slash Todo Setup 1.0.0.exe` (installer), `Slash Todo 1.0.0.exe` (portable) |
| Mac (must build on a Mac) | `npm run dist:mac` | `Slash Todo-1.0.0-universal.dmg` |

The app isn't signed:
- Windows: on "Windows protected your PC", click **More info → Run anyway**.
- Mac: right-click the app → **Open**, or **System Settings → Privacy & Security → Open Anyway**.

Rebuild after code changes. Comment-only changes don't need a rebuild.

The app icon is drawn live from the theme colors (`src/icon.js`). The `.exe`/`.dmg` icon is fixed at build time: after changing the drawing, run `npx electron build/make-icon.js`, then rebuild.

## Use

| Action | Result |
|---|---|
| Click a task or its checkbox | Check / uncheck |
| Double-click a task | Edit (Enter saves, Esc cancels, empty deletes) |
| Hover a task, click **×** | Delete |
| Drag a task | Reorder |
| **Add a task** or `Ctrl/Cmd+N` | New task |
| Palette icon | Colors panel (opens beside the app): pick a theme, or edit its five colors (background, card, text, accent, done) |
| In the panel | Click a color to edit it with the wheel and lightness bar (black to white); that also turns on the eyedropper, so a click anywhere on screen picks from there (Esc stops it). Double-click a color to paste a hex code. Esc closes the panel. |
| Moon | Dark mode (follows the system until clicked) |
| Lower-right pin | Keep window on top |
| `Ctrl/Cmd` + `=` / `-` / scroll | Text size |
| `Ctrl/Cmd+0` | Reset text size and fit window to list |
| `Ctrl/Cmd+W` | Close |

Keyboard on a focused task: `Space` check, `F2` edit, `Delete` remove, `Alt+↑/↓` move.

Drag the window by the margin or the title. Resize it to scale everything.

## Data

Saved automatically to `todos.json`:

- Windows: `%APPDATA%\Slash Todo\todos.json`
- Mac: `~/Library/Application Support/Slash Todo/todos.json`

## Customize

- Colors: theme blocks at the top of `src/styles.css`. Dark mode and custom colors are derived from them in `src/themes.js`.
- On Mac, picking colors from outside the app needs Screen Recording permission.
- Text size limits: `TEXT_MIN` / `TEXT_MAX` in `main.js`.
- Jiggle: `JIGGLE_` values in `src/app.js`.
