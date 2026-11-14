# Discover lazy rows — two requests on first paint (Item 5, 2026-11-14)

## What changed

`Discover` used to ask the catalogue for five pages at once (genres, featured, trending,
popular, top rated) before it could paint. Now only what sits above the fold is requested on
first paint, and every poster row fetches its own page when it comes near the viewport.

| File | Change |
| --- | --- |
| `features/discover/DiscoverScreen.tsx` | `Rows` holds `genres` + `featured` only; new `LazyRow` (IntersectionObserver, `rootMargin: 320px`), row skeleton, inline "Try again", "See all" / "Back to rows" grid, renders nothing for an empty row |
| `features/discover/lazyQueue.ts` | new pure limiter, `createLimiter(max)`, FIFO, exposes `active` / `pending` |
| `features/discover/GeneratedCover.tsx` | the real cover is requested only when the card is within `200px` of the viewport; the gradient stays as the placeholder |
| `features/discover/catalogueProvider.ts` | dev-only `window.__yomuCatalogueCalls` / `__yomuCatalogueInFlight` / `__yomuCatalogueMaxInFlight` counters (stripped from production builds) |

A filter change remounts the rows (one `rowKey` per filter set), so a stale page from the
previous filters can never be shown.

## Requests on a live run (dev app, 1920×1079 at 150 % scaling)

Measured by zeroing `window.__yomuCatalogueCalls` and reading it after the tab settled, then
scrolling the Discover list to the bottom and back.

| Moment | Catalogue requests | Notes |
| --- | --- | --- |
| First paint (genres + featured) | **2** | the dev counter reads 4 because `main.tsx` wraps the app in `React.StrictMode`, which double-invokes mount effects; the two extra calls are the same two requests replayed |
| Rows reached by scrolling | **+1 per row** | trending, popular and top rated; a second run that reset the counter after the first row had already loaded recorded 2 requests for the remaining two rows |
| Total for a full pass over the three rows | **5** | 2 first paint + 3 rows (7 on the dev counter, for the StrictMode reason above) |

Every row rendered **24 cards**; all three rows exposed their **See all** control.

In-flight requests are gated by `createLimiter(2)`; the live run recorded a **max of 1** during
the row loads (rows enter the viewport one at a time), and `lazyQueue.test.ts` proves the gate
itself: two tasks run, the third waits, the slot is freed in order, and a rejected task frees it
too.

## Frame time

105 rAF samples taken while the list scrolled in 40 steps: **p50 17 ms, p95 17 ms** — a steady
60 fps; no long task appeared while rows loaded.

## Not covered

- Cover-fetch counts are not instrumented; the deferral is proven by code (`IntersectionObserver`
  with a `200px` root margin) and by the cards painting their gradient first, not by a request
  count.
- A row error state was not forced live; it reuses the same inline retry pattern as the rest of
  Discover and is covered by the component's own state machine, not by a test.
- The full 20-genre row list is a separate change (see the owner request of 2026-11-14); this
  evidence covers the three rows that exist today.
