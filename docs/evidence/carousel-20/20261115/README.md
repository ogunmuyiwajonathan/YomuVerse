# Twenty titles, seven visible, one windowed loop — 2026-11-15

No covers and no artist titles are recorded here. Frames of the running app stay in the git-ignored
`docs/evidence-private/` folder.

## What changed

| Piece | Change |
| --- | --- |
| `@shared/discover/catalogue` | `HERO_SIZE = 20`, `FEATURED_FETCH_SIZE = 40`, and `splitFeatured()` — de-duplicates by id, first twenty are the carousel, the next twenty the "Trending now" row. |
| `@main/discovery/anilist` | The `featured` op asks for 40 in **one** AniList call (`perPage` 40, the documented ceiling is 50). Novels are removed at the query (`format_in: [MANGA, ONE_SHOT]`) and Ecchi/Hentai titles are dropped when 18+ is off, before the split. |
| `@shared/discover/filters` | `ADULT_GENRES` (`hentai`, `ecchi`) and `isAdultGenre()` live here now; `isVisible()` and the genre chips both use them. |
| `features/discover/carousel.ts` | Scale ladder `1.15 / 1 / 0.9 / 0.8 / 0.7`, visible radius 3, mount radius 4, `visibleRadius(width)`, `heroWindow()` — nine positions, wrapped, never duplicated. |
| `DiscoverScreen` hero | No timer, no dots, no auto-advance. Only the window is mounted; the active card carries the full title as `title` and `aria-label`, two clamped lines, and `x.y` out of ten. |
| `lib/score.ts` | `scoreOutOfTen(79) === '7.9'`; a missing score is `null`, never `"0.0"`. |

## Unit proof

- `src/shared/discover/catalogue.test.ts` — 40 in: 20 hero, 20 trending, no shared id; a duplicate id is dropped once; a short answer simply gives a short row.
- `src/renderer/src/features/discover/carousel.test.ts` — wrap in both directions (`-1` from 0 is the last title, `count` from the last is 0), the ladder and its clamp, seven visible / nine mounted at the 960 px content width, four visible on a narrow window, the nine-element window with no duplicates on a 6-title list, every offset inside `±count/2` across a full 20-title loop, and `scoreOutOfTen`.

Gates: `npm run typecheck` (node + web) clean, `npx vitest run` **84 files passed / 1 skipped, 783 tests passed / 1 skipped**, eslint 0 errors on the twelve touched files, `npm run build` OK.

## Built-app numbers (dev app, CDP 9363, 1280 CSS px)

Measured with `scripts/carousel-perf.mjs`, which enables CDP focus emulation so rAF and
IntersectionObserver run while the window is backgrounded.

| Measure | Value |
| --- | --- |
| Carousel titles | **20** |
| Fully visible at 1280 px (radius 3) | **7** |
| Mounted nodes (active + 4 a side) | **9** |
| DOM cards while walking all 20 | **9** at every step |
| Distinct titles in the mounted window | **9** |
| Distinct titles walked | **20** |
| Trending-row cards rendered | **19** |
| Titles shared by the carousel and the row | **0** |
| Active-card rating text | `7.9` |
| Active-card `title` === `aria-label` | true |

Frame cost of one advance, measured as dispatch → React commit → style → forced layout:

| p50 | p95 | max |
| --- | --- | --- |
| **10.9 ms** | **19.4 ms** | **19.4 ms** |

The environment's own frame cadence measured 33.3 ms p50 / 50 ms p95 both idle and during the
walk, i.e. the window composites at ~30 Hz here regardless of the carousel; the work the carousel
itself adds is the 19.4 ms bounded above, which is under the 20 ms target.
