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

## Gates

- `npx eslint src/renderer/src/features/local` -> exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` -> 0 errors in this file; the two errors
  present in the worktree are in `features/dev/DevSplash.tsx`, an untracked dev
  scaffold that is imported by nothing and is not part of this commit.
- `npx tsc --noEmit -p tsconfig.node.json` -> 0 errors.
