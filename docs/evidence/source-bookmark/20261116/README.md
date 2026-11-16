# The bookmark moves to the title page, one per source (2026-11-16)

Owner ask: a bookmark / add-to-library action reached from the title page, not only from Details.

## Why per source, not per page

A Discover title can be offered by several sources at once. The shelf stores **that source's copy**
of the title, and the only write the engine accepts is `updateManga(input: { id, patch: { inLibrary } })`
on one engine row. A page-wide button would therefore have to pick a source for the reader and
never say which copy it shelved.

So the bookmark sits on the candidate row it belongs to: the same row that already carries
`Read on <source>` and the chapter menu. It is icon-only (the row is dense), with the action in
`aria-label` and `title`, and `aria-pressed` carrying the state.

## What changed

- `src/shared/library.ts` — `libraryActionLabel(inLibrary)`: `Add to library` / `Remove from
  library`. An icon button with `aria-pressed` needs the **action**, not the state; "In library"
  there would name the state twice and never say what a click does. Details keeps
  `libraryToggleLabel` (state + action) because its button prints text.
- `src/shared/library.test.ts` — one new test: the action label always names what the click does.
- `features/discover/SourceBookmark.tsx` (new) — takes `mangaId` and `title`, reads membership
  from the `['library']` query (`staleTime: 0`), writes with `librarySet`, awaits invalidation of
  `['library']` and `['details', id]`, and confirms with the same Undo toast Details uses.
  A failed write toasts and leaves the button where the engine says it is.
- `features/discover/TitlePage.tsx` — renders the bookmark inside the candidate row's Read /
  Chapters row, only when the candidate has an engine id (without one there is nothing to write).

No new IPC, engine query or store was added: this is the 0.72 write path behind a second trigger.

## Readings

Live app, 1280 × 720 CSS, engine v2.4.2366. The title page used is offered by several sources,
but how many rows appear depends on which of them answer in time: the run recorded below showed
two candidate rows, an earlier run on the same title showed four. Geometry is per button, so the
row count does not change the rule — one bookmark per candidate, keyed by its engine id.

| Step | pressed | label | shelf | toast | Library |
| --- | --- | --- | --- | --- | --- |
| before | `false` | Add to library | 0 | — | 0 cards |
| click | `true` | Remove from library | 1 | Added to library (Undo) | 1 card |
| leave and return | `true` | Remove from library | 1 | — | — |
| click | `false` | Add to library | 0 | Removed from library (Undo) | 0 cards |

The "leave and return" row is the point: the button came back pressed after a full unmount, because
it reads the shelf rather than remembering a click. The shelf was 0 before the pass and 0 after it.

Geometry: each bookmark is a 31 × 32 px pill. At rest the border is `rgb(29, 43, 87)` and the icon
`rgb(159, 176, 216)`; pressed it is an accent border at 0.6 alpha with a 0.1 accent tint behind it,
which is what makes "already shelved" readable at a glance in a row of grey controls.

## A mistake worth recording

The first probe pressed "the first bookmark" rather than a named one. Returning to the title page
re-ordered the candidates (the sources answer in completion order), so the second click added a
*different* source's copy and the shelf went to 2. The rule that follows: a candidate is identified
by its engine id, never by its position in the list. The probe now targets
`source-bookmark-<id>` across the remount, and the ordering is treated as arbitrary.

## Not captured

Real covers and titles were used only for the live check; the screenshot is in the git-ignored
`docs/evidence-private/source-bookmark-20261116/`, and this record keeps counts, labels and
geometry only. Hover is a CSS state, reviewed in code rather than photographed.

## Gates

`npm run typecheck` clean; eslint 0 errors on the touched files; `npx vitest run` 823 passed /
1 skipped (1 new); `npm run build` OK. Change-log row 0.73, decision D-81.
