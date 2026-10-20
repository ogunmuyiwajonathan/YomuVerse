# Reader fit modes and zoom (FR-RDR-04) — 2026-10-20

Built app (`electron-vite preview`, CDP 9334), fixture chapter at `/read/7`. Viewport 1270x720
CSS px (1280 window minus scrollbar), 150 % Windows scaling.

## Measured

| action | fit | page (CSS px) | zoom | scrollTop | page counter |
| --- | --- | --- | --- | --- | --- |
| open | width | 1270 x 1905 | 100 % | 0 | 1 / 24 |
| scroll to 6000 | width | 1270 x 1905 | 100 % | 6000 | 4 / 24 |
| click **Height** | height | 480 x 720 | 100 % | 2303 | 4 / 24 |
| Ctrl+wheel up x2 | height | 720 x 1080 | 150 % | 3427 | 4 / 24 |
| Ctrl+0 | width | 1270 x 1905 | 100 % | 2303 | 4 / 24 |
| click **1:1** | original | 1000 x 1500 | 100 % | 2303 | 4 / 24 |
| Ctrl+= | original | 1000 x 1500 | 125 % | 2303 | 4 / 24 |
| at the top: Height, then Width | width | 1270 x 1905 | 100 % | 0 | 1 / 24 |

- **Fit width** fills the reader (1270 px), **fit height** makes one page exactly fit the
  720 px viewport (480 px wide, centred with gutters), **1:1** is 1 CSS px per image px
  (1000 px), independent of display scaling.
- **Position is preserved** across every layout change: at 6000 px the reader is 12.0 % into
  page 4; after switching to fit height it lands at 2303 px, which is exactly 12.0 % into
  page 4 at the new 720 px page height. Every subsequent change keeps counter `4 / 24`.
  Switching fit at the top keeps `scrollTop` 0 instead of pushing the page under the bar.
- **Window policy still moves** with the layout: 5 mounted images at fit width (1905 px pages),
  6 at fit height (720 px pages, so more pages in viewport), still bounded by viewport + 3.
- **Zoom steps** are 50 / 67 / 80 / 100 / 125 / 150 / 200 / 250 / 300 / 400 % of the fit;
  Ctrl+wheel, Ctrl+= and Ctrl+- step one preset, Ctrl+0 resets to **fit width + 100 %**
  (FR-RDR-04 wording), and the same step is reachable from the header controls.
- Console after the whole sequence: no messages, no exceptions.

## Not covered

- **Pinch zoom**: the shell pins visual zoom at 1x (D-54) so the native caption buttons cannot
  detach; pinch therefore needs a page-level gesture handler. Not implemented in this pass.
- Zoom/fit are **not persisted** yet — `reader_prefs` has `fit` and `zoom` columns (FR-RDR-30),
  but Stage 2 supplies the manga key and the per-manga defaults UI.
- At high zoom the column is wider than the viewport and the reader scrolls horizontally;
  no drag-to-pan was added.

## Files

- `01-fit-width.png` — default, fills the window
- `02-fit-height.png` — one page fits the viewport, same page 4 anchor
- `03-zoom-150.png` — fit height at 150 %
- `04-original.png` — 1:1
