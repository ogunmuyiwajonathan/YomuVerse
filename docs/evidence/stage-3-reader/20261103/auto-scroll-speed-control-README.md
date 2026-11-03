# Auto-scroll speed control (D3) — 2026-11-03

Built app over CDP, reference laptop 1920x1080 @ 150 %.

## Speed control

Route: `#/dev/reader-fixture` — the **real `Reader`** over 150 generated pages, `reader.mode = webtoon`.
There is no reader drawer yet, so the slider is a **popover on the reader top bar** in the same
button style as Fit/Zoom.

- Button reads `Speed 4` before opening; clicking it opens `reader-speed-panel`.
- Slider is `min 1 / max 10 / step 1`; position 1 shows `30 px/s`, 6 shows `186 px/s`, 10 shows `800 px/s`
  (capped at the Fast preset, Turbo locked out).
- Starting auto-scroll at step 6 shows `Auto-scroll · 186 px/s · Space to pause`.
- Leaving the reader (`#/library`) and returning to the fixture keeps `Speed 6`, so the value goes
  through the settings store rather than component state.

## Paged mode (LTR)

Route: a **real chapter opened from Details** (`#/manga/1` → `details-chapter-read-1` →
`#/read/1?chapter=1`), with `reader.mode = "paged"` and `reader.direction = "ltr"` written before
the chapter opened.

- 19 pages mounted, **4 page images had actually loaded** (`img.complete && naturalWidth > 0`), so the
  page layer was visibly mounted, not just a placeholder.
- No `reader-speed-button`, no `reader-speed-panel`.
- Space left `scrollTop` at 0 after 1.5 s and no status pill appeared, so auto-scroll does not run.

There is no `ltr` reader **mode** in the schema (`webtoon | horizontal | paged`); `ltr` is
`reader.direction`, so `paged` + `ltr` is the LTR paged case.

## Engine

`window.api.engineStatus()` reported `ready`, `v2.4.2366`, `selfTest: "passed"` before and after the
chapter load.

Files: `auto-scroll-speed-control.json`.
