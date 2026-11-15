# The “See all” tint sits on the word — 2026-11-15

No covers, titles or screenshots here. Frames of the running app stay in the git-ignored
`docs/evidence-private/` folder.

## What the owner saw

On a Discover row heading the word **See all** grew a rounded tint that hung *below* the word and
looked like a second line of blank text, while the word itself stayed pinned to the top of the
pill.

## Cause, measured

A CDP probe (`scripts/see-all-hover-probe.mjs`) forced `:hover` on the exact link node with
`CSS.forcePseudoState` and measured the box, the text and the row in three states.

| Measure | Rest | Hover | Focus |
| --- | --- | --- | --- |
| Link box | 51.13 × **32** px | same | same |
| Text box | 35.13 × **16** px | same | same |
| Padding above the text | **0 px** | 0 px | 0 px |
| Padding below the text | **16 px** | 16 px | 16 px |
| Centre offset (top vs bottom padding) | **16 px** | 16 px | 16 px |
| Link `display` / `height` | `block` / `32px` | same | same |
| Heading row `align-items` | `baseline` | same | same |
| Heading row height | 35.33 px | 35.33 px | 35.33 px |

`min-height: 32px` came from the global `.hit-target` rule, and the link is a *flex item*, so it is
blockified: `display: block` with `padding: 0 8px` and a 16 px line — the text stays at the top of
a 32 px box, and the hover background painted the whole 32 px box. The `items-baseline` row then
placed that tall box by its text baseline, which is why nothing else moved but the tint did not
wrap the word.

## The fix

`features/discover/rowHeading.ts` (new) holds the recipe so the row and any future caller cannot
drift apart:

- `SEE_ALL_LINK_CLASS` — `hit-target inline-flex shrink-0 items-center rounded-md px-2.5 py-1.5
  text-xs font-medium text-accent transition-colors duration-[120ms] hover:bg-hover-tint
  focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent
  motion-reduce:transition-none` — `inline-flex` + `items-center` centres the text inside the same
  32 px hit target (equal 8 px above and below, 10 px either side), `bg-hover-tint` is the app’s
  existing tint token, 120 ms on colour only.
- `ROW_HEADING_CLASS` — the same flex row with `min-h-8 items-center`, so the heading and the link
  share one axis and the row is a constant 32 px tall in every state.
- `seeAllAriaLabel(heading)` — `See all <row> titles`; the visible word stays “See all”.

Structural change recorded: none. Only the link’s own box and the row’s alignment changed.

## After the fix, measured again

`scripts/see-all-hover-probe.mjs`, 1280 CSS px, rest → hover → focus:

| Measure | dpr 1.5 | dpr 1 |
| --- | --- | --- |
| Link box | 55.13 × 32 | 55.13 × 32 |
| Text box | 35.13 × 16 | 35.13 × 16 |
| Padding above / below | **8 / 8** | **8 / 8** |
| Centre offset | **0** | **0** |
| Heading row height, all three states | **32** | **32** |
| First card top, rest → hover | 245.67 → 245.67 | 280.17 → 280.17 |
| Row height, rest → hover | unchanged | unchanged (332.5) |

Computed-style diff, rest → hover: **background only** (`rgba(0,0,0,0)` → `rgb(15, 36, 71)`, the
`--color-hover-tint` value). No `height`, `padding`, `margin`, `transform`, `scale` or `translate`
changes. Focus draws `outline: rgb(46, 168, 255) solid 2px` (accent) and leaves the background
transparent, so hover and keyboard focus stay distinguishable.

Touch: Tailwind 4 wraps `hover:` in `@media (hover: hover)`, and the built stylesheet
(`out/renderer/assets/index-BqkRzuce.css`) contains `.hover\:bg-hover-tint:hover` at brace depth 1
inside such a block — a tap cannot leave the tint stuck on. `duration-[120ms]` is present too.

## The same flaw elsewhere

Audited every hover affordance that could paint a box: rail arrows (`grid size-8 place-items-center`,
hover changes `border-accent` only), genre and origin chips, Clear search, Try again, the hero
arrows (`grid size-9 place-items-center`), BrowseTabs (button, transparent border at rest), BackToTop
(40 × 40 grid), `TitleCard` and the `ErrorState` links (already `inline-flex items-center`). **The
See all link was the only instance** of the empty-pill shape. One nit left for its own pending
commit: `BackToTop` uses `transition-all` although only border and text colour change.

## Caption strip

An OS-level window shot (`scripts/window-shot.ps1 -ForceForeground`, 1942 × 1091 device px at
dpr 1.5) shows all three native buttons — minimise, maximise, close — drawn in white inside the
reserved 138 px zone: nothing is covering them and nothing is missing. What the shot also shows is
that the strip behind them is **page banner art**, not the header fill: sampled caption pixel
`#1D2B57` against the header’s `#030C37`. The buttons are legible on this screen because the art
there is dark; a light cover would put white glyphs on a light strip.

That is a `WindowBar`/`PageBanner` layering question, and `components/WindowBar.tsx` is an owner
file this work must not edit, so it is recorded for the owner’s backlog rather than patched here.
The Browse row of the Screen inventory now carries this shot’s date.

## Gates

`npm run typecheck` (web) clean, `npx vitest run` **85 files passed / 1 skipped (86), 791 tests
passed / 1 skipped (792)**, `npx eslint` on the touched files 0 errors, `npm run build` OK.
