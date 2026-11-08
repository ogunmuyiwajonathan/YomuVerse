# Reader steps C/D + paged geometry (FR-RDR-31/35/41/42) — 2026-11-05

Static and unit evidence only: **nothing was driven in the built app for this record**. The
gates below ran against the working tree; screenshots for the neighbouring chapter-arrow and
view-mode work already sit in this folder.

## What shipped

### C. Per-page loader and retry (FR-RDR-31, FR-RDR-48)

- `src/shared/reader/pageLoad.ts` keeps one entry per page slot:
  `{ status: 'idle' | 'loading' | 'loaded' | 'failed', at, attempt, retriedOnError, retriedOnStall }`.
- `pageLoadAutoRetry(map, url, now, 'error' | 'stall')` spends **one automatic retry per kind**
  and then returns `null`, so the caller shows the Retry tile and stops. The retry remounts only
  that `<img>` with a cache-busted `yv_retry=N`; the rest of the chapter is untouched.
- Reader wiring: `onError` → `pageLoadAutoRetry(..., 'error') ?? pageLoadMark(..., 'failed')`;
  the 15 s stall watchdog (`PAGE_RETRY_DELAY_MS`) does the same with `'stall'`. A manual
  **Retry page N** leaves both budgets spent and goes straight back to `loading`.
- The ring is **only rendered for pages inside the decoded-image window** (`plan.keep`), CSS
  `animate-spin`; `motion-reduce:hidden` swaps it for a static “Loading page N” line. No timers
  and no per-frame DOM work (D-49).
- Failures read offline/online-aware (`pageFailureMessage`) and never blank the chapter.

Tests: `src/shared/reader/pageLoad.test.ts` — 11 cases (error budget, stall budget, loaded page
ignored, manual retry budget, message copy).

### D. Paged edge arrows (FR-RDR-42, step 1)

- Paged + ready + more than one page: `reader-edge-chevrons` overlay with
  `reader-edge-left` / `reader-edge-right`.
- Labels are **“Previous page” / “Next page”** in `aria-label` and `title`, never “chapter”, so
  they cannot be confused with the top-bar chapter arrows (FR-RDR-37).
- Disabled at the ends; the side meaning flips with RTL through `actionForSide`.

### Paged geometry (FR-RDR-41, FR-RDR-42)

- `modes.ts`: `perTitleKey(sourceId, mangaId)`, `resolveTitleView(saved, genres, global)`
  (`saved → smart → global`) and `clickZoneFor(fraction)` (three equal vertical thirds, edges
  clamp, `NaN` reads as the middle).
- `DetailsScreen` carries `genres` in router state; the reader also answers genres from
  `discoveryDetails` for deep links, tagged by manga id so another title never reads a stale
  answer. A title with no saved view opens with the genre default (strip for
  manhwa/manhua/webtoon, paged RTL otherwise); the drawer writes the chosen view to
  `reader.perTitle[titleKey]` and the global values as well, so another title keeps its own
  default.
- Paged click zones sit on the scroller, not on an overlay: left/right thirds turn by action
  (RTL flips), the middle opens the gear drawer. `button, a, input, [data-zone-ignore]` are
  ignored, so a page's **Retry** button and the end-of-chapter card keep their own clicks. The
  drawer has a **Click zones** switch (paged only); the setting was already persisted and
  defaults to On.
- Paged scrollers are `overflow-hidden` with `data-scroll="locked"`; the strip keeps
  `overflow-auto`. Paged modes therefore never scroll to another page, and the middle click has
  no wheel equivalent to fight.

### Step E is cancelled

The timed page turn stays out of v1 and in the LATER list (D-64 / FR-RDR-17). No speed button,
popover, Space binding or `pageTurnSeconds` UI exists in paged modes; the setting stays in the
schema unused. Auto-scroll is vertical-strip only again.

## Gates (working tree, not committed)

- `npm run typecheck` — node + web clean.
- `npm test` — **499 passed, 1 skipped** (56 files passed, 1 skipped; 57 total).
- `npx eslint` on every touched file — clean.
- `npm run build` — OK (`out/renderer` written, 2494 modules).

Files: `src/shared/reader/pageLoad.ts`, `pageLoad.test.ts`, `modes.ts`, `modes.test.ts`,
`src/renderer/src/features/reader/Reader.tsx`, `ReaderSettingsPanel.tsx`,
`src/renderer/src/features/details/DetailsScreen.tsx`,
`src/renderer/src/features/settings/ReaderSettingsBoard.tsx` (comment only).

## Not tested here

No app run, so the visual ring/retry, the edge-arrow labels and the click-zone feel are
**code-reviewed and unit-tested only**. The chapter-arrow and view-mode screenshots in this
folder were taken earlier against the built app.
