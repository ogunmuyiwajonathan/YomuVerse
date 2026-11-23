# Unread badge matches the engine (Stage 4 Done-when), 2026-11-23

The card badge prints the engine's own `unreadCount`, capped at `99+` so a large number cannot
widen a cover. The inline ternary was replaced by one pure `unreadBadge(count)` rule in
`shared/libraryView.ts`, used by `LibraryScreen` and covered by unit tests.

Measured on engine v2.4.2366 at 1280 × 720 with seven shelf titles: every engine count was
above 99 (301, 259, 340, 254, 270, 192, 283) and every badge printed `99+`, so the cap held for
all seven cards. Unit tests cover the boundary: 0 -> hidden, 1 -> `1`, 99 -> `99`, 100 and 301 ->
`99+`, NaN -> hidden.

`src/shared/libraryView.test.ts`: 28 passed. eslint 0 on the three touched files.
