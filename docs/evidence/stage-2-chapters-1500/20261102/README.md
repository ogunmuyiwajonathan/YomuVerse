# 1,500 chapter rows in the built app (2026-11-02)

The Stage 2 exit criterion asks for a chapter list that scrolls smoothly with 1,500 rows. The
fixture cannot supply 1,500 *real* chapters — 95 Asura titles were sampled and the longest is
**I Am the Fated Villain at 367** (Overgeared, the screenshot's title, has 347) — so this run
measures the **rendering mechanism** at that size instead, and says exactly what was and was not
measured.

## What was measured

Built app, Overgeared, engine v2.4.2366, window raised with
`scripts/window-shot.ps1 -ForceForeground`. The real `<li>` rows (`content-visibility: auto`,
`contain-intrinsic-size: auto 68px`) were cloned into the real chapter `<ul>` until it held 1,500,
then the scroll container was driven through 20 jumps across its full height, one `requestAnimationFrame`
per jump.

| | 347 real chapters | 1,500 rows |
| --- | --- | --- |
| Scroll height | 23,480 px | 120,848 px |
| Rows in the DOM | 347 | 1,500 |
| Rows visible at mid-list | 11 | 8 |
| Median frame across 20 jumps | 16.5 ms (~60.6 fps) | 16.5 ms (~60.6 fps) |
| Worst frame | 18.3 ms | 59.3 ms (one outlier among 20) |
| Forced layout of every row | 2.6 ms | 3.2 ms |
| `content-visibility` | `auto` | `auto` |

The 1,500-row list scrolls at the same 16.5 ms median as the 347-row list, and laying out every
row still costs 3.2 ms because offscreen rows are sized from `contain-intrinsic-size` instead of
being laid out. That is the property the criterion is about.

**Not measured:** React reconciliation of 1,500 chapter *objects*. The clones share the row markup
and CSS but skip the render pass, so this proves layout and paint, not the cost of building 1,500
React elements. A real 1,500-chapter title would close that gap; none is installed in the fixture.
Worth re-running on the first source that has one.

## Capture

`01-1500-rows-mid-scroll.png` — the list at ~72% of its scroll height, showing continuous rows and
the window's scrollbar at that depth. The clone run is not committed anywhere in the app; it was a
one-off DOM measurement in a running build.
