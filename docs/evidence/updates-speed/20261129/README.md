# Updates: faster load, one card per title, Check now that stays put

Owner, 2026-11-28/29: "make updates load faster it slow", "a manga will only appear once… like
mangazone", and the earlier `Check now` glitch.

## What changed

- `src/renderer/src/features/updates/UpdatesScreen.tsx` — the feed moved off a `useState`/`useEffect`
  loop onto React Query (`['updates']`, `staleTime: 60_000`). The old loop called
  `discoveryDetails` **sequentially** for every library title (14 titles × full chapter lists);
  it now fetches four titles at a time and only refetches on `Check now` via invalidation.
  `Check now` no longer drops the screen back to skeletons: `loading` is `isPending` only, while a
  background refetch keeps `isFetching` and the existing rows on screen. An error branch with
  Try again replaces the old "all caught up" misreport on failure.
- `src/shared/updatesFeed.ts` — pure `groupUpdatesByManga(rows)` returns one card per title, with
  the newest chapter as `latest`, the rest in `more`, and `total`. Cards sort by each title's
  newest upload date. 3 new tests (8 total in the file).
- The screen renders those cards: cover, title, newest chapter label/date, a "＋N more · 306, 305…"
  summary, and the existing one-click download button. Day separators remain, now by each title's
  newest chapter; the header reads "N titles · M chapters".

The feed still comes from library titles only (`libraryList` → `discoveryDetails`), so browsing a
title does not add it to Updates. Favourites/bookmark-only titles are **not** included yet.

## Measured live

CDP 9408, from navigation to first painted rows, after a page reload to clear the query cache:

| | before | after |
| --- | --- | --- |
| cold `#/updates` → rows | **4405 ms** | **2465 ms** (≈44 % faster) |
| header count | `2125 chapters` | `4 titles · 2125 chapters` |
| rendered rows | 40 chapter rows | **4 title cards** |

`Check now` probe: rows stayed **4 → 4 → 4**, skeletons never appeared, button text went
`Check now → Checking… → Check now` (the glitch was the skeleton swap on refetch).

**Not measured:** a card-geometry sweep (equal widths, no overflow) — the probe was interrupted by
an OpenCode server restart, so I am not claiming a layout measurement.

## Gates

- `npx vitest run src/shared/updatesFeed.test.ts` → **8 passed**.
- `npx eslint` on the three touched source files → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors.
- `npx tsc --noEmit -p tsconfig.node.json` is **not claimed**: it reports errors in the other
  session's uncommitted `src/main/ipc/index.ts` plugin work (`PluginService`, `NovelPlugin`, and
  unused imports), none of which this slice touches.
