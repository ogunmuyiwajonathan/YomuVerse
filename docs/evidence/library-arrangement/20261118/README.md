# Hand-arranging the shelf (FR-LIB-15), 2026-11-18

A shelf card can now be picked up: dragged anywhere in the grid, or moved from a right-click menu
that greys out the directions it cannot go. Both paths were measured on the running app, and the
arrangement survived a reload and a full restart.

Measured on engine **v2.4.2366**, window 1280 × 720 CSS at dpr 1.5, 11 titles on the shelf and
**9 columns drawn**. Screenshots carry real covers and titles, so they stay in the git-ignored
`docs/evidence-private/library-arrangement-20261118/`.

Fixtures: three probe titles (engine ids 1415, 1416, 1801) were added for the measurement and
removed afterwards; the shelf was back to the owner's eight titles, in date-added order, when the
pass finished.

## What the reader sees

Right-clicking a card opens a menu at the pointer: **Move to top / Move up / Move left / Move
right / Move down / Move to end**, then a divider and **Remove from library**. A direction that
would leave the grid is disabled, not hidden — the row keeps its place so the menu does not resize
under the pointer as it moves between cards.

| Card right-clicked | Disabled | Enabled |
| --- | --- | --- |
| First (index 0) | top, up, left | right, down, end, remove |
| Middle (index 3) | up, down | top, left, right, end, remove |
| Last (index 10) | right, down, end | top, up, left, remove |

The up/down answer comes from the **drawn** column count, not the card-size step: index 3 + 9
columns = 12 > 10, so there is no card below it.

## The move, measured

`Move to top` on index 3 (engine id **1131**) produced:

| Reading | Before | After |
| --- | --- | --- |
| Subtitle | `Sorted by date added.` | `Sorted by my order.` |
| `ui.viewPrefs.librarySort` | `added` | `manual` |
| `ui.viewPrefs.libraryCardOrder` | `''` | `1131,1416,1801,1415,236,609,233,1751,239,229,1764` |
| First card | 1416 | 1131 |

The same order was on screen after `location.reload()` and again after the dev app was fully
restarted, with the sort menu still reading **My order**.

## The drag, measured

A synthetic pointer sequence — `pointerdown` on slot 0, moves past the 6 px threshold, `pointerup`
over slot 5's right half — landed **1131 immediately after** the card in slot 5 (609), with the
insertion marker painted on the target's near half. The click that follows a drag was suppressed,
so the drop moved the card and did not open it.

Keyboard: `Alt` + arrow on a focused card performs the same move as the menu.

## Two things worth stating

1. **The arrangement is local.** The engine's `UpdateCategoryPatchInput` has no per-manga order
   field and there is no reorder mutation, so `libraryCardOrder` is a `uiPrefs` id list. A fresh
   profile and a second device see the engine's own order.
2. **A filtered grid only rewrites what it shows.** Dragging inside Unread moves the visible cards
   among the slots those cards occupy; hidden titles keep their positions. That rule is in
   `reorderShelfOrder` and has its own tests.

## Gates

Typecheck clean; eslint 0 errors on the touched files; full suite 958 passed / 1 skipped / 1 failed
(the failure is the owner's in-flight `DiscoverRail.test.tsx` class change, present before this
slice); build OK.
