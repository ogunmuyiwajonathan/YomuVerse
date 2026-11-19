# Filing a title into a category (FR-LIB-14 / FR-DET-10), 2026-11-19

The category strip shipped in 0.81 and could not be seen: it reads the shelf's own categories, and
nothing in the build could put a title into a grouping. This slice is that missing half — a picker
on the title page that creates, files and deletes groupings — and every step was measured on the
running app, including two engine behaviours that changed the code.

Measured on engine **v2.4.2366**, window 1280 × 720 CSS at dpr 1.5, seven titles on the shelf.
Screenshots carry real covers and titles, so they stay in the git-ignored
`docs/evidence-private/library-categories-20261118/`.

## What the reader gets

Under the title page's Play / In-library row: a chip per grouping the title is filed under, and one
button — **Add to category** when there is none, **Edit categories** when there are some. The button
opens a small panel: one tick box per grouping, a trash button on each row, and a **New category**
field with **Add**. Filing is reversible, so it confirms with an Undo toast. Deleting a grouping is
not, so it asks first.

| Action | Engine write | The screen |
| --- | --- | --- |
| Tick a category | `updateMangaCategories` with `addToCategories` | chip appears, toast *Filed under …* with Undo |
| Untick it | same mutation with `removeFromCategories` | chip goes, toast *Removed from …* with Undo |
| New category | `createCategory`, then the tick above | input clears, chip appears, one toast |
| Trash | `deleteCategory` after the dialog | row goes, chips of every title in it go |
| Delete, then Cancel | nothing | category and its filings untouched |

Only the difference is sent (`categoryDiff`), and the panel adopts the categories the engine
answers with rather than the ones it asked for.

## The two readings that changed the code

**1. The engine's `Default` grouping lies.** `categories` answers with a virtual Default node:
`id: 0`, `default: true`. Adding a title to it is accepted — no GraphQL error — and stores nothing.
Measured on Sakamoto Days: the panel reported *Filed under Default* while the shelf row stayed
`categories: []`, and the tick box came back unticked on the next read. So the query now asks for
`default` and `isDefaultCategory`, the picker never offers it, and a write whose answer differs from
the request shows *That did not stick* with an Undo instead of a success.

**2. Category ids are non-negative.** Because 0 is a real category, the service and the IPC
validator accept `id >= 0`. The first draft rejected `<= 0` and would have silently dropped the one
grouping every profile starts with.

## The flow, measured

Starting state: two groupings, `me` (the owner's) and a probe, `Probe One`; seven titles.

| Step | Reading |
| --- | --- |
| Open *Mercenary Enrollment* (`#/manga/236`) | chips `[me]`; panel rows `me` (ticked), `Probe One` |
| Tick `Probe One` | toast *Filed under Probe One*; chips `[me, Probe One]`; engine row `[me, Probe One]` |
| Open Library | strip `All 7 · me 1 · Probe One 2` |
| Select *Probe One* | grid 2 cards, count `2 of 2`, **no Continue row** |
| Open *Revenge of the Iron-Blooded Sword Hound* (`#/manga/229`) | chip `[Probe One]` |
| Trash `Probe One` | dialog: *“Delete Probe One? Its titles stay on your shelf and become unfiled. The category itself is gone.”* — Cancel / **Delete category** |
| Confirm | toast *Category deleted*; engine list `[me]`; both titles lost the chip; strip `All 7 · me 1` |
| Trash `me`, then Cancel | nothing written: engine list `[me]`, Mercenary Enrollment still `[me]`, panel still open |
| Reload | strip still `All 7 · me 1` |

The tab order on the strip is the local arrangement from 0.81 (D-89) and was not re-measured here.

## One false alarm, recorded because it nearly became a bug report

A pass showed the strip missing after a reload while `window.api.libraryList()` returned the
category — the renderer was a stale hot-reloaded module. A clean app start drew `All 7 · me 1`
immediately, and a second reload kept it. Nothing in the feature changed.

## Not measured

- **Undo after a filing.** The toast is wired and the write path is the same one the ticks use, but
  the Undo button was not clicked in this pass; `categoryDiff` and the write are covered by tests.
- **The 64-character limit and the empty-name refusal** are shown by `categoryNameError` and its
  tests, not by typing into the live form.
- **A failed delete.** The engine refused nothing, so the error toast is untested live.
- **Two windows filing the same title.** The engine's answer wins by construction; no second window
  was run.

Probe data is gone: `Probe One` was deleted through the UI, and the owner's `me` category and its
filings were left exactly as they were.

## Gates

Typecheck clean; eslint 0 errors on the touched files; `src/main/engine/client.test.ts` six new
cases and `src/shared/categories.test.ts` 30 passing (82 in the focused run), including
`sameCategorySet`'s refused-Default case.
