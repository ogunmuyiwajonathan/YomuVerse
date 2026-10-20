# Reader bar alignment + D-54 re-check — 2026-10-20 07:13

Evidence for the reader header fix (the commit before the toolbar states): the bar is now the
shell's `TOP_BAR_PX` (64) tall, reserves the same 160 px caption strip (`pr-40`), and the page
counter is centred on the bar rather than sitting in flex flow.

## What was verified on the built app

- **Bar height** 64 CSS px at both scalings, matching `titleBarOverlay.height` (D-43/D-54).
- **Counter** centre equals the bar centre (delta < 0.001 px) at the top and at the end of the
  chapter, and its text tracks the live scroll position (`1 / 24` -> `24 / 24` -> `13 / 24`).
- **Caption reserve** — `elementFromPoint` over the reserved strip returns our own `HEADER`, never
  one of the reader controls; title, counter, fit group and zoom group all end left of the reserve.
- **Real input** — an OS-level click on the native Minimize button minimized and restored the
  window; an OS-level click on **Fit height** changed the layout (page height = viewport), so the
  bar is not swallowing clicks now that most of it is a drag region.
- **D-54 intact** — clean launch at `dpr 1.5`, `innerWidth 1280`, `visualViewport.scale 1`, root
  font 16 px; unchanged after real Ctrl+wheel x4 and Ctrl+=. `out/main/index.js` still contains the
  pin calls, and `src/main/index.ts` is byte-identical to `74cd93b`.

## Files

- `clean-launch-library.png`, `clean-launch-reader-window.png` — clean launch at 1280x720 logical.
- `native150-*` / `dpr1-*` — geometry matrix at 1366x768 (clamped to 1100x700 at 150 %) and
  1920x1080, both scalings, plus `*-after-minimize-restore.png` and `*-click-controls.png`.
- No transcript was kept for this folder; the measurements above were taken over CDP during the
  run and are repeated with transcripts in `../20261020-080103/`.

These screenshots predate the toolbar restyle (D-56), so they show the bar geometry with the
plain control styling. `../20261020-080103/` is the post-restyle evidence.
