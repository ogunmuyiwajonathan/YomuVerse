# Stages

## Active

- Stage: Automatic showcase tours + in-memory demo mode + fake-fixture removal (FR-UI-09/FR-RDR-50) — done (2026-12-14)
- Goal: Tours are hands-off presentations (Next/Back/Skip tour, virtual cursor, full click shield, optional autoplay+pause) running on demo data at the IPC boundary; no fake Local source/Series Alpha/Beta in normal runs.
- Files in play: `src/main/demo/`, `src/main/ipc/index.ts`, `src/shared/{api,localSource}.ts`, `src/preload/index.ts`, `src/renderer/src/features/tour/*`, `src/renderer/src/app/AppRoutes.tsx`, `src/renderer/src/features/reader/{Reader,ReaderSettingsPanel}.tsx`.
- Evidence (2026-12-14): tsc web+node clean, eslint 0 errors, vitest tour/demo/local 58/58, build green. Live on clean profile `tour-auto` (deleted after): welcome→sidebar→extensions (demo install)→discover (demo search)→details (demo library)→download (finished) hands-off; shield click no-op; Back restores demo snapshots; autoplay to finish; settings byte-identical excl. tours keys; quit mid-tour resumes at same step; reader tour leaves saved reading settings unchanged; 125% — welcome in-window, Esc confirm, End tour exits demo. Demo chip restyled to quiet dark glass at owner's request.
- Next step: tick FR-UI-09/FR-RDR-50 acceptance boxes in info docs; then stage plan item 5.
- Blockers: none.
- Last update: 2026-12-14

**Remaining stage plan (Session 2, 2026-12-11) — in order, not reordered:**
1. Priority A leftovers (FR-DATA-*, FR-DL-08/09, FR-BRW-06/10, FR-DET-12): verify each built item, finish what is open (global-search duplicate detection, backup scheduler), no new FR-BAK series.
2. Library polish (FR-LIB-16/08, unread badges, Continue reading row, private mode): verify and close.
3. QoL (FR-SET-11 done, FR-DATA-16 done, FR-CMD-01/02/04 done, FR-SET-10 done): finish the accent picker (FR-SET-01).
4. Tours/palette/update-UI session leftovers: only if unclaimed (currently uncommitted WIP in the tree, so left alone).
5. Background engine and splash stage (FR-NAV-14 area).
6. Tours finalization (FR-UI-09, FR-RDR-50) — app and reader tours end to end in a test profile.
7. Pre-push hardening (security/history scan, content safety, repo readiness, NSIS installer install/run/uninstall test) → **GATE 1** (owner approves the pre-push report).
8. Final Stage: GitHub release + auto-updater (electron-updater, GitHub provider, workflow on v* tags) → **GATE 2** (owner confirms version + release notes before the tag).

**Progress (2026-12-11):** items 1–3 verified complete for the built scope (Priority A, library polish, QoL incl. the accent picker `85207f2`); item 4 left to the sessions that own the uncommitted tour/update WIP; item 5 checked (tray close-to-hide already exists in `tray.ts`, the rest is installer-bound); item 6 needs the tour session's work first. Item 7: version 0.1.0 + CHANGELOG (`27167cf`), secrets scan clean at HEAD and in history file names (deep blob scan unverified), NSIS installer built and tested end to end: silent per-user install (exit 0, no elevation), installed app ran from `%LOCALAPPDATA%\\Programs\\YomuVerse` on an isolated profile, silent uninstall (exit 0), and `Documents\\yomuverse` (settings timestamp, db size, data-location pointer) was byte-for-byte untouched. Installer builds need `--config.npmRebuild=false` (or Visual Studio Build Tools) because `better-sqlite3` is already compiled for Electron. Still open before GATE 1: README/LICENSE/CONTRIBUTING are another session's uncommitted files, 141 MB of tracked screenshots and reference boards with real covers, and the pre-push report itself.
- Stage: Details latest-chapter "New" marker (FR-DET-11) — done (2026-12-12)
- Goal: Mangazone-style red New pill on the latest unread chapter in the manga details list (owner, 2026-12-12, alongside the Updates latest-per-title fix).
- Files in play: `src/renderer/src/features/details/DetailsScreen.tsx`, `src/shared/updatesFeed.ts` (+ test), `info/YomuVerse-SRS.md`, `info/STAGES.md`.
- Evidence (2026-12-12): shared `latestChapterOf` (chapter number first, then upload date, then id) now drives both `unreadUpdates` and the details pill, so the two surfaces can never disagree about which chapter is latest; the pill renders only while that chapter is unread. Live read-only on the normal app: Murim Login details shows the pill on Ch 257 and none on Ch 256 (`murim-257.png`). Gates: tsc web clean, eslint clean, updatesFeed + details vitest green, build green.
- Next step: stage plan item 5 (background engine/splash) unless item 4 leftovers get claimed; tour showcase-vs-hybrid decision still pending owner.
- Blockers: none.
- Last update: 2026-12-12

- Stage: Library polish verified (FR-LIB-08/16, unread badges, Continue reading, private mode) + reader bookmark checked — done (2026-12-11)
- Goal: Verify and close remaining stage plan item 2; confirm the bookmark icon works and record what it does.
- Files in play: verification only, no code changes. `src/renderer/src/features/library/*`, `src/renderer/src/features/reader/Reader.tsx` (bookmark), `src/shared/library*.ts`, `src/shared/readButton.ts`.
- Evidence (2026-12-11, built app, profile tour-s11, real mouse clicks): Library sort menu lists Title, Last read, Latest chapter, Unread count, Date added (plus manual My order); filter chips All/Unread/Completed/Favourites/Downloaded present; unread badge shows 99+ on the ACGN library title. Continue reading rail appears after a non-incognito reader visit ("Continue reading, 1 title — Ch 1 · 1/11 — Just now", `library-continue-rail`). Incognito: toolbar toggle flips the persisted flag (settings round-trip true→false) and the reader chrome shows the INCOGNITO pill while on. **Reader bookmark icon** (`data-testid="reader-bookmark"`, top bar): outline Bookmark = chapter not bookmarked, accent BookmarkCheck = bookmarked; a real click set the engine flag (`readerBookmarkState` true), it persisted across reader reopen, and toggling off restored false; the details chapter list shows a "Bookmark" chip on bookmarked chapters (after reload — the cached details query can lag one visit). The same glyph on Add-to-library/SourceBookmark means add/remove-from-library (verified in the tour pass). Suites: features/library + shared library/readButton/continue tests green (final gate run below in commit). All FR-LIB-08/16 STAGES boxes were already checked with evidence; nothing needed fixing.
- Next step: QoL item 3 is done (accent picker 85207f2); next is stage plan item 5 (background engine/splash) unless item 4 leftovers get claimed.
- Blockers: none.
- Last update: 2026-12-11

- Stage: Library Bookmarked row (FR-LIB-17) — done (2026-12-11)
- Goal: Bookmarked chapters (reader bookmark button) visible in the Library, one card per chapter, click jumps back into the reader at that chapter.
- Files in play: `src/main/engine/client.ts` (bookmarkedChapters query), `src/main/ipc/index.ts`, `src/shared/{api,library}.ts`, `src/shared/libraryBookmarks.ts` (+ test), `src/preload/index.ts`, `src/renderer/src/features/library/{BookmarksRow,LibraryScreen}.tsx`, `src/renderer/src/features/reader/Reader.tsx` (query invalidation on toggle), `info/YomuVerse-SRS.md`, `info/STAGES.md`.
- Evidence (2026-12-11, built app, profile tour-s11): no Bookmarked row before bookmarking; reader bookmark ON → row appears under Continue reading without reload (invalidation fix) listing Series Alpha · Chapter 1; card click reopened `#/read/97?chapter=737`; toggle-off cleanup verified via API. Two live bugs found and fixed: the query's `inLibrary` filter hid bookmarks on unshelved titles (filter dropped — a bookmark is an explicit save), and the row/details chip stayed stale after toggling in the reader (toggle now invalidates `['library','bookmarked']` + `['details', mangaId]`). One engine query returns all bookmarks (`chapters` filter `isBookmarked`), no per-title fan-out.
- Next step: Reddit post refresh (info/Reddit post.md), then remaining plan item 3 (QoL accent picker FR-SET-01).
- Blockers: none.
- Last update: 2026-12-11

- Stage: Priority A leftovers verified and finished (FR-DATA-08/13, FR-BRW-06, FR-DL-08) — done (2026-12-11)
- Goal: Verify each built Priority-A item and finish what was open (global-search duplicate detection, backup scheduler), per remaining stage plan item 1. No new FR-BAK series.
- Files in play: `src/main/data/backupScheduler.ts`, `src/main/index.ts`, `src/main/ipc/index.ts` (scheduler wiring/status), `src/renderer/src/features/storage/StorageScreen.tsx`, `src/renderer/src/features/browse/globalSearch.ts` (+ test), `info/STAGES.md`.
- Evidence (2026-12-11): targeted suites green (backup, backupScheduler, storage, globalSearch, migrate, localSource, download, downloadPick — 98 tests). FR-DL-08 live in the built app: seeded `localSourceDir` → auto-scan on start indexed Series Alpha/Beta under the Local source, title opened details and the reader, Rescan picked up a newly added Series Gamma. Two gaps found and fixed: (1) global search passed duplicate rows through untouched — `dedupeMangas` (first id wins, per source group) + tests; the same title from different sources stays, by design. (2) StorageScreen never loaded backup history/scheduler status on mount (no mount effect at all) and the status IPC always passed `lastAutomatic: null` — mount load added and the IPC now computes the newest automatic record; the scheduler deliberately does not start in test profiles (main guard), so its armed tick is covered by unit tests. STAGES boxes for FR-DL-08 and FR-DATA-08 ticked with evidence; FR-BRW-06/10, FR-DET-12, FR-DL-09, FR-DATA-01..07/09..16 were already built and checked in STAGES (re-verified by their suites above).
- Next step: Library polish (remaining plan item 2).
- Blockers: none.
- Last update: 2026-12-11

- Stage: Bookmarked row polish — right-click remove + latest-first (FR-LIB-17) — done (2026-12-12)
- Goal: Right-click a Bookmarked card in the Library to remove its bookmark from a pane, and order the row newest-bookmarked first (owner, 2026-12-11).
- Files in play: `src/renderer/src/features/library/BookmarksRow.tsx` (ItemContextMenu pane, keyboard ContextMenu/Shift+F10), `src/shared/libraryBookmarks.ts` (recency order), `src/shared/library.ts` (`lastReadAt`), `src/main/engine/client.ts` (epoch field through), `src/renderer/src/features/library/LibraryScreen.tsx` (row also above the empty state), `src/renderer/src/features/reader/Reader.tsx` + `src/shared/reader/chapterNav.ts` (download-check button from the same session), `info/{STAGES.md,YomuVerse-SRS.md}`.
- Evidence (2026-12-12, built app, profile tour-bm2): recency order live — Beta (read later) led the row; right-click opened the shared pane ("Remove bookmark", screenshot bookmarks-menu-live6.png), clicking it removed Alpha’s card and the engine flag (api-final lists only Beta); row also verified above the empty-library state after the branch fix. Two bugs found live and fixed: engine `lastReadAt` is an epoch-seconds LongString (`"0"` = never read), so Date.parse sent every real stamp to -Infinity — numeric-epoch parsing added with tests; and the empty-library branch hid the row entirely. Gates: tsc web clean, eslint 0 errors, vitest libraryBookmarks + related suites green, build green. Test profiles and local-source fixture deleted after verification (storage, per owner).
- Next step: nothing open here. Tour showcase-only simplification is proposed and awaiting the owner's go-ahead (no code change until then).
- Blockers: none.
- Last update: 2026-12-12

- Stage: Updates latest-per-title fix (FR-UPD-03/09) + seed repo trim — done (2026-12-12)
- Goal: Reading a title's latest new chapter clears it from Updates (no older chapter resurfaces), and first-run setup seeds only recommended repos that actually load.
- Evidence (2026-12-12): `unreadUpdates` now crowns by chapter number first (upload date, then id, only break ties) so a re-uploaded or undated past chapter cannot head the feed; the row carries `unreadTotal` rendered as a "+N more unread" hint. Tests cover the re-upload crown, read-latest-clears-title, and unreadTotal; gates green (tsc, eslint, updatesFeed suites, build). Seed list trimmed 6→3 after HEAD checks (copymanga-copy20 and Kareadita returned 404; cursed-manga-repo dropped per keep-only-3): Keiyoushi, Yuzono manga-repo, Suwayomi tachiyomi-extension — all 200.
- Next step: QoL accent picker (remaining plan item 3) unless owner redirects. Tour showcase-only simplification still pending owner decision.
- Blockers: none.
- Last update: 2026-12-12

- Stage: First-run tours — app tour shipped, reader tour deferred (FR-UI-09, FR-RDR-50) — done (2026-12-09)
- Goal: A first-run app tour after the wizard that is interactive, skippable at every step, resumable after a quit, and replayable from About — over an overlay that can never render blank. The reader tour is built (its step list and `data-tour` anchors exist) but is switched off by owner decision (2026-12-09), so opening a chapter never interrupts reading.
- Files in play: `src/renderer/src/features/tour/{steps,tourstore,actionBridge,touroverlay,AppTourHost,TourGhostCursor,TourReplayCard}.ts(x)` (+ tests), `src/renderer/src/store/settings.ts`, `src/shared/settings.ts` (+ test), `src/renderer/src/app/AppLayout.tsx`, `src/renderer/src/components/Sidebar.tsx` (`RAIL_TOUR_ANCHORS`), `src/renderer/src/index.css` (tour keyframes), `src/renderer/src/features/about/AboutScreen.tsx`, `src/renderer/src/features/{library,browse,extensions}/*Screen.tsx` (anchors), `src/renderer/src/features/reader/Reader.tsx` (slice 4), `info/STAGES.md` (copy pass, slice 4).
- Evidence (built app, 2026-12-08): slice 1 — 5 steps, host navigates then waits 2 s, resume after relaunch, 10/10 cold launches showed the tour, a removed anchor skipped its step at exactly 2 s (`[tour] anchor "browse-kinds" did not mount within 2000ms — skipping step 4`), End tour wrote `tours.app=true`. Slices 2–3 — the overlay is one `tour-scrim` layer carrying the 60 % dim AND a 3 px backdrop blur with a single `clip-path: path(...)` that cuts the target out, so the target is the sharpest thing on screen (the old full-screen blur layer had no hole and blurred the target); the cut-out uses a fixed outer rectangle far outside the window so a resize can never animate uncovered bands; rings are inset 3 px inside the hole and glow/pulse only while an action waits; the tour is now welcome + 12 anchored stops + finish, each stop on its own route with its own rail/`data-tour` anchor and a ghost-cursor demo; a rail click step (`open-discover`) completes when the route arrives; About gained the always-available "Guided tour / Replay tour" card. Walk on profile `tour-s11` (port 9345): every stop reached, `scrimFlush: true` at all of them including a live resize to 1002x690, ghost cursor visible on each stop and unmounted by ~1 s, reduced motion removes the ghost and the morph, finish card re-centres at 700x720 without clipping, Esc opens the confirm (focus `tour-keep-going`, second Esc closes), replay from About reopens at welcome. Mid-morph frames show the hole moving with no blurred target; frame deltas 17 ms (~58 fps) with the blur on. Gates: `vitest` features/tour + shared/settings **5 files / 60 tests passed**, `tsc -p tsconfig.web.json` clean for these files, `eslint` 0 errors (3 pre-existing `react-refresh` warnings in `touroverlay.tsx`), `npm run build` green. Reader tour deferred (owner, 2026-12-09): the five reader anchors stay in the DOM and the step list stays in `steps.ts`, but nothing starts it — verified in the built app on `#/dev/reader-fixture` (profile `tour-s11`, port 9346): the bar and all four `data-tour` anchors render, and `tour-overlay` stayed absent for 8 s after the chapter was ready. Before the deferral the same route started the tour and walked all 5 stops with no card/target overlap (`reader-tour-1..5.png`).
- Evidence (2026-12-11, hybrid C): app tour extended to seven steps (rail → repo pane → install a source → your sources → pick a title → add to library → download a chapter) and converted to hybrid: Next always works on every step, and doing the real action completes early with the success beat. Live deadlocks found and fixed in the built app: clicks inside the hole were swallowed by the full-window scrim (blocker rebuilt from the empty space outside the holes), the repo-add confirmation dialog sat under the overlay (tour now yields to app dialogs), a step waiting for a title page blocked the page (steps aside until its anchor mounts), the route effect bounced back from Browse during the success beat, the card covered also-hole targets (placement now avoids the union of all holes), and Discover opens on the Catalogue tab so step 4 anchors the Sources tab. Verified with real mouse clicks on profile tour-s11: repo add through its confirmation dialog, extension install, Sources tab + picker + real source pick, title click to `/manga/:id`, and Next through all seven steps to the finish card. Steps 6–7 bonus clicks verified later the same day with the ACGN source (details page loaded with 137 chapter buttons; real-mouse Add-to-library and chapter-download clicks completed both steps to the finish card, toasts "Added to library" + "Queued for download" visible in details-8-finish.png) after 3asq/AeroToon timed out from this machine. Gates: tsc clean, eslint 0 errors, 78 vitest green, build green. Prior 2026-12-08/09 evidence below still stands for overlay/host behaviour (blur removal and the 12-step list there are superseded by the 2026-12-10/11 passes).
- Next step: nothing open. The reader tour stays off; re-enabling it is mounting `ReaderTourHost` in `Reader.tsx` (the step list in `steps.ts` and the five `data-tour` anchors are already there), plus the copy pass and the 100 % / 125 % screenshot set for it.
- Blockers: none — reader tour deferred by the owner (2026-12-09), not blocked.
- Last update: 2026-12-11

- Stage: Throwaway test profiles (Stage 7.4) — core done, three Settings actions open
- Goal: Walk the first-run wizard and the tours from a genuinely empty slate without touching the real library, then delete the profile in one command. Done when every folder, lock and port belongs to the profile, the window says so, and the three test-profile-only Settings actions exist.
- Files in play: `src/main/profile.ts` (+ test), `src/main/data/dataLocation.ts` (+ test), `src/main/index.ts`, `src/main/tray.ts`, `src/main/ipc/index.ts`, `src/main/data/service.ts`, `src/preload/index.ts`, `src/shared/api.ts`, `src/renderer/src/components/TestProfileBadge.tsx`, `src/renderer/src/App.tsx`, `scripts/profile.mjs`, `package.json`, `info/{TEST-PROFILES.md,STAGES.md,README.md}`.
- Evidence: `--profile=<name>` / `YOMUVERSE_PROFILE`, name `/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/`, `app.setPath('userData', profile.userData)` **before** the single-instance lock; every Data-folder read goes through `resolveAppDataDir` with the profile root as boundary (a pointer outside it is ignored, never followed); `switchDataDir` refuses targets outside the profile; backup + update schedulers and the login-item write are skipped; engine rootDir and free port are per profile. Live on the built app: log `[main] test profile "wizard" -> C:\Users\User\AppData\Local\Temp\yomuverse-profiles\wizard`, `sqlite ready: …\wizard\userData\yomuverse.db schema v7`; badge "TEST PROFILE: wizard" bottom-centre (161x26 at 559,686, rgb(255,198,92)); `setup-info` dataDir `…\wizard\userData`; the first-run wizard rendered with empty localStorage; the real `%APPDATA%\YomuVerse` newest write stayed 9:29:38 while the profile launched at 9:53; `profile:list` → `wizard 8.2 MB`; `profile:reset wizard --yes` while running refused with the still-running sentence and deleted nothing, then after quitting freed 8.2 MB and `profile:list` printed `No test profiles.` Gates: profile + dataLocation vitest **25/25**, eslint 0, `tsc -p tsconfig.node.json` clean apart from 2 pre-existing TS6133 errors in the foreign, uncommitted `src/main/images/covers.ts` (not mine, untouched). Docs: `info/TEST-PROFILES.md` (PowerShell commands + what is isolated), STAGES.md Stage 7.4 + status board + Stage 7.5 prerequisite rewritten to run on a 7.4 profile.
- Next step: commit this slice, then the owner walks the wizard in a profile (`npm run dev:profile -- wizard`) and the profile is deleted with `profile:reset`.
- Blockers: none.
- Last update: 2026-12-07

- Stage: Details read-row dim removed — done (2026-12-07)
- Goal: Read chapters in the manga details pane keep full contrast; the Unread filter and its count are how read state is told apart (owner: "i dont want that dim stop that").
- Files in play: `src/renderer/src/features/details/DetailsScreen.tsx`, `info/{STAGES.md,YomuVerse-SRS.md}`.
- Evidence: the row's `${read ? 'opacity-60' : ''}` class and its `read` destructure removed (nothing else used it); live on the built app, `#/manga/242` rendered 433 chapter rows, **every row opacity 1** and title colour rgb(255,255,255), with no opacity token left in the class string. SRS FR-DET-11 and Stage 3 item C + its acceptance box now state "never dimmed (owner 2026-12-07)", changelog 0.170. Commits `6058bc5` + `ced371e` (the second fixes the `RailFeelPanel` import left behind by the rail move, so HEAD builds). Gates: eslint 0, `tsc -p tsconfig.web.json` 0, details vitest 3 files / 17 tests.
- Next step: none.
- Blockers: none.
- Last update: 2026-12-07

- Stage: Continue reading grab-and-drag (shared rail hook) — done (2026-12-07)
- Goal: The Library's Continue reading strip behaves like every Discover rail — mouse grab with 1:1 drag, glide, a snap onto the nearest card, a focused keyboard step — while a plain click still opens the saved chapter. Done when one hook serves both strips, so the feel can never drift apart again.
- Files in play: `src/renderer/src/lib/{rail.ts,rail.test.ts,useRailDrag.ts}`, `src/renderer/src/features/discover/{DiscoverRail.tsx,DiscoverRail.test.tsx,RailFeelPanel.tsx}`, `src/renderer/src/features/library/{ContinueRow.tsx,ContinueRow.test.tsx}`, `info/STAGES.md`.
- Evidence: the drag, glide, snap, keyboard step and click suppression moved out of `DiscoverRail` into `lib/useRailDrag.ts` (`rail.ts` moved beside it, `strideOf` became the shared `railStride`); `DiscoverRail` and `ContinueRow` both destructure the hook (React Compiler rejects member access on a hook result). ContinueRow markup: `role="group"`, `tabindex="0"`, `aria-label="Continue reading, 5 titles"`, `cursor: grab`, `scroll-snap-type: x mandatory`, hidden scrollbar, `data-testid="library-continue-rail"`. Live on the built app (1280x720, `#/library`): rail 958 client / 1640 scroll, stride 330; grab at x=1203 and pull left → `scrollLeft` 0 → 260 with `data-dragging="true"` and card `pointer-events: none`; release → settles on 330 (exactly one card, max 682), `data-dragging="false"`, hash still `#/library`; a plain click on a card → `#/read/609?chapter=3762`; `ArrowRight` on the focused rail → 330 with a 2 px accent outline. Gates: `tsc -p tsconfig.web.json` 0 errors, eslint 0, rail + DiscoverRail + ContinueRow vitest 31 tests passed, `npm run build` exit 0. Not verified live: the Discover rail itself, because Discover renders no rows without engine data in this profile (its own suite still passes). Stage 7.5 now carries a "Pointer rails" line so the same drag is part of the pre-Ship E2E gate.
- Next step: nothing open in this slice. The remaining updater shell checks (Settings rows, Toast against the icon corner) and the Stage 7.5 suite are separate.
- Blockers: none.
- Last update: 2026-12-07

- Stage: Update UI against the mock updater (FR-ABOUT-05f–05s, FR-ABOUT-05k) — done (2026-12-07)
- Goal: Build the whole update experience before `electron-updater` exists, so the locked Final Stage only swaps the mock adapter for real events. UI built, live-verified in the fixture, mounted in the real shell (icon, panel, launch card, sidebar dot + version line, Tray & updates and Advanced rows), the icon enlarged to 56 px, and the panel now closes with the icon on Later.
- Files in play: `src/shared/updater/{types,policy,releaseNotes}.ts` (+ tests), `src/renderer/src/store/updater.ts` (+ test), `src/renderer/src/features/updater/{updateLayout,UpdateButton,UpdatePanel,LaunchCard,ReleaseNotes,UpdaterHost,UpdaterSettingsSection}.tsx`, `src/renderer/src/features/dev/DevUpdater.tsx`, `src/renderer/src/app/{AppRoutes,AppLayout}.tsx`, `src/renderer/src/components/Sidebar.tsx`, `src/renderer/src/features/settings/{SettingsScreen,AdvancedSettingsBoard,TraySettingsBoard}.tsx`, `info/{STAGES,YomuVerse-SRS}.md`.
- Evidence: commits `6eb0f74` (pure layer), `e7f4a05` (store + prefs), `bfaf821` (notes + icon), `e0b449a` (panel + card + layout + review fixes), `995eaf2` (dev fixture), `9907462` (shell mount), `e1782c9` (free x/y icon position). **56 px icon (owner request, 2026-12-05):** `ICON_SIZE = 56`, `ICON_GLYPH_SIZE = 26`, `ICON_RING_STROKE = 3` in `updateLayout.ts` are the only size numbers; the button publishes `--update-icon-size`/`--update-icon-glyph` and the ring, clamp and panel anchor all read `ICON_SIZE`. Live on the built app: circle 56x56 (computed radius rounded-full), glyph 26x26, ring `r=24`, `stroke-width=3`, `stroke-dasharray=150.796` (= 2π·24) and `dashoffset=87.46` at 42 %, skipped `opacity 0.6`, available pulsing, ready/error steady. Clamp with the 8 px margin and the top-bar/sidebar insets at 100 % (1282x721), 125 % (1283x722) and 150 % (1280x720, dpr 1.5): centre, top-left 272,66, top-right 1216,66, bottom-left 272,656, bottom-right 1216,656 — every edge exactly 8 px from the window and nothing clipped; panels 360 px wide, `inside: true` at every corner with a 12 px gap (e.g. bottom-right panel 844,139..1204,644 against the icon at 1216,656). Keyboard: Tab reaches the icon in 21 steps with `:focus-visible` true → `outline: solid 2px rgb(46,168,255)` offset 2 px, Enter opens the panel, Escape closes it and returns focus to the icon. **Later fix (owner report):** the panel's Later hid the icon but left the popover open; `later()` now also clears `panelOpen` and `shouldRenderPanel` requires `iconVisible(state)`, so the panel can never outlive its anchor. Proven live on `#/library` from clean prefs: icon appeared with `v0.0.1 · Update available`, panel opened, Later → icon `false`, panel `false`, `dismissedCount` 0→1; same on the fixture. Gates: updater vitest **9 files / 216 tests passed**, eslint 0, `tsc -p tsconfig.web.json` 0 errors, `npm run build` exit 0.
- Next step: the remaining shell checks are the Settings-side rows (three switches, Check, restart warning, skipped-version reset, Reset icon position, channel) and the `Toast` host (`right-4 bottom-4 z-50`) against the icon's default corner (`z-40`). The Final Stage then swaps the mock adapter for `electron-updater` events; nothing in the UI changes.
- Blockers: none.
- Last update: 2026-12-07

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

- Stage: Stage 5 closeout — smart downloads + data saver (FR-DL-09, FR-SET-11)
- Goal: Both shipped and verified, with the acceptance boxes ticked.
- Files in play: `src/main/downloads/smart.ts` (+ test), `src/main/engine/client.ts` (+ test), `src/shared/settings.ts` (+ test), `src/renderer/src/features/settings/DownloadsSettingsBoard.tsx`, `src/main/index.ts`, `info/STAGES.md`.
- Evidence: FR-DL-09 `17ac1fb`, `243671a`, `2403cdd` (live: opening a chapter with next-N=1 queued the following unread chapter; cap refusal toast; auto-delete confirm); FR-SET-11 `c25694b` (toggle persisted live; engine parallelism forced to 1 at launch). Gates: full suite 1753 passed, tsc web 0, eslint 0 (only the pre-existing `covers.ts` node errors from another session).
- Next step: Stage 7 items (AMOLED FR-SET-10, storage manager FR-DATA-16, full backup FR-DATA-14, Mihon import FR-DATA-15) or the Final Stage.
- Blockers: None.
- Last update: 2026-12-07

- Stage: Stage 7 pass 1 — theme, storage manager, backup sheet, backup import (FR-SET-10, FR-DATA-16, FR-DATA-14, FR-DATA-15)
- Goal: AMOLED palette applied at runtime; per-title download sizes with a delete-read flow; a backup confirm sheet; Mihon/Tachiyomi import with a local read-only preview.
- Files in play: `src/renderer/src/lib/theme.ts` (+ test), `src/renderer/src/index.css`, `src/renderer/src/store/settings.ts`, `src/renderer/src/App.tsx`, `AppearanceSettingsBoard.tsx`, `src/main/data/storage.ts` (+ test), `src/main/data/tachibk.ts` (+ test), `src/main/ipc/index.ts`, `src/preload/index.ts`, `src/shared/api.ts`, `StorageScreen.tsx`, `src/shared/settings.ts` (+ test).
- Evidence: AMOLED `c3f4aad` (data-theme='amoled' → --color-bg #000, survives a reload, Dark restores #050b1f); storage manager `ed88c13` (6 titles biggest first, 3.6 GB top row, dialog "340 read chapters across 1 title, about 3.6 GB", cancelled); backup sheet `8c0fe37` (scope text + Cancel/Create backup, cancelled); Mihon/Tachiyomi import `1ec515c` (container verified gzip+protobuf against a real engine backup; local preview parser 3/3; import button live in the built app; the native file dialog keeps the end-to-end import unverified without a human). Full suite 1791 passed at the AMOLED commit; later slices re-ran their targeted tests (storage 8/8, tachibk 3/3) with web tsc 0 and eslint 0. The full suite now fails only in another session's in-flight `touroverlay.test.tsx` (14 tests) and node tsc only in its `covers.ts`.
- Next step: Stage 7's planned additions are all built. The Final Stage (GitHub release + electron-updater) stays locked until the owner says "pushing to GitHub"; the palette/import click-throughs that need a native dialog or OS input are the only open verification.
- Blockers: include-downloads in backups needs a streaming zip writer.
- Last update: 2026-12-10

- Stage: Engine performance baseline (mission: own the engine)
- Goal: Measure first, then optimize only what the numbers justify.
- Files in play: `scripts/bench-engine.mjs`, `src/main/engine/orphans.ts`, `src/main/engine/runtime.ts` (+ test), local-only `docs/engine-perf.md`.
- Evidence: baseline in `docs/engine-perf.md` (cold start 28-34 s, idle 489 MB flat, `chapterList` p95 166-310 ms, `sources`/`library` p95 ~50-95 ms, cached cover 16.5 ms, 0 real restarts, java leak 0). Orphan-JVM cleanup `5d4783e`, read coalescing `21b7de7`, TTL read cache `e0947d4`, heartbeat watchdog `9033315`, partial-file cleanup `ee936e4` (runtime 5/5, client 60/60, watchdog 3/3, storage 10/10); bench metric fixed to count distinct engine ports.
- Next step: remaining guards from the mission (memory load-shedding, auto-tune) or the next stage.
- Blockers: the engine's internals are a pinned third-party JVM jar (SYS-14/D-26) we do not build.
- Last update: 2026-12-11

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
