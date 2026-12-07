# Stages

## Active
- Stage: Update UI against the mock updater (FR-ABOUT-05f–05s, FR-ABOUT-05k)
- Goal: Build the whole update experience before `electron-updater` exists, so the locked Final Stage only swaps the mock adapter for real events. UI built, live-verified in the fixture, and now mounted in the real shell (icon, panel, launch card, sidebar dot + version line, Tray & updates and Advanced rows).
- Files in play: `src/shared/updater/{types,policy,releaseNotes}.ts` (+ tests), `src/renderer/src/store/updater.ts` (+ test), `src/renderer/src/features/updater/{updateLayout,UpdateButton,UpdatePanel,LaunchCard,ReleaseNotes,UpdaterHost,UpdaterSettingsSection}.tsx`, `src/renderer/src/features/dev/DevUpdater.tsx`, `src/renderer/src/app/{AppRoutes,AppLayout}.tsx`, `src/renderer/src/components/Sidebar.tsx`, `src/renderer/src/features/settings/{SettingsScreen,AdvancedSettingsBoard,TraySettingsBoard}.tsx`.
- Evidence: commits `6eb0f74` (pure layer, 101 tests), `e7f4a05` (store + prefs, 44 tests), `bfaf821` (notes + icon), `e0b449a` (panel + card + layout + review fixes), `995eaf2` (dev fixture + `/dev/updater-fixture`). Gates before the mount: `npx vitest run src/shared/updater src/renderer/src/store/updater.test.ts src/renderer/src/features/updater` → **9 files / 220 tests passed**; eslint 0 on every updater file plus `DevUpdater`/`AppRoutes`. Live on the built app (CDP 9408, viewport 1280x719): idle shows nothing; available shows a pulsing 40px icon; panel opens 12px from the icon on its far side, clamped, focus on Download, Escape closes it and focus returns to the icon; downloading shows the ring (dashoffset 65.6 of 113.1 at 42%), the bar (`aria-valuenow=42`, `42% — 33.6 MB of 80.1 MB`), Cancel, and closing the panel leaves the ring/dashoffset unchanged; ready reads "Ready to update" with `Restart to update` + `Later` only and the live line "Download complete — ready to restart."; error keeps the icon and the panel offers Retry with the message announced; skipped dims the icon and stops the pulse; offline shows no icon, panel or card; going back online re-checks silently (`phase: checking` with the release held, icon visible); launch card renders `fixed inset-0 z-[45] bg-black/60` + `aria-modal` dialog "YomuVerse 0.1.0 is available" with Close/Download/Later/Skip, focus inside, Escape closes it and the icon survives; post-update card reads "Updated to 0.1.0, here's what changed" / "You're now on v0.1.0." and stays closed. Real-mouse drag (CDP `Input.dispatchMouseEvent`): left edge → `iconSpot: left / 0.31` at x 0, bottom edge → `bottom / 0.08` with `bottom == viewport height`, and the trailing click did not open the panel. Mount slice: eslint 0 on the six touched/added shell files; `tsc` reports no error in any of them (the only remaining updater errors are in the peer's mid-migration test files); the live shell check is still to run.
- Next step: live-verify the mounted shell — sidebar dot on Settings + `v0.0.1 · Update available`, the Tray & updates section (three switches, Check, mirrored restart with the downloads warning, skipped-version reset, icon position reset, channel fact row), Advanced's Check + last checked with the placeholder hint gone, and the launch card firing ~2.5 s after the release arrives. Then look at `Toast` (`right-4 bottom-4 z-50`) against the icon's default corner (`z-40`).
- Blockers: none for the icon model. The free x/y rewrite (FR-ABOUT-05f) is committed (`e1782c9`) and live-verified on the built app via CDP: exact drop at centre (no snap, no settle), corner drops clamp to the 8px margin plus sidebar/top insets (bottom-right 1216,656 on 1280x720), resize keeps the fractions and re-clamps (472,372 at 1280x720 → 354,279 at 960x540 → back), position survives a full app restart from localStorage, a press opens the panel while a drag does not (Escape closes), the panel opens on the roomier side and flips clear of the window controls from centre/corner/top-right, and Settings > Tray & updates Reset returns {x:1,y:1} + the bottom-right default. Gates at commit: tsc web 0, eslint 0, updater vitest 212/212, full `npm test` 175 files / 1727 passed, `npm run build` exit 0. The peer (`ses_updater_ui`) has since layered further WIP (ICON_STYLE_VARS/glyph refactor in `updateLayout.ts`/`UpdateButton.tsx`) which is theirs to commit.
- Last update: 2026-12-05

- Stage: Stage 5 addition A2 — local source folder (FR-DL-08)
- Goal: Point the engine's built-in Local source at one folder, index it, Rescan, auto-scan at launch. Built; engine behaviour verified, app click-through not yet.
- Files in play: `src/main/local/source.ts` (+ test), `src/shared/localSource.ts` (+ test), `src/shared/settings.ts`, `src/main/engine/client.ts`, `src/main/ipc/index.ts`, `src/preload/index.ts`, `src/shared/api.ts`, `src/renderer/src/features/settings/DownloadsSettingsBoard.tsx`, `src/main/index.ts`.
- Evidence: commit `2247d71` (12 files, +411). Probe against the real pinned jar: `setSettings { localSourcePath }` accepted, the Local source appeared (`eu.kanade.tachiyomi.source.local`, id 0), and a POPULAR fetch indexed Series A and Series B as manga ids 1 and 2 (temp engine, cleanly stopped, temp folder removed, probe file deleted). Gates: tsc web 0, eslint 0 on all files, full `npm test` **174 files / 1723 tests passed, 2 skipped** (green), local-source 8/8.
- Next step: FR-DL-09 smart downloads, then FR-SET-11 data saver; a live Settings→Browse→reader check for FR-DL-08 when the app is next run.
- Blockers: None. Note: `src/main/ipc/index.ts` had a stale 3-day claim (`ses_builder_langfilter`, inactive); coord.takeover does not exist in this build, so a board WARN was posted and only my hunks were committed.
- Last update: 2026-12-05

- Stage: Manga tour — PAUSED (B4/B5 cancelled by owner)
- Goal: B2 tour engine `f6ffc62` and B3 app tour host `175b470` (+ encoding fix `e1412d2`) shipped. B4 reader-host and B5 full gates cancelled — owner: "stop the manga tour for now".
- Files in play: `src/renderer/src/features/tour/` shipped (steps/tourstore/touroverlay, `settings.tours`, `data-tour` anchors, action bridge).
- Evidence: tsc 0, eslint 0, vitest 1461/1461 (B2); tsc 0, vitest tour 18/18 (B3). Claims released; board DONE posted.
- Next step: none — paused. Resume only if the owner reopens it.
- Blockers: Owner pause.
- Last update: 2026-12-04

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

## History

| # | Stage | Status | Finished |
|---|-------|--------|----------|
| 1 | Downloads per-manga controls (scoped Start/Pause/Clear, cross-manga bleed fix) | done | 2026-12-02 |
| 2 | Recent right-click menu + live engine cover URLs | done | 2026-12-02 |
| 3 | Shortcut binding layer (FR-SET-03 A1) | done | 2026-12-02 |
| 4 | Shortcuts rebind board + splash long-wait 30s (FR-SET-03 A2) | done | 2026-12-02 |
| 5 | Hybrid two-tour docs FR-UI-09/FR-RDR-50 + splash 30s wording (B1) | done | 2026-12-03 |
| 6 | Final Stage update behaviour docs FR-ABOUT-05f–05s (icon, panel, launch card, later/skip, notification, offline gating, download policy, store; docs only) | done | 2026-12-04 |
| 7 | Priority A1–A5 + library polish + QoL docs pass (SRS/STAGES/ROADMAP/PRD + BACKLOG reader-upgrades; `61c87f3`) | done | 2026-12-04 |
| 8 | Global search across all installed sources FR-BRW-06/10 (`8e40e40`) | done | 2026-12-05 |
| 9 | Migrate source with chapter-mapping preview FR-DET-12 (`50c1796`) | done | 2026-12-05 |
| 10 | Library latest-chapter sort FR-LIB-16 (`5bbb44d`) | done | 2026-12-05 |
| 11 | Incognito launch default FR-LIB-08 (`5501c46`) | done | 2026-12-05 |
| 12 | Palette action set FR-CMD-04 (`9cd2d30`) | done | 2026-12-05 |
| 13 | Local source folder FR-DL-08 (`2247d71`) | done (engine verified; app click-through pending) | 2026-12-05 |
| 14 | Update UI against the mock updater FR-ABOUT-05f–05s (`6eb0f74`, `e7f4a05`, `bfaf821`, `e0b449a`, `995eaf2`) | done (UI only; shell mount blocked) | 2026-12-05 |

## Unresolved

- The post-update launch card has two buttons with the same accessible name ("Close": the corner X and the primary); decide whether the X should hide in that variant or the primary should say something distinct.
- The floating update icon docks flush to the window edge (`spotToPixels` returns 0 for that axis); check it against the real title bar/window chrome when the icon is mounted in `AppLayout`.
- Pausing a chapter already in flight cannot stop the engine's current write; it reads "Paused" once dequeued.
- `src/main/images/covers.ts` still carries two inert options from the abandoned cover-pinning slice.
