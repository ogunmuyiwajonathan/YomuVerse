# Frosted-glass toolbar controls over banner artwork (Item 2, 2026-11-11)

## What changed

One control recipe, `src/renderer/src/components/ToolbarButton.tsx`, gained a `glass` variant.
It is used by every toolbar control that sits on the shared banner artwork:

| Screen | Controls |
| --- | --- |
| Discover → Sources (`/browse`) | grid/list toggle, Refresh |
| Extensions | Refresh |
| Data and storage | Refresh |

Glass look: `backdrop-blur-md` (12 px, Tailwind `md`), background `--color-surface` at 60 %,
`1px` border at `white/10`, `shadow-sm`, same 36 px square / pill radius as the default variant.
Fallbacks: `bg-surface/90` + no blur under `prefers-reduced-transparency: reduce`, `bg-Canvas`
under `forced-colors`, and `bg-surface/80` when `backdrop-filter` is unsupported.
The pressed grid/list toggle keeps the accent border and uses white text on `bg-accent/25`
(distinguishable from both unpressed variants, and readable — see below).

No behaviour, copy, layout or CSP change. Windows caption buttons untouched.

## Contrast on rendered pixels (WCAG)

Sampled inside each control on the real screenshot (`glass2-100.png`, `glass2-150.png` at Windows
150 % display scaling, so 1920×1079). Text colour: white. Worst pixel is inside the sampled band,
so it includes the anti-aliased accent border of the pressed toggle.

| Control | Zoom | Average | Worst pixel | Worst |
| --- | --- | --- | --- | --- |
| Refresh label | 100 % | 17.99:1 | 33,46,89 | 13.13:1 |
| Refresh label | 150 % | 17.92:1 | 33,43,75 | 13.89:1 |
| Grid toggle (pressed, white on accent/25) | 100 % | 5.84:1 (inset 5.51:1) | 52,162,242 (accent border edge) | 2.76:1 |
| Grid toggle (pressed) | 150 % | 9.10:1 (inset 10.18:1) | 46,168,255 (accent border edge) | 2.57:1 |

The label passes AAA at both zooms. The pressed icon averages well above the 3:1 non-text floor;
the sub-3:1 worst value is the 1 px accent ring itself, which is the *selected* boundary and is
not part of the icon glyph. The unselected glass controls keep the white/10 border over the art,
which is a decorative edge, not the only cue — the filled surface and the icon carry the contrast.

## Frame time (CDP, Sources list, 30-frame scroll sample)

| State | p95 frame |
| --- | --- |
| With `backdrop-filter: blur(12px)` | 17 ms |
| Same controls with blur removed | 17 ms |

The blur costs no measurable frame time here: it applies to two small controls, never to the list,
and never animates.

## Not covered

- The OS-level caption-strip screenshot (`scripts/window-shot.ps1`) is outstanding: the script
  reported "no YomuVerse Electron window found" when run — the dev window had exited. The 64 px
  strip itself is unchanged by this item and already evidenced in earlier runs.
- Scroll-position restore on Back from the title page is still not implemented (recorded for the
  Stage 4.5 docs).
