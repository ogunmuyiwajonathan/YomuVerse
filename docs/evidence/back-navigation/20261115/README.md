# Back returns to the page a title was opened from — 2026-11-15

Owner decision (2026-11-15): *"it will take you to the discover page anywhere you were in there
before either catalogue or source"*. `navigate(-1)` was history roulette — the entry behind a
details page is often the reader, so Back walked details → reader → details, and on the oldest
entry it did nothing at all.

No licensed covers or artist titles are recorded here. Frames of the running app stay in the
git-ignored `docs/evidence-private/` folder.

## What changed

| Piece | Change |
| --- | --- |
| `lib/nav.ts` | `backTarget(from, current, fallback = '/browse')` — pure. Accepts only in-app paths, refuses the current path, `/read/*` and the same `/manga/<id>`; everything else falls back to Discover. |
| `BrowseScreen.tsx` | The `Discover / Sources` tab is now in the URL (`?tab=discover`, `?tab=sources`); a missing parameter still reads the remembered preference, so old links keep working. `?view=all` always means the Catalogue tab. Switching tabs uses `replace` and drops the See-all keys. |
| `BrowseScreen.tsx` | Sources remembers its scroll position (saved at click time and, defensively, while scrolling; a pane that can no longer scroll may not overwrite it) and restores it by re-applying the position while pages land, bounded to 4 s or the first wheel/touch/key. |
| `DetailsScreen.tsx` | Back uses `backTarget(state.from, pathname)`. |
| `TitlePage.tsx` | Back uses `backTarget`; "Read on <source>" now hands the details page its own `from`. |
| `DiscoverScreen.tsx` | Cards record `from: '/browse?tab=discover'`. |
| `RecentScreen.tsx` | The source-removed row records `from: '/recent'`. |
| `BrowseScreen.tsx` | Both grid and list rows record `from: pathname + search`, so Sources' tab survives the round trip. |

## Unit proof (`src/renderer/src/lib/nav.test.ts`, 5 tests)

- origin reused with its query (`/browse?tab=sources`, `/browse?view=all&list=trending`, `/discover/…`, `/library`)
- nothing usable → `/browse`: `undefined`, `null`, `''`, a number, a bare host, `https://…`, `//host/x`
- never itself: `/browse` from `/browse`, `/manga/12` from `/manga/12`
- never the reader: `/read/12?chapter=3457` and `/read/12` from `/manga/12` both fall back
- the caller's fallback is kept (reader → its own manga)

## Built-app numbers (dev app, CDP 9363, 1280 CSS px)

1. `#/browse?tab=sources` → the Sources tab renders (`browse-tab-sources` selected, 20 rendered rows).
2. Clicking **Catalogue** → URL `#/browse?tab=discover`, `discover-screen` present, 72 cards, Discover scroll restored at **900**.
3. Discover → `#/discover/105778` → `title-page-back` → `#/browse?tab=discover`, 72 cards, scroll **900**.
4. Sources, scrolled deep: pane max **4373** (later **14397** as further pages landed), position **1070** stored → card `browse-open-225` → `#/manga/225` with `history.state.usr.from = "/browse?tab=sources"` → `details-back` → `#/browse?tab=sources`, Sources tab selected, scroll **1070** exactly.
5. The reported loop: details opened with no `from` while `#/read/225?chapter=4018` sat behind it → `details-back` → **`#/browse`** (20 polls over 2.4 s, no reader entry replayed).

## Gates

- `npm run typecheck`: node + web clean
- `npx vitest run`: 83 files passed / 1 skipped, **768 tests passed / 1 skipped**
- eslint on the seven touched files: 0 errors (2 pre-existing TanStack `useVirtualizer` warnings in `BrowseScreen`)
- `npm run build`: OK
