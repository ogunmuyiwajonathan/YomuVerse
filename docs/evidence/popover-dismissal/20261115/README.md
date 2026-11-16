# Popover dismissal: one rule for every panel (2026-11-15)

Owner ask (B-2): popovers close on outside click, Esc, or when another opens, with a soft fade.

## What changed

Two popovers existed with two different lives. `SelectMenu` already handled an outside
`pointerdown` and Escape, but each popover owned its own copy of that logic — and the title
page's **Chapters** menu owned none: only a second click on its trigger closed it. A reader could
open it, scroll the page behind it, and leave it hanging open.

The rules now live in one place:

- `src/renderer/src/lib/popover.ts` — `usePopover({ open, onDismiss, returnFocusTo })`:
  - an outside `pointerdown` dismisses (press, not click, so the panel closes before the page
    reacts, and a drag that starts inside it never dismisses anything);
  - `Escape` dismisses and returns focus to the trigger, with `preventDefault` so a screen
    behind cannot also react;
  - the returned ref attaches to the element wrapping **both** trigger and panel, so a click on
    the trigger toggles instead of closing and immediately reopening.
- The same module holds the open slot: opening any popover dismisses the one already open
  (`claimPopover` / `releasePopover` / `holdsPopover`), so two menus can never sit open together.
- `components/SelectMenu.tsx` uses the hook and dropped its private listeners and its own
  `Escape` case.
- `features/discover/TitlePage.tsx` — the **Chapters** menu uses the hook and gained the same
  120 ms `menu-in` entrance the select panels have.

## The fade

The panel still unmounts when it closes. An exit fade would mean keeping a zero-opacity panel in
the DOM for ~120 ms, which is the exact shape of the bug `SelectMenu`'s comment records: a
closed, invisible panel contributed its full height to the Browse filter panel's scroll area
(2.4k → 11.7k px). A lint-clean exit transition also needs `setState` in an effect, which this
repo forbids. So: panels fade **in** with the existing `menu-in` keyframes and vanish on close.
The soft edge is on arrival, where it is seen; nothing lingers where it is not.

## Readings (live app, 1280 × 720 CSS, dpr 1.5)

Probed on `#/extensions`, the one screen with two select panels and no network dependency. All
events were dispatched in the page (`PointerEvent` / `KeyboardEvent`), because
`Input.dispatchMouseEvent` does not answer on this Electron build.

| Step | Before | After |
| --- | --- | --- |
| click **Sort** trigger | no menu | `extensions-sort-menu` |
| `Escape` | `extensions-sort-menu` | no menu; focus back on `extensions-sort` |
| reopen, `pointerdown` on `document.body` | `extensions-sort-menu` | no menu, trigger `aria-expanded="false"` |
| open **Sort**, then click **Status** | `extensions-sort-menu` | only `extensions-status-menu`; Sort `aria-expanded="false"`, Status `"true"` |

The title page's chapter menu could not be driven: this dev pass has no catalogue network
(Discover renders 0 cards and `#/discover/21` falls back to `#/browse`), so the panel is covered
by the shared hook's tests and by the fact that it now uses the same code path proven above.

## Gates

`npm run typecheck` clean; eslint 0 errors on the four touched files; `npx vitest run` 812 passed
/ 1 skipped (4 new); `npm run build` OK. Change-log row 0.71, decision D-79.
