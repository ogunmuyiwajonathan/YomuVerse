# Browse cards already say what you own — measured, not assumed (2026-11-16)

FR-BRW-09 asks Browse to mark titles that are already on the shelf, "resolved by one
`manga_key` lookup per page rather than a query per card". The tile and the list row have
printed an **In library** mark since the grid pass (`2d62336`), and the flag has come from the
source listing since the real shelf landed (`74e1f9f`). Nobody had checked the built app, so this
record is the check: the badge appears for a shelved row, disappears when the row leaves the
shelf, and costs no request of its own.

## Where the mark comes from

The browse request already answers with the flag — `fetchSourceManga` in `src/main/engine/client.ts`
selects `mangas { … inLibrary }`, and `src/main/discovery/service.ts` reduces it to
`inLibrary: manga.inLibrary === true` for every card on the page. The renderer prints that
boolean; it never asks again.

```
one request per page  →  every card on it carries inLibrary  →  MangaTile / MangaLine print it
```

`MangaTile` (grid, `src/renderer/src/features/browse/BrowseScreen.tsx`) prints it inside the
title gradient; `MangaLine` (list) prints it as a chip beside the Open button. Both read the same
boolean, so the two layouts cannot disagree.

That is the requirement's "no extra call per render": zero extra calls per page, in fact. There is
no per-card lookup and no `manga_key` join in the renderer, because the engine has already done it
for the page it answered.

## Readings

Live app, engine v2.4.2366, 1280 × 720 CSS at dpr 1.5, Asura Scans (EN), Search mode, term
`overgeared`, one row on the shelf (manga id 1416).

| what | reading |
| --- | --- |
| card | 233 × 350 at x 288, y 315 |
| mark | text `In library`, box 54 × 15 |
| type | 10 px, weight 600, `text-transform: uppercase`, letter-spacing 0.25 px |
| colour | `rgb(46, 168, 255)` — the accent token |
| cards on screen | 1 |
| cards marked | 1 |

**Removing the title.** Details showed the canonical button in its "In library" state
(`aria-pressed="true"`). One click put it in "Add to library", the toast read
`Removed from library`, and the shelf answered `[]`. Going back to the same search — the page
still had its one card — the card read plain: no mark, no stale copy.

**Adding it again.** From the same card, Details showed "Add to library"; one click made it
"In library", the toast read `Added to library` and the shelf answered `[1416]`. Back on the
search, 8 s after the page had first been fetched, the card was marked again.

Both directions were read off the same cached search rather than a fresh one, so the mark is
following the page's own answer, not a second lookup that happened to run.

## Scope, recorded as D-84

The mark is **Browse-only**. A Discover card is an AniList title: it has no engine row until
"Where to read it" matches one, and the portable match record is Phase 2, so there is nothing
honest to print on a catalogue card yet. The Discover title page already says "In library" **per
source** through the per-source bookmark (0.73, D-81), which is the row that actually exists.

## Not captured

Screenshots contain real titles and covers, so the badged card lives in the git-ignored
`docs/evidence-private/browse-in-library-20261116/`. This record keeps numbers and labels only.

## Gates

No source file changed in this slice, so the tree is the one committed at `94e2b50` plus these
docs: `npm run typecheck` clean, `npx vitest run` 839 passed / 1 skipped (840), `npm run build`
OK. No lint target: nothing in `src/` changed.

## Cleanup

The probe left the shelf exactly as it found it: empty. Reading state was not touched.
