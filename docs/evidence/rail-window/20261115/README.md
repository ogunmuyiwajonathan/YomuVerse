# Rail: skeleton parity, layout stability and windowing — 2026-11-15

Measurements for the third rail item: the loading skeleton must be the same size as the card it
stands in for, the row below must not move when data arrives, and a strip past 60 cards must mount
only the run near the viewport.

Run on the dev build (`npx electron-vite dev -- --remote-debugging-port=9363`), window 1280 × 720
CSS px at `devicePixelRatio` 1.5, route `#/dev/discover-fixture`. Numbers were read with
`scripts/cdp.mjs eval-file` probes and are repeated verbatim in `measurements.json`.

## Skeleton parity

| | width | height |
| --- | --- | --- |
| Real card (`[data-testid="discover-card"]`) | 140 | 272.5 |
| Skeleton cell (`[data-testid="row-skeleton"] > div`) | 140 | 272.5 |
| Real rail strip (`[role="group"]`) | 958 | 288.5 |
| Skeleton row | — | 288.5 |

Delta: **0 px** on both axes. Two things were needed. The skeleton previously used `132/148` px
cells with a 216 px cover (254 px tall), while the card is 140 px wide with a 210 px cover. And the
card's title block only reserved the lines it used, so a one-word title made a 253 px card and a
two-line title a 272.5 px one — the row height depended on the data. `TitleCard` now reserves two
title lines (`min-h-[38.5px]`), which is also what a row of posters wants visually: one baseline
for titles, one for meta.

The skeleton's numbers come from `TITLE_CARD_WIDTH_PX` / `TITLE_CARD_ART_PX` in `TitleCard.tsx`;
nothing is retyped in `DiscoverScreen.tsx`.

## Layout stability

A `PerformanceObserver({ type: 'layout-shift', buffered: true })` was installed, a mark taken, and
the fixture switched `loading → ready` (skeleton rows replaced by cards). Entries after the mark
with `hadRecentInput`: **0**. CLS **0.000** against the ≤ 0.05 target.

## Windowing past 60 cards

The dev-only fixture rail holds 120 cards (`data-testid="dev-window-fixture"`). No real Discover row
holds more than 40 titles, so this is the only place the windowed path runs today.

| | mounted cards | spacers (px) | scrollLeft | scrollWidth |
| --- | --- | --- | --- | --- |
| At rest | 16 | 15 796 | 0 | 18 228 |
| After a real horizontal wheel | 24 | 1 812 / 12 756 | 3 040 | 18 228 |

`scrollWidth` is `120 × 152 − 12 = 18 228` in both cases — identical to an unwindowed strip, which
is the point of the spacers: the scrollbar, the drag maths and the snap grid all keep working, and
only the mounted children change. The scroll was produced with real input
(`win-input.ps1 -mode hwheel -wheel 900 -steps 6`), not by assigning `scrollLeft`.

## How to repeat

```powershell
npx electron-vite dev -- --remote-debugging-port=9363
# then, with $env:YOMU_CDP_PORT='9363'
node scripts/cdp.mjs eval "location.hash='#/dev/discover-fixture'"
node scripts/cdp.mjs eval-file <probe>.js
```
