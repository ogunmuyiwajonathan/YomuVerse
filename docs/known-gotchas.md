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

Engine source IDs are deterministic and survive a DB reset, but a stale id throws a **bare NPE** from the engine (`getSourceOrNull(id)!!`, no message) — it looks valid but is rejected (D-22). Always check against the live loaded-sources list before using a stored ID; map a missing source or the NPE to "Source unavailable — install the extension".

## More from the decision log (brief)

- Preload must be emitted as CommonJS (`.cjs`); a sandboxed renderer cannot load an ESM preload, so `window.api` is silently absent — no error, just a missing API (D-30).
- Never declare `__dirname` in the main process: electron-vite injects a CommonJS shim that already defines it, and a second declaration is a fatal SyntaxError invisible to build/typecheck/lint (D-31).
- CSP differs between dev and production: `script-src 'self'` blocks Vite's inline Fast Refresh preamble; dev additionally allows `'unsafe-inline'` for scripts plus `http://localhost:*` / `ws://localhost:*` (D-32).
- `@vitejs/plugin-react` is pinned to exactly `5.2.0`; the "6.1.2 Oxc rewrite" hypothesis is refuted (D-33).
- Auto-scroll is on hold by owner decision (D-53); the reader ships manual reading first.
