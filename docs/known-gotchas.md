# Known gotchas — read this before starting any work

Read this before starting any work. If you find a new recurring gotcha, add it here.

## Captions and screenshots

**CDP's `Page.captureScreenshot` cannot render native window caption buttons** (minimise / maximise / close). Any claim that the caption-button zone is clear MUST be verified with `scripts/window-shot.ps1` (OS-level capture), never CDP alone (D-60, D-43). PowerShell starts DPI-unaware, so on the 150 % reference display `GetWindowRect` reports a virtualised 1295x727 for a 1920x1080 window and early screenshots were silently cropped at the right edge — including the native buttons the shot existed to prove. `window-shot.ps1` now opts into per-monitor DPI (`SetProcessDpiAwareness(2)`), raises the window, verifies `GetForegroundWindow`, and refuses to save the wrong frame. Full captures are 1942x1091.

## Zoom

Chromium **persists zoom level per origin across launches**. One Ctrl+- or Ctrl+wheel in an earlier session is restored on every later launch — the built app was measured opening at `devicePixelRatio 1.141` / `innerWidth 1683` instead of `1.5` / `1280`, and Ctrl+0 was the only fix (D-54). Zoom must be actively pinned (`setVisualZoomLevelLimits(1, 1)`, re-pin on load / in-page navigation / `zoom-changed`, no zoom roles in the app menu, renderer Ctrl+wheel guard), not merely reset once.

## Shared files and multi-session edits

Two sessions editing the same shared file at the same time — especially `src/main/index.ts` and `src/shared/config.ts` — have caused real regressions (the app-wide zoomed-out bug). Any session touching a shared file should commit that change **separately** and flag it clearly in the commit message. Do not bundle shared-file changes with unrelated feature work.

## Shared layout primitives

A shared layout fix (like the caption-button reserve) must live in **ONE shared component** that other screens are forced to use — `WindowBar` / `TopBar` — not reimplemented per-screen. That is exactly how the bug reappeared on StorageScreen and SetupWizard after being "fixed" on TopBar. If a screen needs a top bar, it renders `TopBar` (which renders `WindowBar`); the reader uses the same `TOP_BAR_PX` / `pr-40` reserve directly (D-56).

## Engine source IDs

Engine source IDs are deterministic and survive a DB reset, but an id **outlives the extension
that supplied it** — uninstalling Akaza Scans left `browseSource` pointing at it across
relaunches. The engine says so in two shapes, neither typed (D-22): a **bare NPE** from
`getSourceOrNull(id)!!` with no message of its own, and `Missing source <id>` from a resolver that
looks the id up itself. Both arrive as ordinary GraphQL errors, so `isRemovedSourceMessage()` in
`src/shared/discovery.ts` owns both spellings and is the only place they are matched.

What that means in practice:

- **Resolve every stored id against the live list before using it.** Browse re-resolves on every
  render; a dead id falls back to the first source, clears the preference to `''` (which means
  "first installed source") and says once why the screen changed. A dropdown bound to the stored
  id rather than the resolved source will display a source that is not selected.
- **Invalidate every source-keyed query after an extension changes.** `invalidateSourceQueries()`
  (`src/renderer/src/lib/sourceQueries.ts`) marks the `browse` and `details` roots stale from the
  one place installs/updates/uninstalls happen. Without it the screen keeps rendering the removed
  source's cards and never notices.
- **Retry re-resolves first.** `sourceStillInstalled()` answers yes / no / unknown, and a page is
  only re-sent when its source is still there. Retrying a known-dead request just doubles the
  engine's stack trace.
- **The sentence is "This source is no longer installed."** — "Source unavailable — install the
  extension." read as an instruction when the extension was already gone — with the two exits that
  work: another source, or Extensions.

## Component state is not storage

A screen's layout choice (list/grid, sort, tab, selected source) looks like component state and is
not: every screen unmounts on navigation, so `useState` forgets it, and a module-level variable
survives navigation but dies on relaunch. Preferences go in `settings.json` under `ui.viewPrefs`
through `useViewPref()` and the typed registry in `src/shared/uiPrefs.ts` (D-61). Two traps:

- **`settings:set` merges at the top level only.** Send the whole `viewPrefs` map on every write;
  sending one key erases the other screens' choices.
- **Transient input is not a preference.** A typed filter, a page number and the "Show more" count
  stay in component state — restoring a stale filter would hide rows the user did not ask to hide.

`localStorage` and `sessionStorage` remain forbidden (NFR-08).

## An orphan JVM blocks startup

Symptom: the shell opens on "The local engine could not start" while the previous session's engine
is still running. Cause: a `java.exe` from an earlier launch still holds the engine database, so
the new JVM exits with **code 8** ("database is already open"). The app cannot distinguish that
from a broken engine. Before debugging the engine itself:

```powershell
Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Select ProcessId, CommandLine
```

Kill the orphan (and the electron processes) and relaunch. This is also why the single-instance
lock is taken before `whenReady` (D-58): a second window must never start a second JVM.

Related noise, not a bug: `app.log` can show
`NoSuchFileException: …\AppData\Local\Temp\Tachidesk\extensions\<name>.jar` from an old
`updateExtension`. That is the engine's **temp** staging folder for an install/update, not the Data
folder — the installed jars live in `<Data>/engine/extensions`. Deleting the stale temp jar clears
the message.

## More from the decision log (brief)

- Preload must be emitted as CommonJS (`.cjs`); a sandboxed renderer cannot load an ESM preload, so `window.api` is silently absent — no error, just a missing API (D-30).
- Never declare `__dirname` in the main process: electron-vite injects a CommonJS shim that already defines it, and a second declaration is a fatal SyntaxError invisible to build/typecheck/lint (D-31).
- CSP differs between dev and production: `script-src 'self'` blocks Vite's inline Fast Refresh preamble; dev additionally allows `'unsafe-inline'` for scripts plus `http://localhost:*` / `ws://localhost:*` (D-32).
- `@vitejs/plugin-react` is pinned to exactly `5.2.0`; the "6.1.2 Oxc rewrite" hypothesis is refuted (D-33).
- Auto-scroll is on hold by owner decision (D-53); the reader ships manual reading first.
