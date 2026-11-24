# FR-DET-11 — the Downloaded chip now filters instead of apologising

Stage 5, slice 4. The chip existed since Stage 2 but was disabled with the tooltip
"Downloads arrive in Stage 5". The chapter rows already carry the engine's
`isDownloaded`, so the filter needed no new backend: it was one `inert` branch in
`DetailsScreen` and a stale comment in `chapterTools.ts`.

## What shipped

- `src/renderer/src/features/details/DetailsScreen.tsx` — the `inert` flag is gone:
  the chip is enabled, `aria-pressed` follows `chapterFilter`, and the disabled-only
  classes/tooltip were removed.
- `src/shared/chapterTools.ts` — the comment no longer claims the filter is inert.

## Live check (engine v2.4.2366, CDP 9376, 1280 x 720)

Route `#/manga/229`, which has four chapters on disk.

| Step | Result |
| --- | --- |
| Chips before | `All 191`, `Unread 191`, `Downloaded 4`; Downloaded `disabled: false`, no title |
| Click Downloaded | `aria-pressed="true"`; the list went from **191** rows to **4** |
| Rows shown | chapter ids **9604, 9603, 9602, 9601** (newest first) |
| Click All | back to **191** rows; All `aria-pressed="true"` |
| Empty state | not raised, because four rows matched |

The four ids are exactly the four chapter ids the engine reports `isDownloaded: true`
for on this title; a title with no downloads shows the existing
"No downloaded chapters yet." card with **Show all chapters**.

## Gates

- `npx vitest run src/shared/chapterTools.test.ts` — 14 passed (the filter already
  had direct coverage for `downloaded`).
- `npx eslint` on the two changed files — 0 problems.
- `npm run typecheck:web` — red only on `features/categories/CategoryShelfList.tsx`
  (another session's in-progress FR-LIB-06 edit: TS6133, TS2304, and its test's
  TS2740); no error in Details or `chapterTools`.

## Captures

- `filter.json` — chip state, the four row ids, and the return to 191.
