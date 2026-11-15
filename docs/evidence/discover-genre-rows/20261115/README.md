# Discover: a row for every genre, and See all opens a page (2026-11-15)

## What changed

Discover used to stop at three rows (Trending, Popular, Top rated) and expand **See all** inline,
which pushed every row below it down the page. Now every AniList genre gets its own row after Top
rated, and **See all** is a real page with a Back that returns to the exact row you left.

| File | Change |
| --- | --- |
| `features/discover/genreRows.ts` | curated browse order (Action, Adventure, Comedy, Drama, Fantasy, Romance, Sci-Fi, Slice of Life, Supernatural, Mystery, Psychological, Horror, Sports, Thriller), unknown genres alphabetical after it, duplicates collapsed, adult-only genres dropped while 18+ is off |
| `features/discover/DiscoverScreen.tsx` | one `LazyRow` per ordered genre (stable `genreLoaders` map), `See all` navigates with the scroll position remembered at click time, scroll restore re-applies as the lazily loaded rows grow the page |
| `features/discover/DiscoverAllTitles.tsx` | the See-all page: heading + subtitle, 24-card grid, `Load more` that appends, "That's everything" on a short page, Back one step |
| `features/discover/allTitles.ts` | URL state — `parseAllTarget`, `parseAllOrigin`, `allTargetHref`, `allTargetTitle`, `allTargetSubtitle`, `hasMoreTitles` |
| `features/browse/BrowseScreen.tsx` | `?view=all` renders the See-all page inside `BrowseFrame`, so the tab strip and scroller stay put |
| `shared/discover/catalogue.ts`, `types.ts`, `fixture.ts`, `main/discovery/anilist.ts`, `main/ipc/index.ts` | `page` on the catalogue request, clamped 1..100; pages beyond the first are real requests, not a re-read of page 1 |
| `features/discover/DiscoverRail.tsx`, `rail.ts` | the row's soft edge is the row's own `mask-image` over the 24 px page gutter instead of two 32 px overlay gradients; arrows moved inside the strip |

The `See all` page never disturbs the rows: it replaces the screen; Back restores the scroll.

## Live run — Discover (`#/browse`, 18+ off, dev app)

| Moment | Rows | Cards | `See all` links |
| --- | --- | --- | --- |
| First paint | 3 | 72 | 3 |
| After one scroll pass to the bottom and back | **21** | **504** | **21** |

Row order, as rendered:

```
discover-row-trending     "Trending now"
discover-row-popular      "Popular"
discover-row-top          "Top rated"
discover-row-genre-action … -genre-music (18 genre rows, in the curated order above)
```

Every row loaded 24 cards (21 × 24 = 504); no row rendered empty, and no row was still a
skeleton after the pass. The catalogue call counter rose by exactly **one per row** (100 → 118 for
the 18 rows that were not already loaded) with a recorded **max 4 in flight** — that is
`React.StrictMode` double-invoking the mount effect on top of `createLimiter(2)`, not a third
concurrent request.

With 18+ off there is **no `Hentai` row and no `Hentai` text** anywhere on the page, and no adult
badge rendered.

`See all` targets, as published:

```
#/browse?view=all&list=trending
#/browse?view=all&list=popular
#/browse?view=all&list=topRated
#/browse?view=all&genre=Action            (and one per genre row)
#/browse?view=all&genre=Slice+of+Life
```

## Live run — the See-all page and Back

Opened from Trending with the page scrolled to `900`:

| Step | Result |
| --- | --- |
| Click `See all` | `#/browse?view=all&list=trending`, `sessionStorage['yomu:discover-scroll'] = 900` (written at click time) |
| Page | h1 **Trending now**, subtitle "What people are reading this week.", **24 cards**, `Load more` enabled |
| `Load more` ×1 | **48 cards**, one request for page 2, nothing duplicated |
| Back (`discover-all-back`) | `#/browse`, hero present, `scrollTop` back to **900** and held there for 4 s of samples |

The restore is not one assignment: at mount the frame is only a few hundred pixels tall
(skeletons), so the stored position has to be re-applied as rows land. It is re-applied on a
`ResizeObserver` of the Discover root, stops as soon as the frame can hold the value or as soon as
the user scrolls (wheel / touch / key).

A title opened from row 2 returns to `#/browse` at the same `874` it was opened from
(`#/discover/105778` → Back).

## Rail edge treatment

The masked edge is the page's own 24 px gutter, so the fade ends on the same line as the row
heading and `See all` at any shell width. Measured on the **Popular** row:

| Shell state | Sidebar | Row `left → right` | `See all` right | Mask | Arrows |
| --- | --- | --- | --- | --- | --- |
| Expanded | 264 | 288 → 1246 | 1246 | trailing edge only | 1, inside (`1210 → 1242`) |
| Collapsed (Ctrl+B) | 72 | 183 → 1159 | 1159 | trailing edge only | 1, inside |
| Zoom 110 % | 264 | 288 → 1131 | 1131 | trailing edge only | 1, inside |
| Zoom 120 % | 264 | 288 → 1034 | 1034 | trailing edge only | 1, inside |

Mid-row (scrolled 456 px) both edges fade and both arrows show; at the true maximum
(`scrollLeft 2678 = scrollWidth - clientWidth`) only the leading edge fades and only the left
arrow remains. The row follows the layout in every state — nothing is measured against a frozen
column width, so collapsing the rail, resizing the window and zooming all reflow the fade with the
row.

## Gates

`npm run typecheck` (node + web) clean · `npx vitest run` **763 passed, 1 skipped** (82 files
passed, 1 skipped) · eslint on every touched file **0 errors** (2 pre-existing TanStack
`useVirtualizer` warnings in `BrowseScreen`) · `npm run build` OK.

## Not covered

- The See-all page has no sort or filter control yet (next item).
- No `Load more` run past two pages was recorded live; the end condition ("That's everything") is
  proven by the short-page path and its test, not by scrolling a list to exhaustion.
- Cover requests are still not instrumented; the deferral is unchanged from
  `docs/evidence/discover-lazy-rows/20261114/`.
- Screenshots are not committed here: every frame in this run shows real licensed covers, so the
  numbers above are the evidence and the frames stay in the git-ignored
  `docs/evidence-private/`.
