# Novel reader rebuild, 2026-11-22

The novel reader is now a reading surface rather than a screen inside the Novels shell: it
mounts full-window outside `NovelsLayout` (no sidebar, banner or tab bar), keeps its controls
in two slim bars that hide themselves, sets the text in a bundled Literata at a measured line
length, and remembers where the reader was by scroll ratio plus the first visible paragraph.

Measured on the running app with engine **v2.4.2366**, schema **v4**, window **1280 x 720 CSS**
(`devicePixelRatio` 1.5), read from computed style and layout boxes. The probe novel has no
thumbnail and one paragraph per chapter, so cover and paragraph cases are noted where they
matter. Screenshots would carry a real title's text, so none are committed; this file records
the numbers only.

## Chrome and timing

| Item | Measured |
| --- | --- |
| Top bar | 44 px, `translateY(0px)` visible / `translateY(-100%)` hidden |
| Bottom bar | 36 px, `translateY(0px)` / `translateY(100%)` |
| Auto-hide after a clean reveal | hidden at **2288 ms** (2500 ms timer, sampled every 100 ms) |
| Reveal | centre click toggles, pointer within 72 px of an edge reveals, `F` toggles focus |
| Splash, skip off | open at 103 ms, "leaving" at 1634 ms, gone at 1948 ms with skip on (1500 ms + 300 ms fade) |
| Splash backdrop | `blur(38px) saturate(1.1)` over the generated cover |
| Splash copy | `Chapter 2 of 3 · 50% through this chapter`, Continue and Start from beginning |
| Start from beginning | splash gone, `scrollTop` 0, saved ratio 0 |

In scroll mode the bottom bar reads `Ch 2 of 3 · 40%`; the word "Page" appears only in Pages
mode.

## Typography and themes

Column font **Literata 19 px / 33.25 px line box**, paragraph gap 0.9 em, text width 66 ch =
**726 px** at 1280. Chrome font Inter. Font-size 14..32 px and line-height 1.4..2.2 are live
controls; changing 21 -> 23 px changed the rendered size and repaginated without losing the
place (below).

The selected swatch paints its own "Aa" in the theme's text colour, so a light theme no longer
shows light-on-light text. Contrast of that "Aa" against its swatch:

| Theme | Background | Text | "Aa" contrast |
| --- | --- | --- | --- |
| Warm dark (default) | `rgb(20, 17, 15)` | `rgb(231, 225, 214)` | 14.45 |
| Black | `rgb(0, 0, 0)` | `rgb(216, 210, 196)` | 13.94 |
| Sepia | `rgb(244, 236, 216)` | `rgb(59, 50, 38)` | 10.68 |
| Paper | `rgb(250, 250, 247)` | `rgb(31, 31, 31)` | 15.76 |
| Custom `#102030` / `#F0E0C0` | `rgb(16, 32, 48)` | `rgb(240, 224, 192)` | 12.69 |

Each swatch picks its own colours and the reader surface follows it; Reset returns Warm dark at
19 px.

## Pages mode

At 1280 px: **2 columns**, `column-gap: 80px`, track `scrollWidth` **8280 px**, **7 pages**.
Each turn sets `translateX(-N00%)` on the track (page 2 = -100 %, page 4 = -300 %), so the
visible stride is exactly one surface width.

| Action | Result |
| --- | --- |
| Restore at ratio 0.50 | **Page 4 of 7**, `translateX(-300%)` |
| ArrowRight | Page 5 of 7, ratio 67 %, -400 % |
| Click right zone / left zone | +1 / -1 page, transform follows |
| Font 21 -> 23 px | Page 6 of 8 (71 %), same text at the top, drift under one page |
| Last page | `END OF CHAPTER 2`, Next chapter / Back to novel / Previous; card inside the surface (left 40, right 1240) |
| Final chapter | "You're all caught up", no Next button |

## Covers

A novel with no thumbnail gets a deterministic gradient cover, identical in all three places:
library card 176 x 263, details 160 x 240, splash full-bleed behind the blur. Probe gradient:
`linear-gradient(155deg, rgb(83, 45, 62), rgb(38, 22, 19))`.

## Two defects found by measuring, and fixed

1. **The last page could not be reached.** Page count used `round(scrollWidth / width)`: with
   `scrollWidth` 8280 at 1280 that is 6.47 -> **6**, but the column set needs **7**; the end card
   lived on the page that was never counted. `pageCount()` now rounds up, with a 0.001-page
   tolerance for sub-pixel width, minimum 1.
2. **A one-paragraph chapter restored to page 1.** A paragraph that fragments across pages is
   the first visible paragraph on every page it touches, so "first visible paragraph" cannot
   name the page. `restorePage()` keeps paragraph-first while the paragraph starts inside one
   page and falls back to the saved ratio when its box is wider than a page. The same rule now
   applies to repagination (resize, font change), which previously snapped such chapters to
   page 1.

Tests: `readerProgress.test.ts` 9 passed (page count: 6400/1280 = 5, 8280/1280 = 7, junk -> 1;
restore: paragraph page, ratio fallback, clamps).

## Limits of this run

The probe chapters are single paragraphs, so paragraph anchoring could not be exercised there.
A 24-paragraph synthetic column set with the same geometry reported distinct column offsets
40 / 680 / 1320 / 1960 ... (one column ~560 px + 80 px gap, two columns per 1280 px page), which
is what the paragraph maths assumes; a real multi-paragraph chapter should still be read once
on screen as part of the sighted review.
