# Title-page cover and the empty local row (2026-11-15)

Two owner asks from the Discover queue, both on the title page.

## 1. The standing cover read as a blank panel

A real AniList title carries `cover: { tone: 'slate', glyph: <first letter> }`
(`src/main/discovery/anilist.ts`), so its generated cover is the subtle `border -> surface-raised
-> bg` gradient with the letter at 25% opacity, bottom-aligned — tuned for a 140 px card and close
to empty at 192 x 288. `GeneratedCover` now takes `emphasis`, and the title page passes
`emphasis="hero"`: the same tone and the same data, with the glyph centred at 60 px and 45%
opacity. Cards keep the old rendering unchanged.

## 2. An empty "Local source" row

The engine always lists its local library as a source (`eu.kanade.tachiyomi.source.local`). Every
catalogue check on it answers "Not in this source", which is true and useless. The panel now
filters that row out **when it has no candidates**: a title the user filed locally still shows its
Read button, and every other source's row is untouched, so "Not in this source" still means
something.

The rule is pure (`isLocalSourcePackage`, `withoutEmptyLocalRows` in `@shared/discover/panel`) so
it is testable without the panel.

## What was measured, and what could not be

The dev build had no catalogue network in this pass: Discover rendered 0 cards and
`#/discover/21` fell back to `#/browse`, so the title page itself could not be captured. What was
measured is the card variant staying put, on `/dev/discover-fixture`:

| Reading | Value |
| --- | --- |
| generated covers on the page | 25 |
| card glyph text | `01` |
| card glyph font-size | `30px` (the old `text-3xl`) |
| card glyph colour | `oklab(0.999994 … / 0.25)` — 25% white, unchanged |
| card glyph position | `absolute`, bottom-anchored |

The row rule is covered by unit tests:

- `recognises the engine local source package`
- `hides an empty local row and keeps every other row` → ids `['s1','s2']`
- `keeps a local row that has a candidate`

## Gates

`npm run typecheck` clean; eslint 0 errors on the four touched files; `npx vitest run` 805 passed
/ 1 skipped (3 new); `npm run build` OK. Change-log row 0.68.
