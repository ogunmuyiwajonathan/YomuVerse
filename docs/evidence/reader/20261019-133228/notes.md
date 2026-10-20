# Reader screen — first working pass (2026-10-19)

Built app (`electron-vite preview`, CDP 9334), fixture chapter at `/read/7`. Display 1920x1080
@ 60 Hz, 150 % scaling, viewport 1280x720 (logical).

## What was measured

| state | scrollTop | mounted `<img>` | page counter |
| --- | --- | --- | --- |
| open (fresh launch) | 0 | 1,2,3,4 | 1 / 24 |
| after reload of `#/read/7` | 0 | 1,2,3,4 | 1 / 24 |
| away to `/library`, back to `/read/7` | 0 | — | 1 / 24 |
| scrolled to 6000 px | 6000 | 4,5,6,7,8,9 | 5 / 24 |
| end of chapter | 31401 of 31401 max | 23,24 | 24 / 24 |

- Column 880 px wide, page 1320 px tall, total scroll height 32121 px for 24 pages.
- The mounted set follows the viewport: 1 visible page → 1 + 3 preload; 2 visible pages →
  those + 1 behind + 3 ahead. Pages outside the window are unmounted, so their decoded
  bitmaps are released (FR-RDR-23, D-49).
- "End of chapter" footer is reached at the bottom; Esc navigated back to `#/library`.
- Console: **no messages or exceptions** on a full reload-mount (`console.md`).
- CSP header unchanged, engine origin only in `img-src` / `connect-src`.

## Bug found and fixed in this pass

Before the fix, a fresh mount could open already scrolled (~1002 px; ~1200 px on a reload) —
Chrome restoring a stale offset into the scroll container. `Reader.tsx` now resets `scrollTop`
to 0 once, when the chapter becomes ready. Re-tested here: fresh launch, reload, and
navigate-away-and-back all open at 0.

## Not covered by this pass (on purpose)

- **Auto-scroll is on hold (D-53).** No Space play/pause, no speed control, no Turbo preset.
  The engine modules (`speed.ts`, `autoScroll.ts`, `autoScrollState.ts`) stay committed and
  unwired.
- **No frame-rate measurement.** This is a functional pass; the frame budget was established
  by the scroll spike (`../spike/20261019-110827/`), which is what D-49 rests on.
- **Fixture pages only.** Real chapter pages arrive with the engine sidecar and the Stage 2
  page schema; progress/resume (FR-RDR-25) needs that schema too.
- Desktop only at 1280x720; window resize behaviour was not exercised beyond the
  `ResizeObserver` width clamp.

## Files

- `01-top.png` — open state
- `02-top-again.png` — after reload, still at the top
- `03-mid.png` — 6000 px, window shifted to pages 4–9
- `04-end.png` — end of chapter, pages 23–24 mounted
