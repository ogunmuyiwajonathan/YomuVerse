# Local reader: fit the page to the stage

Slice: FR-DL-05 (UI half follow-up). Date: 2026-11-26. Build: dev, CDP 9408,
engine v2.4.2366, viewport overridden per size with `Emulation.setDeviceMetricsOverride`.

## What was wrong

The stage was a `grid` row and the page was an `<img>` with `max-h-full` / later
`h-full w-full`. Both are percentages, and a percentage height inside a grid row
whose height is content-based resolves to `auto`, so the image kept its
aspect-ratio height:

| viewport | stage h | image box | overflow below stage |
| --- | --- | --- | --- |
| 1280x719 | 605 | 1232x1780 | 1175 px |

`overflow-hidden` clipped it, so a tall page lost its bottom third and could not
be scrolled to. The page was measured, not eyeballed: natural 900x1300.

## Fix

`main` is `relative min-h-0 flex-1 overflow-hidden` and holds one
`absolute inset-0 flex items-center justify-center p-4 sm:p-6` box; the image is
`max-h-full max-w-full object-contain`. The percentage now resolves against a
definite box, so the art letterboxes and centres, and the chrome around it never
changes height.

The position readout moved out of the header into the footer centre (it was
printed twice), leaving the header as: Back, title, nothing else.

## Measured after the fix (fresh navigation, 2-page archive)

| viewport | header | footer | stage | art | art centre vs stage centre | overflow | page scroll |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1280x719 | 56 | 59 | 1280x605 | 385x557 | 639.5 vs 640 (rounding) | 0 px | none |
| 900x600 | 56 | 59 | 900x485 | 303x437 | 450.5 vs 450 (rounding) | 0 px | none |
| 1440x900 | 56 | 59 | 1440x785 | 510x737 | exact | 0 px | none |

Timings on the same run: archive open (route -> first page painted) 253 ms,
Next 245 ms, Escape back to `#/library` 274 ms.

Progress bar: inline width goes 50 % -> 100 % at 2/2; the painted width is still
50 % at +80 ms and 100 % at +780 ms, i.e. the 150 ms transition is the only
latency (the first run measured 50 % at 2/2 because it sampled mid-transition).

## Panel elevation

The page sat on the stage with no edge of its own: a dark page on the dark
surface read as a hole rather than a sheet. The panel now carries
`shadow-[0_12px_36px_-10px_rgba(0,0,0,0.6)] ring-1 ring-white/10`. Neither is
layout-affecting, and the art box is unchanged at every size measured above
(`330x477` for the 900x1300 page at 1024x640, `510x737` at 1440x900). Verified
live after a restart: the class list is on the img and computed style reports
`0 0 0 1px #fff/10` plus the `0 12px 36px -10px rgba(0,0,0,0.6)` shadow. On this
dark test page the shadow is barely visible by design; it reads on white manga
pages.

Nothing was added per-button for keyboard focus: `src/renderer/src/index.css`
already paints `:focus-visible` as a 2 px accent outline with a 2 px offset, so
a second per-button ring would double the indicator. (A readback of
`outlineColor` on a focused footer button returned the muted text colour even
though the rule declares `var(--color-accent)`; a clean div with the same
shorthand resolves to `rgb(46,168,255)`, so the rule is sound and the readback
is the thing that is unexplained. Not claimed either way.)

## Gates

- `npx eslint src/renderer/src/features/local` -> exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` -> 0 errors in this file; the two errors
  present in the worktree are in `features/dev/DevSplash.tsx`, an untracked dev
  scaffold that is imported by nothing and is not part of this commit.
- `npx tsc --noEmit -p tsconfig.node.json` -> 0 errors.
