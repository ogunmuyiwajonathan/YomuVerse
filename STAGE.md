# Stages

## Active
- Stage: FR-SET-03 shortcuts editor + hybrid tours (orchestrator ses_manga_tour)
- Goal: A1 done; A2 Shortcuts board (rebind/conflict/reset) → B1 docs → B2–B5 hybrid tours (custom engine, no driver.js).
- Files in play: A1 committed in `6fbc690` (`shortcuts.ts`, `settings.ts`, AppLayout, CommandPalette, AppShortcutOverlay, Sidebar). Next: new Shortcuts settings board component + settings screen route.
- Evidence: `npx tsc --noEmit -p tsconfig.web.json` → 0; `npx vitest run shortcuts.test.ts appKeys.test.ts` → 19/19 pass; full suite earlier 1424 pass. Commit `6fbc690` excludes foreign `novelPluginLanguages` hunks.
- Next step: claim A2 paths; dispatch coder for shortcuts board UI consuming `resolveShortcuts` / `setShortcut` / `resetShortcuts` / `findConflict`.
- Blockers: None. Parallel session still owns downloads paused-rows stage (see below).
- Last update: 2026-12-02

- Stage: Downloads paused rows + manga-page download state (other session)
- Goal: Pause all leaves the chapters on screen reading "Paused"; one Start/Pause toggle; the manga page shows Queued/Downloading/Downloaded per chapter; the "Read" status chip is gone.
- Files in play: `src/shared/download.ts`, `src/renderer/src/features/downloads/DownloadsScreen.tsx`, `downloadScope.ts`, `downloadScope.test.ts`, `DownloadStateIcon.tsx`, `src/renderer/src/features/details/DetailsScreen.tsx`, `src/shared/download.test.ts`
- Evidence: `npx tsc --noEmit -p tsconfig.web.json` → FAIL before repair (NO_PICKED, setSelecting, setPicked undefined); re-run by tour session on 2026-12-02 after A1 → exit 0 (repair may have landed; confirm with owner).
- Next step: owner confirms whether tagged-selection repair + UI goal are done.
- Blockers: None.
- Last update: 2026-12-02

## History

| # | Stage | Status | Finished |
|---|-------|--------|----------|
| 1 | Downloads per-manga controls (scoped Start/Pause/Clear, cross-manga bleed fix) | done | 2026-12-02 |
| 2 | Recent right-click menu + live engine cover URLs | done | 2026-12-02 |
| 3 | Shortcut binding layer (FR-SET-03 A1) | done | 2026-12-02 |

## Unresolved

- Pausing a chapter already in flight cannot stop the engine's current write; it reads "Paused" once dequeued.
- `src/main/images/covers.ts` still carries two inert options from the abandoned cover-pinning slice.
