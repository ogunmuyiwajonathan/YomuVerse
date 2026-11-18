# Novels on, and a rail that makes room (FR-NOV-01 / FR-NAV-09), 2026-11-18

Owner ask: *"while novel is enabled the sidebar should adjust to it without overflowing scroll;
and it should automatically be enabled in settings by default when you just start, then you can
turn it off."* Then: *"sidebar autohide — when you hover on the sidebar it will open — in settings,
not enabled by default."* Then, after seeing the first build: *"the icons must still show"* and the
collapse icon beside the logo *"must not appear in auto-hide"*.

Measured on engine **v2.4.2366**, window 1280 × 720 CSS at dpr 1.5, on `#/library`. Screenshots
carry real covers and titles, so they stay in the git-ignored
`docs/evidence-private/sidebar-rail-20261118/`.

## What changed

| Piece | Rule |
| --- | --- |
| Novels default | `DEFAULT_SETTINGS.novelsEnabled = true`. A fresh profile has the section; Settings → Content keeps the switch, so it is one click to turn off. An existing `settings.json` keeps whatever it already says. |
| Rail density | `lib/sidebarDensity.ts` picks the tightest spacing that fits the nav's measured height, starting from the shipped 44 px row. |
| Auto-hide | Settings → Appearance switch, **off by default**. On: the rail rests as the icon rail and expands over the content on hover or focus; the collapse control beside the logo is not shown, because auto-hide already owns the rail's size. |

## The overflow, measured

| State | Rows | Groups | Content height | Nav height | Result |
| --- | --- | --- | --- | --- | --- |
| Novels off | 11 | 3 | 574 px | 595 px | fits, shipped spacing |
| Novels on, shipped spacing | 12 | 4 | 643 px | 595 px | **48 px overflow** — the About row below the fold |
| Novels on, `tight` | 12 | 4 | 581 px | 595 px | fits |

The ladder is `roomy` 44 px rows / 4 px gaps / 8 px divider margins, then `tight` 42 / 3 / 4, then
`tightest` 40 / 2 / 2. The rail compresses decoration before it touches the row height, and it
scrolls only when even `tightest` is taller than the window.

Live with Novels switched on through the real Settings control: 12 rows at step `tight`, row height
42 px, `scrollHeight === clientHeight === 595`, and the About row fully visible inside the nav.
`novelsEnabled: true` survived a reload.

## Auto-hide, measured

Both states on `#/library`, auto-hide switched on through the real Appearance control.

| Reading | Rest (icons) | Hover / focus |
| --- | --- | --- |
| `data-auto-hide` | `rest` | `open` |
| Rail width | **72 px** (`4.5rem`) | **264 px** (`16.5rem`) |
| Layout slot (wrapper) | 72 px | 72 px |
| `main` left edge | 72 px | 72 px |
| Nav row width | 48 px (icon target) | 247 px |
| Labels | hidden | visible |
| Version footer | invisible, **space reserved** | visible |
| `position` / `z-index` | `absolute` / 30 | `absolute` / 30 |
| Shadow | none | `shadow-2xl` at 40 % black |
| Collapse control (`sidebar-toggle`) | **absent** | **absent** |
| Density step | `tight` | `tight` |
| Nav height / scroll height | 595 / 595 | 595 / 595 |

- Hovering the icons with a real CDP pointer move expanded the rail over the content; the content
  did not move (`main` stayed at 72 with the same 1208 px width), so nothing shifts under the
  pointer.
- Moving the pointer back onto the content returned it to the 72 px icon rail.
- Focusing a rail row from the keyboard expanded it to 264 px, and blurring returned it to rest —
  hover is not the only way in.
- Turning auto-hide **off** in Settings restored the ordinary rail: 264 px `static`, the collapse
  control back, `main` at 264, and hovering the rail changed nothing. `sidebarAutoHide: false`
  persisted.

## Two defects the measurement caught

1. **The density re-picked on hover.** At rest the version footer was unmounted, so the nav
   measured **656 px** and the rail chose `roomy`; hovering mounted the footer, the nav fell to
   **595 px** and the rail chose `tight` — every row shrank 2 px under the pointer. The footer now
   keeps its space while the rail rests (`aria-hidden`, `invisible`, 61 px), so both states measure
   595 px and the step never changes. The table above is from after that fix.
2. **The window being in the background freezes Framer Motion.** A hidden page throttles rAF, so
   the width animation stalls part-applied and reads as a stale measurement (264 px with
   `data-auto-hide="rest"`). `Emulation.setFocusEmulationEnabled` is **per CDP session**, so the
   CLI's `emulate-focus` does not survive into the next command; every timed reading here came from
   one long-lived session that enabled emulation and then drove hover, focus and screenshots
   together.

## What was not measurable

Nothing is left pending in this slice. One note for the record: a live owner at the keyboard can
move the app between screens mid-probe (observed: `#/library` → `#/updates` from real pointer
events at ≈520, 700), so the driver reads the rail's state rather than assuming the route.

## Gates

Typecheck clean; eslint 0 errors on the touched files; full suite **958 passed / 1 skipped /
1 failed** — the failure is the owner's in-flight `DiscoverRail.test.tsx` scrollbar-class change,
red before this slice. 31 cases cover `shared/settings.ts` and `lib/sidebarDensity.ts`.
