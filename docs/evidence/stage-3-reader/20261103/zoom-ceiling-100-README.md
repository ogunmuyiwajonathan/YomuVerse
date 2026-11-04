# Reader zoom ceiling is 100 % (FR-RDR-04) — 2026-11-03

Built app over CDP, reference laptop 1920x1080 @ 150 %. Route: `#/dev/reader-fixture`
(the real `Reader` over 150 generated pages), `reader.mode = webtoon`, `fit = original`.

## What was checked

- The reader opens at **100 %** and the zoom-in button is **disabled** at the ceiling.
- Pressing + at 100 % (button, `Ctrl+=`, or three `Ctrl+wheel` up events) leaves the
  label and `data-zoom` at **100 % / 1**.
- Zooming out walks the remaining steps — **80 %**, then **67 %** — and zooming back in
  reaches **100 %** again, disabled.
- Clicking the zoom label resets to **100 %**.

`ZOOM_STEPS` is now `0.5, 0.67, 0.8, 1`, `MAX_ZOOM = 1`, and `clampZoom` turns any stale
value above 100 % into 100 %. A page can therefore be made smaller than its fit but never
larger; FR-RDR-44's old fit ↔ 200 % double-click toggle is dropped and the SRS rows were
updated with it.

Files: `zoom-ceiling-100.json`.
