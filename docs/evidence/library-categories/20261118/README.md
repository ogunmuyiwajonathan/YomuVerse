# Category tabs on the shelf (FR-LIB-14), 2026-11-18

The shelf now has a tab strip above the grid: **All** with the shelf size, then one chip per
engine category with the number of titles filed under it. Chips can be dragged into an order, or
moved with `Alt` + arrows.

**This slice could not be measured on the running app**: no title on this profile carries a
category, and this build has no action that files one. The strip therefore stays hidden
(`tabs: []`, `MIN_CATEGORY_TABS = 2`), which is the intended behaviour for a shelf with nothing to
tab between — but it means the visual result rests on tests, not on a screenshot.

Measured on engine **v2.4.2366**, window 1280 × 720 CSS at dpr 1.5, eight titles on the shelf.

## What the reader gets

| Piece | Rule |
| --- | --- |
| `All` | Always first, never reordered, counts every title including the unfiled ones. |
| One chip per category | Label is the engine's name, trimmed; a node that cannot name itself is dropped rather than shown as an empty chip. |
| Count | Number of shelf titles filed under that category. A title in two categories counts in both. |
| Filtering | `All` shows the shelf unchanged; a category shows only the titles carrying it. The heading and the `x of y` count follow the tab. |
| Continue row | Returns only on `All` — a "pick up where you left off" row above a grid that does not contain the title reads as a bug. |
| Reorder | Drag a chip, or `Alt` + `←/→` (`Home`/`End` for the ends). `All` never moves. |

## Where the order lives, and why

`uiPrefs.libraryCategoryOrder` — the same id-list shape as the shelf's card order.

The engine's `UpdateCategoryPatchInput` accepts `name`, `default`, `includeInUpdate` and
`includeInDownload`, and has **no `order`**, and there is no separate reorder mutation. Calling
`updateCategory` with an ignored field would look like it worked and silently reset on the next
fetch, so the arrangement is local and the engine's order is what a fresh profile and a second
device see. This is stated in the code and recorded as decision D-89.

## Readings

Shelf at measurement time: eight titles, **0 categories present**, so:

| Reading | Value |
| --- | --- |
| `categoryTabs(shelf)` | `[{ id: 'all', label: 'All', count: 8 }]` |
| Strip rendered | hidden (`tabs.length < MIN_CATEGORY_TABS`) |
| `ui.viewPrefs.libraryCategoryOrder` | `''` |

`src/shared/categories.test.ts` covers the behaviour the screen cannot show yet — 21 cases across
`shelfCategories`, `categoryTabs`, `shelfForCategory`, `resolveCategory`, order
parse/format/normalise, `moveCategoryTab` and `tabMoveTarget`, including "a category the engine
removed falls back to All instead of an empty shelf".

## Follow-up this slice needs

An action that files a title into a category (engine `updateCategory` / manga category mutation).
Until it exists, FR-LIB-14 is correct and untestable in the product.

## Gates

Typecheck clean; eslint 0 errors on the touched files; full suite 958 passed / 1 skipped / 1 failed
(the failure is the owner's in-flight `DiscoverRail.test.tsx`, present before this slice); build OK.
