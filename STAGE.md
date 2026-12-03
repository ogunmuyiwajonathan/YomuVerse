# Stages

## Active
- Stage: FR-SET-03 shortcuts editor + hybrid tours (orchestrator ses_manga_tour)
- Goal: A1 `6fbc690`, A2+splash `1d2772d`, B1 docs `2d1dec4` done. Next B2 tour engine → B3 app tour → B4 reader tour → B5 gates (custom engine, no driver.js).
- Files in play: committed: shortcuts binding/board, splash 30s, hybrid FR-UI-09/FR-RDR-50 docs. Next: `src/renderer/src/features/tour/` (TourOverlay, steps.ts, host) + `data-tour` anchors + `settings.tours`.
- Evidence: tsc web 0; vitest 41/41 (A2/splash); B1 is docs-only (`2d1dec4`). Full suite earlier 1405+/1424.
- Next step: claim tour paths; build B2 generic overlay + settings.tours + single `tour/steps.ts`.
- Blockers: Free-quota killed coder subagents — implement in-session when it dies. Reader/downloads owned by `ses_reader_dl_fixes`. ROADMAP still has old two-part tour copy (not claimed).
- Last update: 2026-12-03

- Stage: Downloads paused rows + manga-page download state (other session)
- Goal: Pause all leaves the chapters on screen reading "Paused"; one Start/Pause toggle; the manga page shows Queued/Downloading/Downloaded per chapter; the "Read" status chip is gone.
- Files in play: `src/shared/download.ts`, `src/shared/chapterTools.ts`, `src/renderer/src/features/downloads/DownloadsScreen.tsx`, `downloadScope.ts`, `downloadScope.test.ts`, `DownloadStateIcon.tsx`, `src/renderer/src/features/details/DetailsScreen.tsx`, `src/shared/download.test.ts`, `src/shared/chapterTools.test.ts`
- Evidence: `npx tsc --noEmit -p tsconfig.web.json` → 0; `npx eslint` on all nine files → 0; `npx vitest run src/shared/download.test.ts src/shared/chapterTools.test.ts src/renderer/src/features/downloads src/renderer/src/features/details` → 66/66 (8 files); `npm run build` green. Live at 1280x719: two Overgeared chapters queued from the manga page read `Queued` with no download button (Read chips: 0); Downloads page `Pause all` → both rows stay `Paused` with `2 paused` in the counts and the engine queue at 0; `Start all` restores both; `Clear queue` leaves `382 not downloaded`, nothing deleted.
- Next step: committed with the sizes above; no follow-up needed.
- Blockers: None.
- Last update: 2026-12-02

- Stage: Reader + Downloads UX batch (ses_reader_dl_fixes)
- Goal: S1 chapter picker closes on outside click/Esc and opens at the current chapter (`b2413f3`); S2 zoom remembered + stable per-title source key (`9749936`); S3 200 ms auto-hide on down-scroll (`ada4366`); S4 stateful download control + real chapter kebab/right-click on Details (`d549ade`); S5 per-chapter kebab/right-click + Oldest/Newest on Downloads (`2857a3c`). All five shipped.
- Files in play: `src/renderer/src/features/reader/Reader.tsx`, `src/shared/reader/{modes,zoom,autoHide}.ts` (+ tests), `src/renderer/src/features/details/{DetailsScreen,ChapterMenu}.tsx` (ChapterMenu replaced by the shared `components/RowActionsMenu.tsx`), `src/renderer/src/features/downloads/{DownloadsScreen.tsx,downloadScope.ts}`.
- Evidence: tsc web 0, eslint 0, reader tests 167/167, targeted downloads/details tests 57/57 (6 files), build green, rows 0.163-0.169. Live CDP: picker centred on "Ch 197 Reading" (0 px) with Esc/outside-click close and focus return; zoom 100->125 % survived a library round-trip; mode key `2900023289777642714:228` survived a stateless reopen; down-scroll hid the bar in 220/222 ms and up-scroll revealed it; a download click gave the row a pause control while the engine queued it, kebab Pause/Resume/queue-first (453->0)/Remove+Undo/Delete (ConfirmDialog) all acted, right-click and Shift+F10 opened the same menu; Downloads sorted #0,#1 <-> #1,#0, its rows paused/resumed/fronted/removed with Undo, a stored chapter's Delete behind the confirmation, and the order now persists: `settings.json` held `"downloadsChapterOrder": "newest"` and a full restart opened the page on Newest first (left on Oldest). Probe chapters were dequeued and the downloader left STARTED.
- Next step: none — batch complete. Open question only: whether per-chapter pause should survive a restart (the registry is session state by design).
- Blockers: None.
- Last update: 2026-12-04

- Stage: Final Stage update behaviour docs (FR-ABOUT-05f–05s, docs only)
- Goal: the locked Final Stage records the whole update experience — floating icon, sidebar signals, anchored panel, launch What's-new card, Later/Skip, OS notification, offline gating, download policy (never self-restart), Settings rows and the extended store — with requirement IDs and acceptance boxes, and no code.
- Files in play: `info/STAGES.md` (Final Stage: SRS-ID line, task e, new "Update UI (task e in detail)" section with 13 groups, 3 constraints, 12 Done-when boxes), `info/YomuVerse-SRS.md` (FR-ABOUT-05f–05s rows, FR-ABOUT-05 pointer, Final Stage constraints paragraph, change-log 0.155), `info/ROADMAP.md` (Final Stage SRS-ID line, task e, constraints, index row, change-log 0.154), `info/PRD.md` (US-13a, §8 v1 row, change-log 0.3).
- Evidence: docs only — grep shows the new IDs and boxes in place; no source file touched, no repo/workflow/updater code created.
- Next step: commit the four docs with explicit paths and report the changed files and new IDs.
- Blockers: None.
- Last update: 2026-12-04

## History

| # | Stage | Status | Finished |
|---|-------|--------|----------|
| 1 | Downloads per-manga controls (scoped Start/Pause/Clear, cross-manga bleed fix) | done | 2026-12-02 |
| 2 | Recent right-click menu + live engine cover URLs | done | 2026-12-02 |
| 3 | Shortcut binding layer (FR-SET-03 A1) | done | 2026-12-02 |
| 4 | Shortcuts rebind board + splash long-wait 30s (FR-SET-03 A2) | done | 2026-12-02 |
| 5 | Hybrid two-tour docs FR-UI-09/FR-RDR-50 + splash 30s wording (B1) | done | 2026-12-03 |

## Unresolved

- Pausing a chapter already in flight cannot stop the engine's current write; it reads "Paused" once dequeued.
- `src/main/images/covers.ts` still carries two inert options from the abandoned cover-pinning slice.
