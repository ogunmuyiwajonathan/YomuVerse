# Back returns where you were (D-88), 2026-11-18

Owner report: *"I was in library, opened a manga, and when I came back it moved to the source
page."* Back had one fallback — `DEFAULT_BACK_TARGET`, `/browse` — so any arrival without an
opener record landed on Discover.

Measured on engine **v2.4.2366**, window 1280 × 720 CSS at dpr 1.5.

## What changed

`src/renderer/src/lib/routeMemory.ts` keeps the last *returnable* route in `sessionStorage`
(`yomuv.lastScreen`), started once at boot from `main.tsx`. `backDestination(from, current)` in
`lib/nav.ts` resolves Back in this order:

1. the opener's own `from` record, when the screen was reached from a link that carries one;
2. otherwise the remembered route, if it is not the screen you are standing on;
3. otherwise `DEFAULT_BACK_TARGET`.

Title pages and the reader are never remembered, so a chain of titles cannot make Back walk
backwards through them.

## Readings

| Started on | Reached | Back landed on |
| --- | --- | --- |
| `#/library` | `#/manga/1416` (card click) | `#/library` |
| `#/recent` | `#/manga/1416` (deep link) | `#/recent` |
| `#/updates` | `#/manga/1416` (deep link) | `#/updates` |
| `#/extensions` | `#/manga/1416` (deep link) | `#/extensions` |
| `#/recent` | title A → title B | `#/recent` |

The card-click case is the reported bug and it now returns to the shelf. The deep-link rows stand
in for paths this build cannot offer by clicking: a Recent row opens the **reader**, not a title
page, and Updates and Discover have no content at all on this profile (0 repos present, no
subscriptions).

## What was not measurable

- **Recent → title → Back by clicking.** A Recent row has two actions, *Continue reading* and
  *Remove from Recent*; neither opens a title page. The fallback was proved by deep-linking
  instead, which is the same code path.
- **Discover → title → Back.** There is no `/discover` index route (only `/discover/:id`) and the
  catalogue has no cards on this profile, so Discover cannot be an origin here.

## Gates

Typecheck clean; eslint 0 errors on the touched files; full suite 958 passed / 1 skipped / 1 failed
(the failure is the owner's in-flight `DiscoverRail.test.tsx`, present before this slice); build OK.
