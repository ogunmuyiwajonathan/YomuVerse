# Stages

## Active
- Stage: FR-SET-03 shortcuts editor + hybrid tours (orchestrator ses_manga_tour)
- Goal: A1 done (`6fbc690`); A2 Shortcuts board + splash 30s done (`1d2772d`); next B1 docs → B2–B5 hybrid tours (custom engine, no driver.js).
- Files in play: A1+A2 committed (`shortcuts.ts`, `settings.ts`, ShortcutsSettingsBoard, SettingsScreen, splash.ts). Next: `info/YomuVerse-SRS.md`, `info/STAGES.md` for FR-UI-09/FR-RDR-50 hybrid tour wording, then `tour/` engine.
- Evidence: `npx tsc --noEmit -p tsconfig.web.json` → 0; `npx vitest run splash.test.ts ShortcutsSettingsBoard.test.tsx shortcuts.test.ts` → 41/41; eslint on touched files exit 0. Commits `6fbc690`, `1d2772d`.
- Next step: claim B1 paths; rewrite FR-UI-09/FR-RDR-50 acceptance for two hybrid tours.
- Blockers: Free-quota killed coder subagents — A2+splash implemented in-session. Reader/downloads stages owned by `ses_reader_dl_fixes` (see below).
- Last update: 2026-12-02

- Stage: Downloads paused rows + manga-page download state (other session)
- Goal: Pause all leaves the chapters on screen reading "Paused"; one Start/Pause toggle; the manga page shows Queued/Downloading/Downloaded per chapter; the "Read" status chip is gone.
- Files in play: `src/shared/download.ts`, `src/shared/chapterTools.ts`, `src/renderer/src/features/downloads/DownloadsScreen.tsx`, `downloadScope.ts`, `downloadScope.test.ts`, `DownloadStateIcon.tsx`, `src/renderer/src/features/details/DetailsScreen.tsx`, `src/shared/download.test.ts`, `src/shared/chapterTools.test.ts`
- Evidence: `npx tsc --noEmit -p tsconfig.web.json` → 0; `npx eslint` on all nine files → 0; `npx vitest run src/shared/download.test.ts src/shared/chapterTools.test.ts src/renderer/src/features/downloads src/renderer/src/features/details` → 66/66 (8 files); `npm run build` green. Live at 1280x719: two Overgeared chapters queued from the manga page read `Queued` with no download button (Read chips: 0); Downloads page `Pause all` → both rows stay `Paused` with `2 paused` in the counts and the engine queue at 0; `Start all` restores both; `Clear queue` leaves `382 not downloaded`, nothing deleted.
- Next step: committed with the sizes above; no follow-up needed.
- Blockers: None.
- Last update: 2026-12-02

- Stage: Reader + Downloads UX batch (ses_reader_dl_fixes)
- Goal: S1 chapter picker closes on outside click/Esc and opens at the current chapter (shipped `b2413f3`); S2 zoom remembered + stable per-title source key (shipped `9749936`); S3 200 ms auto-hide on down-scroll (shipped `ada4366`); S4 Details download button + kebab; S5 Downloads per-chapter kebab/right-click + Oldest/Newest.
- Files in play: `src/renderer/src/features/reader/Reader.tsx`, `src/shared/reader/{modes,zoom,autoHide}.ts` (+ tests) done; next `DetailsScreen.tsx`, `ChapterMenu.tsx`, `DownloadsScreen.tsx`, `downloadScope.ts`.
- Evidence: tsc web 0, eslint 0, `vitest run src/shared/reader` 167/167, build green, rows 0.163-0.165. Live CDP: picker centred on "Ch 197 Reading" (offset 0 px), Esc/outside-click close with focus restored; zoom 100->125 % survived library round-trip; mode saved as `2900023289777642714:228` and survived a stateless reopen; down-scroll hid the bar in 220/222 ms and up-scroll revealed it.
- Next step: S4 - stateful download button and real kebab actions on the Details page.
- Blockers: None.
- Last update: 2026-12-03

## History

| # | Stage | Status | Finished |
|---|-------|--------|----------|
| 1 | Downloads per-manga controls (scoped Start/Pause/Clear, cross-manga bleed fix) | done | 2026-12-02 |
| 2 | Recent right-click menu + live engine cover URLs | done | 2026-12-02 |
| 3 | Shortcut binding layer (FR-SET-03 A1) | done | 2026-12-02 |
| 4 | Shortcuts rebind board + splash long-wait 30s (FR-SET-03 A2) | done | 2026-12-02 |

## Unresolved

- Pausing a chapter already in flight cannot stop the engine's current write; it reads "Paused" once dequeued.
- `src/main/images/covers.ts` still carries two inert options from the abandoned cover-pinning slice.
