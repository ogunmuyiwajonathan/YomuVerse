# Reader brightness (E1) — 2026-11-03

Built app over CDP, reference laptop 1920x1080 @ 150 %. Route: `#/dev/reader-fixture`
(the real `Reader` over 150 generated pages), `reader.mode = webtoon`.

## What was checked

- Brightness lives in the gear panel's **Display** group, 30–100 %, default 100.
- At **50 %** the page layer carries `data-testid="reader-dim"` with `opacity: 0.5`;
  the overlay sits at z-index 5 while the reader bar is z 10 and the scrubber z 20, so
  **the bar, drawer and scrubber do not dim** — only the pages do.
- Leaving the reader (`#/library`) and returning keeps the stored value (`reader.brightness = 50`)
  and the 0.5 dim, so the setting is global and persisted.
- Setting it back to **100** removes the overlay entirely and stores 100.
- Panel UI: **420 px** wide, reader keys are Space bar / ↑ / ↓ / Esc, and the old
  "Mouse wheel" row is gone.

## Note

This evidence covers the brightness half of Stage 3 box **F** only; keep-awake, the preload
stepper and resize anchoring are still open (E2/E3).

Files: `brightness-and-panel.json`.
