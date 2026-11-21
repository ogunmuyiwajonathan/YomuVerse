# Colour filters on the pages (FR-RDR-46), 2026-11-19

The reader can now show its artwork in **black and white**, **inverted** (white pages go black with
the hues kept) or **warm for night**, next to brightness in **Display**. The treatment is a CSS
`filter` on the page image and on nothing else: the bar, the scrubber, the drawer, the page-number
chips, the loading ring and the broken-page tile keep their colours. Four exclusive treatments
(`None` / `Gray` / `Invert` / `Night`), persisted globally as `reader.colourFilter`, default `None`.

Measured on engine **v2.4.2366**, window 1280 × 720 CSS. Screenshots carry a real title's artwork,
so the captures stay in the git-ignored
`docs/evidence-private/reader-colour-filters/20261119/`; this file records the numbers.

## What each treatment is

| Treatment | CSS | Why this CSS |
| --- | --- | --- |
| None | *(no `filter` property at all)* | The shipped look; the page keeps the colours the site sent. |
| Gray | `grayscale(1)` | Ink and paper only; contrast is untouched. |
| Invert | `invert(1) hue-rotate(180deg)` | `invert` alone makes a photo negative; the hue rotation brings the colours back. |
| Night | `sepia(0.35) saturate(1.2) brightness(0.9)` | Warm, and slightly dimmed — never brighter than the original. |

The four are exclusive rather than stacked: `invert` already rotates the hue back, so grayscale
under it would only wash the result out (D-94).

## The four treatments, measured on the running reader

Read from computed style on the real reader at `#/read/236?chapter=12773`, not from the source:

| Pressed in Display → Colour | Page `<img>` inline `filter` | Page `<img>` computed | Top bar computed | Page-number chip | Settings drawer |
| --- | --- | --- | --- | --- | --- |
| None | `""` (unset) | `none` | `none` | `none` | `none` |
| Gray | `grayscale(1)` | `grayscale(1)` | `none` | `none` | `none` |
| Invert | `invert(1) hue-rotate(180deg)` | `invert(1) hue-rotate(180deg)` | `none` | `none` | `none` |
| Night | `sepia(0.35) saturate(1.2) brightness(0.9)` | same | `none` | `none` | `none` |

The pressed button tracks the chosen value, and the hint line under the row reads
*"The colours the site sent. The pages only — this panel and the bar keep their colours."* at `None`.
`None` leaves the `filter` property off the element entirely rather than writing `filter: none`.

A `filter` is paint, not layout: no page box changes size when the treatment changes, so the reader
does not jump and the scroll anchor is unaffected.

## Persistence, through the real control

Set **Invert** with the row's buttons → `C:\Users\User\Documents\yomuverse\settings.json` contains
`"colourFilter": "invert"` → the renderer was reloaded straight into the same reader URL and came
back with the image inline-filtered, the display row showing **Invert** pressed and all five mounted
page images filtered. Set back to **None** the same way → `"colourFilter": "none"` on disk and the
inline `filter` property gone.

## Not measured

- **Print/export paths.** None exist in the reader yet; if page export lands (FR-RDR-47), it will have
  to decide whether the filter is baked in or bypassed. Not a claim either way.
- **Filter cost at 4K.** Measured at 1280 × 720; a CSS filter on a very large image is a GPU cost
  that was not profiled here.
- **Colour-blindness variants.** The three treatments are the SRS list; no custom matrix input.

## Gates

Typecheck clean; eslint 0 errors on the six touched files; tests **1041 passed / 1 skipped**
(9 new: 8 for `@shared/reader/colourFilters`, 1 settings pin that the default is `none` and that a
typo or a number falls back to `none`). Decision D-94, change-log row 0.85.
