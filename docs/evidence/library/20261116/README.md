# The library: one shelf, one write (2026-11-16)

Owner ask: a working Library, and a shelf whose layout holds up next to the rest of the app.

## What changed

**The data path.** Until this pass the Library and Downloads screens were empty-state
placeholders and `inLibrary` was read-only: a title could be shown as being in the library, but
nothing in the app could put it there.

- `src/shared/library.ts` — `LibraryEntry` (id, title, thumbnail, unread count, source),
  `LibraryToggleRequest` / `LibraryToggleResult`, `LIBRARY_PAGE_SIZE = 500`, and the two labels
  (`12 titles`, `Add to library` / `In library`). The dead `LibraryToggleRequest` in
  `shared/discovery.ts` is gone.
- `src/main/engine/client.ts` — `LibraryMangas` (`mangas(condition: {inLibrary: true})`, ordered
  `IN_LIBRARY_AT DESC`, one explicit `first`) and `UpdateMangaLibrary`
  (`updateManga(input: {id, patch: {inLibrary}})`, the only field that patch accepts). Thumbnails
  go through the same `imageUrl` absolutiser as the rest of the client.
- `src/main/discovery/service.ts` — `library()` and `setLibrary()`, with `toLibraryEntry()`
  reducing an engine row to what a card prints.
- `src/main/ipc/index.ts` — validated `library:list` / `library:set`; a non-object request, a
  missing id or a non-boolean state throws before the engine is touched.
- `src/shared/api.ts` + preload — `libraryList`, `librarySet`.

**The two surfaces.**

- `features/details/LibraryToggle.tsx` (new) — the canonical write. Prints the state it is in
  and the state a click produces; follows the engine's answer rather than the optimistic one;
  confirms with a toast carrying **Undo** (FR-UI-06, FR-DET-10), never a dialog.
- `DetailsScreen` — Read and the toggle share one row; the old static "In library" chip is gone
  because the button now says the same thing and can change it. `key={manga.id}` keeps the
  toggle's local state from surviving a navigation between titles.
- `LibraryScreen` — real shelf from `['library']`, with a 12-card skeleton, an `ErrorState` with
  Retry, the shared empty state, and cards that open `/manga/:id` with `from: '/library'`.

**The layout pass.** The first cut was a 6-column grid of 148 px posters sitting 14 px under the
header, with the count printed twice. The shelf now follows Recent's header shape:

- header: icon tile, `Library` with a count chip beside it, subtitle "Newest additions first."
  (or "Your shelf, ready when you are." when empty);
- one named section (`All titles`) with a hairline rule, then the grid;
- five columns at most, 176 px cards, 20 px column gap and 32 px row gap;
- a 38.5 px two-line title box (the same number Discover's posters use) so every source line in
  a row sits on one baseline, and a real two-line clamp for titles that run long;
- art with a hover lift, a soft accent edge and a bottom shadow; the unread count is a pill on
  the art (99+ cap) rather than a bare number in the title line;
- the source line carries a small accent dot, so it reads as provenance, not as a second title.

## Readings

Live app, 1280 × 720 CSS (dpr 1.5), real engine v2.4.2366, one source installed. The shelf was
seeded with seven real titles for the measurement and then emptied again; it was empty before
and after the pass.

**The write, end to end.** From the title page: toggle read "Add to library", `aria-pressed`
`false`, shelf 0 → click → "In library", `aria-pressed` `true`, "Added to library" toast with
Undo, shelf 1 → Library showed one card with an unread badge → clicking that card returned to the
same title, which now read "In library" (the details cache was refreshed, not stale) → click →
"Add to library", "Removed from library" toast, shelf 0 → Library showed the shared empty state.
The empty shelf was also read at the start of the pass (0 cards, empty copy present).

**The grid.** Content frame 958 px wide at x 288. Five cards per row at 176 px with 20 px gaps;
the fourth row gap is 32 px. Card height 334 px: 264 px of art (`aspect-[2/3]`), 12 px, a 39 px
title box, 4 px, a 16 px source line. Seven titles wrap 5 + 2 and the page scrolls inside its own
pane; there is no horizontal overflow.

**The badges.** 36 × 18 px pills inset 8 px from the art's top-right corner, reading `99+` for
counts above ninety-nine, with the full count in the tooltip. A 3,868-chapter title and a
227-chapter title render at the same size.

**A bug this pass found.** Returning to a title page after adding it showed the state from its
cached details query — the button said "Add to library" and the next click wrote the same state
again. The toggle now invalidates `['details', id]` as well as `['library']`, so the page cannot
show a pre-write state. The shelf query also sets `staleTime: 0`: it is a snapshot of rows that
change from Details and the reader, so each visit asks again instead of trusting the global 30 s
window.

## Not captured

Real covers and real titles were used only for the live check; the screenshots are in the
git-ignored `docs/evidence-private/`, and this record keeps counts and geometry only. The hover
lift and ring are CSS states and were reviewed in code, not photographed.

## Gates

`npm run typecheck` clean; eslint 0 errors on the touched files; `npx vitest run` 822 passed /
1 skipped (7 new); `npm run build` OK. Change-log row 0.72, decision D-80.
