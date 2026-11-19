# The artwork reads through the reader's chrome (FR-RDR-52), 2026-11-19

Every control the reader floats over its pages — the top bar, the scrubber, the scrubber's bubble,
the page counter and the status pills — was painted at one fixed `bg-surface/90` with a bottom
border. The owner asked (2026-11-17) to let the artwork read through them. This slice adds a
**Display → Controls** slider with four steps and drives every floating surface from that one value;
the drawer, the chapter list, menus and toasts stay opaque on purpose.

Measured on engine **v2.4.2366**, window 1280 × 720 CSS at dpr 1.5. Screenshots carry a real title's
artwork, so the captures stay in the git-ignored
`docs/evidence-private/reader-controls-alpha/20261119/`; this file records the numbers.

## What the reader gets

**Display → Controls** — a range input from 50 to 100 in steps of 5, labelled *Controls*, with the
live value on the right and one line of copy: *"100% is the shipped bar. Below it the page reads
through and the bar blurs more, so it stays legible. This panel never fades."* A stored value that is
not on the ladder snaps to the nearest step, and a tie goes to the more solid one.

| Step | Fill alpha | Border alpha | Backdrop blur | `color-mix` fill % |
| --- | --- | --- | --- | --- |
| 100 % | 0.90 | 1 | 8 px | 90 |
| 85 % | 0.765 | 0.85 | 10 px | 77 |
| 70 % | 0.63 | 0.70 | 13 px | 63 |
| 50 % | 0.45 | 0.50 | 16 px | 45 |

Blur rises exactly as the fill falls: at 50 % a white page washes white text out, and blur is what
keeps the bar legible — more transparency alone would not. The scrubber bubble takes fill and blur
but **no** inline border, so its `hover:border-accent` still shows.

## The four steps, measured on the running reader

Read from computed style on the real bar at `#/read/:id`, not from the source:

| Step read on the slider | Bar fill | Border | Blur | Bar box | Drawer |
| --- | --- | --- | --- | --- | --- |
| 100 % | `oklab(… / 0.9)` | 1 | 8 px | 1280 × 64 at top 0 | `rgb(17,29,66)`, opacity 1, no backdrop |
| 85 % | `/ 0.765` | 0.85 | 10 px | 1280 × 64 at top 0 | same |
| 70 % | `/ 0.63` | 0.7 | 13 px | 1280 × 64 at top 0 | same |
| 50 % | `/ 0.45` | 0.5 | 16 px | 1280 × 64 at top 0 | same |

The bar's `data-chrome-alpha` agrees with the slider and with the value in `settings.json` at every
step, and the Display row's number tracks the input (`50%`). The bar's box never changes, so no page
content moves as the ladder moves.

The comparison shots: at 50 % the page's art is visible through the bar and the bar's own labels stay
readable (`alpha-50-over-page.png`), while the drawer beside it is still fully opaque
(`alpha-100-over-page-panel.png` shows the shipped 100 % look with the panel open).

## Persistence, through the real control

Set **70** with the slider → `C:\Users\User\Documents\yomuverse\settings.json` contains
`"reader.controlsAlpha": 70` → a freshly opened reader draws at 70 and the Display row reads `70%`.
Set back to **100** the same way → disk and bar both back at 100.

## The standing top-bar check

FR-RDR-52 changes a screen's top bar, so the checklist applies. OS-level captures via
`scripts/window-shot.ps1` at **100 %** and **50 %** show the native caption strip (minimise,
maximise, close) painted over the bar's 160 px reserve and clear of its right end at both alphas —
the translucent bar does not compromise the window controls (D-56 / D-60).

## One false alarm, recorded because it looked like a broken feature

The first persistence pass showed the slider back at 100 % after an app restart, every time. The
`settings.json` write was correct; the running **main process** was still the one started before
`controlsAlpha` existed, and its `validateReader` stripped the unknown key on read. A full app
restart — the renderer alone hot-reloads, the main process does not — fixed it, and the write then
survived. Nothing in the feature changed, but the lesson is recorded: a new setting field is a
main-process change.

## Not measured

- **85 % and 70 % on a white page.** The art-heavy pages used here show the effect best at 50 %; the
  middle steps were measured for their computed values, not photographed over white.
- **Auto-hide plus transparency.** FR-RDR-37 is not built; when it lands, a hidden bar is gone rather
  than faded to zero (the decision says so).
- **The dev fixture route.** `#/dev/reader-fixture` renders outside `AppLayout`, and `useSettings.load()`
  is called there, so the fixture always shows the default 100 % regardless of the file. That is a
  harness property, not a reader bug; all numbers above come from the real reader.

## Gates

Typecheck clean; eslint 0 errors on the eight touched files; tests **1032 passed / 1 skipped**
(18 new: 12 for `@shared/reader/controlsAlpha`, 5 for `lib/readerChrome`, 1 settings pin that the
default is 100 and a stored 91 lands on 85). Decision D-93, change-log row 0.84.
