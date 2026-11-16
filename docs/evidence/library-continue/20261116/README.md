# Continue reading: the shelf remembers where you were (2026-11-16)

Stage 4 item FR-LIB-12: the last few shelved titles as cards with a "Continue Ch N" button, driven
by the reading history the Stage 3 reader already writes.

## The join, not a new store

The row is a join of two things the app already holds:

- the shelf — the engine's `inLibrary` rows, which `0.72` made writable;
- the reading history — `lastByManga` plus per-chapter progress in `settings.json`, which the reader
  writes and Recent reads.

So `src/shared/libraryContinue.ts` adds no storage, no IPC and no engine call:

- `continueEntries(shelf, reading, limit, incognito)` walks `recentEntries` (newest read first),
  keeps the rows whose engine manga id is on the shelf, one card per id, and stops at
  `CONTINUE_ROW_LIMIT = 5`. A shelved title that was never opened has nothing to continue and is
  not listed.
- `continueMeta` prints `Ch 11 · 1 / 12` (or `Ch 11 · Finished`).
- `continuePercent` is the share of the saved chapter that has been read — the only progress number
  the app can honestly claim, because it knows pages in a chapter, not pages in a title.
- The button label comes from `continueState`, the same function Recent and Details use, so
  "Continue Ch 11", "Continue Ch <next>" after a finish and "Read again" read identically everywhere
  (FR-RDR-49).

`features/library/ContinueRow.tsx` renders it: one `Continue reading` section above `All titles`,
a horizontal strip of 160 px cards, each with the cover, a 3 px progress bar on the art's foot, a
`Continue Ch N` pill, the title and the meta line. A row with no cards renders nothing at all —
the section never appears empty. Opening a card follows Recent's route and state
(`/read/<mangaId>?chapter=<id>`); a row whose source has been uninstalled opens Details instead,
which is where the app explains a removed source.

## Readings

Live app, 1280 × 720 CSS, engine v2.4.2366. The owner's own reading history was used (14 saved
chapters, 10 last-read pointers) with three of those titles put on the shelf, plus one shelved
title that had never been opened.

| | |
| --- | --- |
| Shelf | 4 titles |
| Row cards | 3 — the never-opened title is not listed |
| Section | x 288, y 154, 958 × 357 |
| Cards | 160 × 309, at x 288 / 464 / 640 (176 px pitch, 16 px gap) |
| `All titles` grid starts | y 592 |
| Card 1 | Pick Me Up · `Continue Ch 11` · `Ch 11 · 1 / 12` · bar 8 % |
| Card 2 | Murim Login · `Continue Ch 78` · `Ch 78 · 2 / 12` |
| Card 3 | Overgeared · `Continue Ch 6` · `Ch 6 · 4 / 6` |
| Click card 1 | `/read/<mangaId>?chapter=1291` — exactly the saved chapter |

8 % is 1 page of 12, not a rounded guess: the bar is drawn from the saved page and total.

## Cleanup

The pass added titles to the shelf and never wrote reading progress. The shelf was 0 before and 0
after; the reading state read 14 chapters / 10 pointers before and after.

## Not captured

Real covers and titles were used only for the check; the screenshot is in the git-ignored
`docs/evidence-private/library-continue-20261116/`, and this record keeps labels, counts and
geometry only.

## Gates

`npm run typecheck` clean; eslint 0 errors on the touched files; `npx vitest run` 831 passed /
1 skipped (8 new); `npm run build` OK. Change-log row 0.74, decision D-82.
