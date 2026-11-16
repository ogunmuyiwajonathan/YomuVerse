# Back to top, measured on the running app (2026-11-15)

One shared control (`src/renderer/src/components/BackToTop.tsx`) for every pane that scrolls
itself, with its maths in `src/renderer/src/lib/backToTop.ts`: a 400 px threshold, a
`scrollToTop()` that is smooth unless the system asks for less motion, and a `useBackToTop()`
that only re-renders when the threshold is crossed.

Reads came from CDP (read-only). Every gesture came from the OS through `win-input.ps1`.

## Hardware

- Electron dev build, content 1280 x 720 CSS px, dpr 1.5, window `screenX = -7`.
- Button box 40 x 40 at bottom-right; resting centre (1236, 676), hidden centre (1236, 684)
  because the hidden state adds `translate-y-2` (8 px).

## What was measured

| Screen | Route | Pane height | At scrollTop 0 | After real wheel down |
| --- | --- | --- | --- | --- |
| Details | `#/manga/1339` | 14,890 px | hidden: opacity 0, `pointer-events: none`, `aria-hidden="true"`, `tabIndex -1` | **500 px**: opacity 1, `pointer-events: auto`, `aria-hidden="false"`, `tabIndex 0` |
| Browse See-all | `#/browse?view=all&list=trending` | 1,606 px | hidden, same four readings | **800 px**: `aria-hidden="false"`, `tabIndex 0` (opacity 0.464, sampled mid-fade) |
| Browse Discover | `#/browse?tab=discover` | 7,988 px | hidden | not driven |
| Extensions | `#/extensions` | 4,799 px | hidden | not driven |

The wheel was six OS notches (`win-input.ps1 -mode wheel -wheel -120 -steps 6`) over the pane.

A scripted `scrollTop = 800` moves the pane but does **not** drive the state in this Electron
build: the sampler recorded 800 px while the button stayed at opacity 0 / `aria-hidden="true"`.
The visible state therefore follows real scrolling, not layout changes.

## What was not captured

The click-to-top step. It was confirmed by the owner in the running app, but not by the probe:
later OS wheel runs delivered no wheel events at all (`wheels` empty) because the agent window
holds the Windows foreground lock and refused `SetForegroundWindow`, and an earlier click run
was polluted by concurrent owner input. The handler is `scrollToTop(pane)` — the same call the
unit tests cover for the threshold and reduced-motion branch.

## Gate results at commit

`npm run typecheck` clean; `npx vitest run` green; eslint 0 errors on the five touched files
(2 pre-existing BrowseScreen warnings); `npm run build` OK. Final counts are in the change-log
row 0.66 of `info/STAGES.md`.
