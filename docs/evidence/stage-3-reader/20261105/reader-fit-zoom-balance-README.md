# Reader fit menu, 200 % zoom, focus mode, fit-driven strip balance — 2026-11-05/06

Built and verified uncommitted against HEAD `d63ef9e`. This note covers the follow-up round; the
earlier demo-button / per-title view work is in `reader-bar-and-view-reset-README.md`.

## What changed

### One fit control instead of three pills

- The bar now has one `reader-fit-button` that shows the active fit (`Width`, `Height`, `1:1`) and
  opens `reader-fit-menu`.
- Menu options are `reader-fit-width`, `reader-fit-height`, `reader-fit-original`
  (`role="menuitemradio"`, each with a one-line hint).
- The same three choices live in the drawer as `reader-settings-fit` with
  `reader-settings-fit-width|height|original`, and in Settings → Reader as
  `settings-reader-fit-width|height|original`. All three surfaces write the same
  `reader.fit` setting, so a change in Settings is visible on the reader bar immediately.

### Zoom 50–200 %

- `ZOOM_STEPS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 1.75, 2]`; `MAX_ZOOM = 2`, `MIN_ZOOM = 0.5`.
- Above 100 % the page really grows instead of being clamped back to the column: the fit is
  computed first and then multiplied by the zoom factor; the strip scroller pans horizontally and
  paged slots grow to the page.
- Controls: bar `−` / `+`, `Ctrl +` / `Ctrl −`, `Ctrl + wheel` / trackpad pinch (throttled), and
  `Ctrl + 0` = Fit width at 100 %.
- A `reader-zoom-badge` appears while zoom ≠ 100 %, shows the percentage, and resets to 100 % on
  click.
- `data-pan="true"` on the reader scroller whenever the drawn page is larger than the area, so the
  scroller really can pan (paged Width / 1:1, or anything zoomed past 100 %).

### Cinema mode: Full screen button + `F`

- `F` and the bar's `reader-fullscreen` button enter real window fullscreen **and** hide the bar
  and scrubber. A refused request still hides the bar, so the key never does nothing.
- `reader-focus-exit` ("Show controls"), `Esc`, and the browser's own fullscreen exit all leave
  fullscreen **and** bring the bar back — the pill must not leave the window stuck in fullscreen
  while the bar's button still says "Exit full screen".
- The button sits in the gap between the title and the centred page group (`mx-auto`), styled as a
  bordered pill with a maximize icon and the label `Full screen` / `Exit full screen`. Measured at
  a 1280 px viewport: x 337–440, y 17–46.
- The pill is horizontally centred at the top (`left-1/2 -translate-x-1/2`). Measured in the
  running app: its centre was 640 px in a 1280 px window.
- The cleanup exits fullscreen when the reader unmounts, so leaving the route cannot strand the
  library in a fullscreen window.

### Fit decides the shared strip column (the 2026-11-06 fix)

The first balance pass forced every page after the title to one column and ignored `fit`, so
Width / Height / 1:1 only changed the title page — on Magic Emperor (all pages 940 px wide) they
looked identical. Fit now chooses the column, and every page after page 1 is drawn at that one
width:

| Fit | Shared column | Page height |
| --- | --- | --- |
| Width | the full column (`maxPageWidth` × window) | from each page's aspect ratio |
| Height | the width at which the reference page's whole height is visible | from each page's aspect ratio |
| 1:1 | the reference page's own pixel width | from each page's aspect ratio |

- The reference is the **first page after the title** (`chapter.pages[1]`), so a cover cannot
  decide how the chapter reads. Page 1 (the title page) keeps its own chosen fit — the only width
  exception, as requested.
- The column never exceeds the cap, so 100 % never forces a horizontal pan; zoom does that.
- New pure helpers in `src/shared/reader/fit.ts`: `stripColumnWidth(request)` and
  `stripPageSize(page, columnWidth, zoom)`.
- Paged mode now honours fit too (`pagedSize`): Width fills the column and pans vertically,
  Height contains the whole page (no pan), 1:1 draws the page in image pixels and pans. Before
  this, paged always contained the page, so the three options were identical there as well.
- `pagedPan` decides the scroller class / `data-pan` from the actual page sizes, not just `zoom`.

## Measurements in the running app

### Cinema mode and keys (final pass)

- Button, 1280 px viewport: `Full screen` at x 337–440, y 17–46 (103 × 29), 0.67 px border,
  `bg-surface-raised/70`; it reads as a button in the idle state.
- Real `F` key (CDP-dispatched clicks do not grant transient activation on this machine, so the
  window transition was driven by a real key press): `document.fullscreenElement` set, bar absent,
  scrubber absent, `reader-focus-exit` present with its centre at 640 px in a 1280 px viewport.
- Clicking `Show controls`: bar back, pill gone, button label back to `Full screen`, and
  `document.fullscreenElement` cleared — the window returns to its normal frame.
- Drawer keys: collapsed = 3 rows (`Space bar`, `F`, `↑ / ↓`) + `View all 9 shortcuts`;
  expanded = 9 rows in the order above + `Show fewer shortcuts`.
- The Full screen button uses the same `toggleFullscreen` as `F`; both hide the bar immediately and
  request window fullscreen. The "Show controls" pill calls `leaveFullscreen`, which exits
  fullscreen and restores the bar.

Magic Emperor `#/read/805?chapter=18055` — 31 pages, viewport 1280 × 720, strip:

| Fit | Page 1 | Page 2 | Page 6 | Page 7 |
| --- | --- | --- | --- | --- |
| Height | 319 × 655 | 319 × 655 | 319 × 654 | 319 × 604 |
| Width | 1280 × 2627 | 1280 × 2627 | 1280 × 2623 | 1280 × 2424 |
| 1:1 | 940 × 1929 | 940 × 1929 | 940 × 1926 | 940 × 1780 |

Same chapter, paged:

| Fit | Page box | `data-pan` |
| --- | --- | --- |
| Height | 319 × 655 | absent |
| Width | 1280 × 2627 | `true` |
| 1:1 | 940 × 1929 | `true` |

150-page fixture (`#/dev/reader-fixture`, alternating 800 × 4000 and 1000 × 1500), strip:

| Fit | Page 1 (title) | Pages 2+ |
| --- | --- | --- |
| Height | 131 × 655 | 437 wide, heights 656 / 2185 by aspect |
| Width | 1270 × 6350 | 1270 wide |
| 1:1 | 800 × 4000 | 1000 wide, heights 1500 / 5000 |

Zoom still works with the new column: strip + Fit Width + four `Ctrl + =` reached `200%`, page 2
drew at 2540 × 5212, and `Ctrl + 0` returned to Width at 100 % with no badge.

### Reader keys list

The drawer's **Reader keys** row opens like "How to start" and starts with three shortcuts:
`Space bar`, `F`, `↑ / ↓`, plus a `View all 9 shortcuts` control. Expanding shows all nine in this
order: Space bar, F (full screen), ↑/↓, ←/→, `[` / `]`, Ctrl +/−, Ctrl+0, Ctrl+wheel, Esc.
`Show fewer shortcuts` collapses it again.

## Gates (after the final edits)

- `npm run typecheck` — clean (node + web).
- `npx vitest run src/shared/reader/fit.test.ts` — 13 passed (strip balance, fit-driven column,
  cap clamp, paged fit, zoom ceiling).
- `npx eslint` on `Reader.tsx`, `fit.ts`, `fit.test.ts` — clean.
- `npm test` — **511 passed, 1 skipped** (57 passed + 1 skipped files).
- `npm run build` — OK, 2494 modules; renderer JS 1,821.87 kB, CSS 72.84 kB.

## Screenshots

- `reader-fullscreen-button.png` — the bordered `Full screen` pill in the bar (drawer open).
- `reader-fullscreen-cinema.png` — cinema mode: bar and scrubber hidden, centred “Show controls”.
- `reader-keys-3-visible.png` — Reader keys collapsed: 3 rows + “View all 9 shortcuts”.
- `reader-keys-expanded.png` — Reader keys expanded: all 9 in the new order.
- `reader-fit-height-strip.png` — Magic Emperor, Fit Height: one narrow centred column.
- `reader-fit-width-strip.png` — Magic Emperor, Fit Width: the same chapter full width.
- `reader-paged-fit-width.png` — paged + Fit Width, page taller than the slot (pan enabled).
- `reader-fixture-fit-height.png` — page 1 ending (131 px) and page 2 (437 px) starting: the
  title-page exception.
- `reader-balanced-strip.png`, `reader-focus-centred.png`, `reader-settings-fit-and-keys.png`,
  `reader-zoom-200.png` — earlier captures from this round.

## Notes for whoever verifies next

- Nothing is committed. Stage selectively; other sessions’ changes are still in the tree.
- `fit` is app-wide, like the view; it is not per-title. Strip balance is automatic (no toggle).
- Height / 1:1 balance using the first content page as the reference; a chapter whose pages have
  very different aspect ratios will still share one width, which is the point of the balance.
- Built-app ops: start Electron with a fresh `--remote-debugging-port` (old ports stay bound by a
  stale socket after a force kill). If the engine fails with exit code 8 /
  `LocalSourceSetupFailure`, an orphaned `java.exe` is still holding
  `…\data\engine\database.mv.db`; stop it, then press Retry on the engine error screen.
