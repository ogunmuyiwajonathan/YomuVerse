# Shell zoom lock (D-54) — before and after

Built app (`electron-vite preview`, CDP 9334), reference laptop 1920x1080 @ 60 Hz, 150 % scaling,
logical viewport 1280x720, `devicePixelRatio` 1.5 at 1x.

## The defect the owner reported

Minimise / maximise / close drift off the header with black bands when the UI is zoomed, and
`Ctrl+=` does nothing until `Ctrl+0` is pressed.

## Before (built app at commit `29a2ee0`, no fix)

| probe | dpr | innerWidth | innerHeight |
| --- | --- | --- | --- |
| launch | **1.1410887** | **1683** | 946 |
| `Ctrl+Shift+=` x2 | 1.1410887 | 1683 | 946 |
| `Ctrl+=` x2 | 1.1410887 | 1683 | 946 |
| `Ctrl+0` | **1.5** | **1280** | 720 |

So the app did not launch at 1x: Chromium **persists page zoom per origin**, and an earlier zoom
was restored on every later launch. `Ctrl+0` (Reset Zoom) was the only thing that returned it to
1.5 / 1280. `Ctrl+=` did nothing because Electron's default menu binds Zoom In to
`CommandOrControl+Plus`, not `Ctrl+=`.

Why that breaks the title bar: the window is frameless (`titleBarStyle: 'hidden'`) with a native
`titleBarOverlay` of height `TOP_BAR_PX` (64 DIP). Those buttons are painted by Windows in device
pixels and do not scale with the page, while our header is 64 CSS px — at 0.76x the two disagree
by ~18 px, so the buttons sit off the bar and the gap reads as an unpainted band.

## After (fix in `src/main/index.ts` + `src/renderer/src/main.tsx`)

| probe | dpr | innerWidth | innerHeight | header |
| --- | --- | --- | --- | --- |
| launch (persisted 0.76 must be overridden) | **1.5** | **1280** | 720 | 64 |
| `Ctrl+Shift+=` x2, `Ctrl+=` x2, `Ctrl+-` x2 | 1.5 | 1280 | 720 | 64 |
| `Ctrl+0` | 1.5 | 1280 | 720 | 64 |
| full reload | 1.5 | 1280 | 720 | 64 |
| reader at `#/read/7` | 1.5 | 1280 | 720 | 64 |

The reader still behaves after the change: opens at `scrollTop` 0, 24 pages, window 1 page
visible + 3 preload mounted, counter `1 / 24`, zero console messages/exceptions, CSP header
unchanged.

## What cannot be captured here

CDP screenshots capture the **page** only — the native caption buttons are drawn outside it, so
no automated capture can show them aligned. The guarantee is structural instead: the overlay is
64 DIP and the header is 64 CSS px, and nothing can change the page scale any more. The owner's
eyes on the real window are the confirmation (as in D-48 gate 2).

## Files

- `shell-1x.png` — shell at 1x after the fix
- `reader-1x.png` — reader at `#/read/7` at 1x after the fix
