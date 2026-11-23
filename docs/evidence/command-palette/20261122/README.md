# Ctrl+K command palette (FR-CMD-01/03), 2026-11-22

Ctrl+K now opens one keyboard-first list for **screens, shell actions and shelf titles**. Enter runs
the selected row; the list is built from `NAV_GROUPS`, the settings store and `libraryList()`, and
filtered by a pure module so the matching is testable without mounting React.

Measured on the running app (engine v2.4.2366, 1280 × 720 CSS) through the renderer bridge. No
titles or covers are recorded here.

## What was measured

| Step | Observation |
| --- | --- |
| Ctrl+K | Palette visible, input focused, **9** rows shown (12+ screens and 3 actions, capped at 9); first five rows are Library, Discover, Updates, Recent, Novels |
| Type `incog` | **1** row: `action:incognito` |
| Enter | Palette closes; `settingsGet().incognito` **false → true** |
| Ctrl+K, type `settings`, Enter | Palette closes; route becomes `#/settings` |
| Ctrl+K, Escape | Palette closes without running anything |
| Ctrl+K, type first four letters of a shelf title | Shelf has **7** titles; **1** row `manga:236`; clicking it closes the palette and routes to `#/manga/236` |
| Incognito restored | A third palette run with `turn off incognito` set the flag back to **false** |

Actions available: Collapse/Expand sidebar (Ctrl+B equivalent), Turn on/off incognito, Open engine
data folder. The "check for updates" action from the SRS cannot be offered yet: no update-check IPC
exists (the Updates screen is still a designed empty state), so the palette opens the Updates screen
through the normal screen row instead of pretending to start a check.

## Implementation notes

- `src/renderer/src/lib/commandPalette.ts` is DOM-free: `buildCommands()` orders screens → actions →
  titles and `filterCommands()` requires every query term, scores label prefixes above substrings
  and keeps build order for ties.
- `src/renderer/src/components/CommandPalette.tsx` owns the Ctrl+K listener, the input and the
  `role="listbox"` rows; arrows move the selection, Enter runs it, Esc closes. It is mounted once in
  `App.tsx` inside the engine gate, so it is available on every screen without touching `AppLayout`.
- Shelf titles load on each opening through the existing `libraryList()` bridge; a failed read just
  leaves the titles out.
- Tests: `commandPalette.test.ts` 5 passed (build order, state-dependent action labels, empty-query
  limit, screen/action/manga matching, multi-term matching and tie order).

## Gates

eslint 0 on the four new/touched source files; typecheck clean apart from the pre-existing foreign
`features/reader/ReaderSettingsPanel.tsx` TS6133; `npm run build` green in 3.97 s.
