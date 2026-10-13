# YomuVerse — ROADMAP

| | |
|---|---|
| **Version** | 0.1 (draft) |
| **Date** | 2026-10-12 |
| **Source of truth** | `info/YomuVerse-SRS.md` (requirement IDs below refer to it) |
| **Product context** | `info/PRD.md` |

How to use this file: build **one stage at a time**. Paste the **Shared prompt header** first, then the stage's prompt. A stage is finished only when every "Done when" line is true and OpenCode has reported the requirement IDs it covered, deviations, and any VERIFY findings.

---

## Overview

| Stage | Name | Outcome | MVP? |
|---|---|---|---|
| 0 | Foundation | App opens with the flat collapsible sidebar, design tokens, shared states, branding | Yes |
| 1 | Engine and storage | Bundled engine starts, first-launch wizard, folders, SQLite, GraphQL client | Yes |
| 2 | Discovery | Extensions, 18+ gate, Browse, Manga details and chapters, Community demo UI | Yes |
| 3 | Reader | Webtoon/paged reader with auto-scroll, scrubber, shortcuts, progress | Yes |
| 4 | Library | Library, favourites, categories, Recent, Incognito, bookmarks, Ctrl+K | Yes |
| 5 | Offline | Downloads screen, offline reading, `.cbz` drag-drop, cache controls | v1 |
| 6 | Updates | Update checker, Updates feed, notifications, tray, boss key, startup | v1 |
| 7 | Polish and data safety | Statistics, backup/restore, themes, rebindable shortcuts, About, settings | v1 |
| 8 | Ship | Installer, auto-update, public build variant, QA pass | v1 |
| 9 | Backend (later) | Sign-in, Trending, real likes/comments, sync | Later |

**MVP = Stages 0 to 4.** Stop after Stage 4 and use the app for real reading before continuing.

---

## Shared prompt header (paste at the top of every stage prompt)

```
PROJECT: YomuVerse, a Windows desktop manga reader (Electron + Vite + React 19 + TypeScript strict + Tailwind v4 + Zustand + Framer Motion) on top of a bundled Suwayomi-Server sidecar.

READ FIRST, in this order:
1. ./info/README.md
2. ./info/YomuVerse-SRS.md (requirement IDs listed in the stage are the contract; section 11 DESIGN OVERRIDES wins over any mockup)
3. ./info/PRD.md (context only)
4. ./info/ mockup boards for visual style and layout only

RULES:
- Implement only the requirement IDs listed for this stage. Do not start later stages.
- Mockups are style, not spec. Never render data the engine cannot supply (no ratings, view counts, trending, author bios).
- Items tagged VERIFY in the SRS must be confirmed against the real engine (docs, server.conf, GraphQL introspection) before use. Record results in docs/engine-api-notes.md. If reality differs from the SRS, stop and report instead of working around it silently.
- TypeScript strict, no `any`, no localStorage/sessionStorage, small files, feature folders as in SRS section 7, all persistence through the data layer.
- Navigation is a flat, collapsible sidebar (no "More" page). Never add an account/"Online" badge.
- Use placeholder art for demo/dev data. Never commit real manga covers or pages. Never commit seed-repos.json (keep it in .gitignore).
- Every screen needs loading, empty, error, and (where destructive) confirm states using the shared components.

WHEN FINISHED, REPORT:
- What was built, and the requirement IDs covered
- Deviations from the SRS and why
- VERIFY results
- Commands to run it, and the result of: typecheck, lint, build, and the "Done when" checks
```

---

## Stage 0 — Foundation

**Goal:** An empty but real app: correct shell, tokens, and plumbing everything else hangs on.

**SRS IDs:** FR-NAV-01, 02, 03, 05, 06, 07, 08; FR-UI-01, 02, 03; FR-SYS-06; SYS-07; SYS-10 (structure only); NFR-14; NFR-08; SRS 6.1 (tokens); SRS 8.4 (flags); SRS 7 (folder structure).

**Deliverables**
- Project scaffolded with electron-vite (`react-ts`), Tailwind v4, Zustand, Framer Motion, React Router (HashRouter), electron-builder config skeleton.
- `src/shared/config.ts` with `APP_NAME = "YomuVerse"`, `FEATURE_COMMUNITY = false`, `ADULT_DEFAULT = false`.
- Branding assets wired: window icon, sidebar logo, About-ready `logo-full.png`.
- Design tokens as Tailwind theme variables (colors, radius, typography), dark theme.
- Flat collapsible sidebar (expanded 240 px, collapsed 64 px with tooltips and badges), toggle button, Ctrl+B, persisted state.
- Routes with placeholder pages for every sidebar item.
- Shared components: skeleton, empty state, error state with Retry, confirm dialog, toast.
- Typed IPC bridge (`window.api`), contextIsolation on, nodeIntegration off, one test channel, native folder-picker channel.
- Data-layer folder skeleton (no SQLite yet).
- `.gitignore` includes `seed-repos.json`, `info/` stays tracked.

**Done when**
1. `npm run dev` opens a window titled YomuVerse with the logo and flat sidebar.
2. Sidebar collapses/expands with the button and Ctrl+B, remembers state after restart, and shows tooltips when collapsed.
3. Every sidebar route renders a placeholder inside the shared layout.
4. Shared components are demonstrated on a hidden `/dev/components` route.
5. `npm run build`, typecheck, and lint pass.

**Prompt**
```
STAGE 0 — Foundation.
Implement SRS IDs: FR-NAV-01,02,03,05,06,07,08; FR-UI-01,02,03; FR-SYS-06; SYS-07; SYS-10 (folder skeleton only); NFR-14; NFR-08.

Tasks:
1. Scaffold with electron-vite react-ts template. Add Tailwind v4 (@tailwindcss/vite), Zustand, Framer Motion, react-router (HashRouter), electron-builder.
2. Create src/shared/config.ts: APP_NAME="YomuVerse", FEATURE_COMMUNITY=false, ADULT_DEFAULT=false.
3. Put the logo assets from ./info (or ./resources) in resources/ and src/renderer/src/assets/. Use icon for the BrowserWindow.
4. Define design tokens (SRS 6.1) as Tailwind v4 theme variables. Dark theme only for now. Body text >= 14px.
5. Build the flat collapsible sidebar exactly per FR-NAV-01..03,05,06: items Library, Updates, Recent, Browse | Downloads, Extensions, Categories, Statistics, Data and storage | Settings, About. Show shortcut hints (Ctrl+1..6, Ctrl+,) in expanded mode. Badge slots for Updates and Downloads. App version at the bottom. Animate width with Framer Motion. Persist collapsed state through a settings store (in-memory + IPC stub for now).
6. Routes per SRS section 10 with placeholder pages; the reader route hides the sidebar.
7. Shared components: Skeleton, EmptyState, ErrorState (with Retry), ConfirmDialog, Toast system.
8. Preload: typed window.api with contextIsolation true, nodeIntegration false, sandbox on. Channels: app:getVersion, dialog:pickFolder.
9. Create folders per SRS section 7 (main/db, main/engine, main/ipc, main/services, renderer/features/*). Add .gitignore entries.
10. Add a hidden /dev/components route showing all shared components.

Verify with: npm run dev, npm run build, typecheck, lint.
```

---

## Stage 1 — Engine and storage

**Goal:** The bundled engine runs, the user completes first launch, and data has a safe home.

**SRS IDs:** SYS-01 to SYS-06, SYS-08, SYS-09; FR-ENG-02, 03; FR-SETUP-01 to 07; INT-01 to 04; DAT-01, 03, 04; FR-DATA-01, 02, 03, 04, 11, 12; SRS 5 (schema, settings.json, bootstrap pointer).

**Deliverables**
- **Spike first:** `docs/engine-api-notes.md` with every VERIFY item answered (repo config key, data/root directory option, downloads path, backup API, local source, NSFW flags, library-update trigger/status, cache ownership, JRE minimum).
- Engine bundled (JRE + jar) as `extraResources`; sidecar manager with health check, dynamic loopback port, crash restart (3 tries), orphan cleanup, clean shutdown.
- Typed GraphQL client generated from the engine schema; TanStack Query set up.
- SQLite (`better-sqlite3`, WAL) with `schema_version` migrations and the v1 schema from SRS 5.3.
- `settings.json` atomic read/write with validation; `bootstrap.json` pointer for the Data folder.
- First-launch wizard (full-screen, no sidebar), resumable.
- Data and storage screen: folders, change Data folder (copy, verify, switch, restart engine, rollback on failure), change Downloads folder, basic disk usage.
- Logging with rotation; single-instance lock.

**Done when**
1. First launch shows the wizard; completing it starts the engine and lands in the app.
2. Engine runs only on `127.0.0.1`; no orphan Java process after quitting or after a forced kill and relaunch.
3. Killing the engine process triggers automatic restart; after 3 failures an error screen with Retry and View logs appears.
4. Changing the Data folder moves data, restarts the engine, and the app works; a simulated failure rolls back cleanly.
5. Migrations run on startup; a corrupt `settings.json` falls back to defaults and is backed up.
6. `docs/engine-api-notes.md` exists and covers every VERIFY item.

**Prompt**
```
STAGE 1 — Engine and storage.
Implement SRS IDs: SYS-01..06, SYS-08, SYS-09; FR-ENG-02,03; FR-SETUP-01..07; INT-01..04; DAT-01,03,04; FR-DATA-01,02,03,04,11,12.

STEP A (do this first and stop for review if anything contradicts the SRS):
Download the current Suwayomi-Server release for Windows with a bundled JRE (or JRE 21+ plus the jar). Run it standalone. Confirm and document in docs/engine-api-notes.md: the config key(s) for extension repos, the option to set the root/data directory, the downloads path setting, backup/restore API, local-source behaviour, NSFW flags at source and manga level, how to trigger and observe a library update, what the engine caches, the JRE minimum, and the default port/auth behaviour.

STEP B: Implement.
1. Sidecar manager in src/main/engine: spawn bundled runtime, dynamic loopback port, health check, status events to the renderer, restart up to 3 times, orphan cleanup on launch, graceful shutdown. Capture logs into rotating app logs (max 5 x 2 MB) in the Data folder.
2. Bundle runtime + jar as electron-builder extraResources; resolve paths in dev and packaged mode.
3. Generate a typed GraphQL client from the running engine schema (introspection) and commit it; set up TanStack Query.
4. SQLite via better-sqlite3 in src/main/db: WAL, schema_version migrations, exact v1 schema from SRS 5.3. Add "postinstall": "electron-builder install-app-deps".
5. settings.json (SRS 5.5) with atomic writes, validation, and fallback-to-defaults with a backup of the bad file. bootstrap.json in default userData holding dataDir.
6. Single-instance lock; second launch focuses the window.
7. First-launch wizard at /setup (full-screen, no sidebar): welcome, choose Data and Downloads folders (free space + write check), engine start with progress, repos step (if seed-repos.json exists write repos to the engine silently, else show an empty list with Add repo), "Show 18+ content?" step (off by default; the confirm dialog itself is built in Stage 2, so store the choice only), and "Install your first extension" (links to /extensions). Resumable if closed mid-way.
8. Data and storage screen (/storage): show both folders with Change; Data folder move = stop engine, copy, verify sizes/checksums, update bootstrap.json, restart engine, only then offer to delete old folder, rollback on any failure; Downloads folder change with optional move; disk usage for library data and downloads (async, cached).
9. Uninstall must not delete user data (electron-builder deleteAppDataOnUninstall: false).
10. Engine-dependent screens show a skeleton while starting and the shared ErrorState on failure.

Verify with the six "Done when" checks for Stage 1.
```

---

## Stage 2 — Discovery

**Goal:** From a fresh install to an open manga page with chapters, safely.

**SRS IDs:** FR-EXT-01 to 08; FR-NSFW-01 to 05, 07; FR-BRW-01 to 05, 07; FR-DET-01 to 06, 08, 09; FR-COM-01 to 03; FR-NAV-07 (search bar).

**Deliverables**
- Extensions screen: list, install/update/uninstall, search, language filter, Update all, repo panel (view/add/remove with validation), 18+ badges, sidebar update badge.
- 18+ gate: Settings > Content toggle with the "I confirm I am 18 or older" dialog, hide/show of adult extensions, sources, and manga, optional cover blur, one-click re-lock.
- Browse: source picker, Popular/Latest tabs, search, source-provided filters, result cards, loading/empty/error states.
- Manga details: header, collapsible description, actions, virtualized chapter list with search/sort/filters and per-chapter read/download state, bulk select.
- Community demo UI (mock implementation, flagged off by default).

**Done when**
1. From a clean install, the user can install an extension from the preloaded list with one tap.
2. Adult extensions, sources, and titles are invisible until the confirmation dialog is accepted; re-lock hides them again.
3. A source can be browsed (Popular, Latest), searched, and filtered; failures show Retry.
4. A manga page shows description, genres, status, and a chapter list that scrolls smoothly with 1,500 rows.
5. With `FEATURE_COMMUNITY=true` the Community section renders with demo data; with it false nothing appears.

**Prompt**
```
STAGE 2 — Discovery.
Implement SRS IDs: FR-EXT-01..08; FR-NSFW-01..05,07; FR-BRW-01..05,07; FR-DET-01..06,08,09; FR-COM-01..03; FR-NAV-07.

1. Extensions screen (/extensions) per FR-EXT. Use only engine data; preloaded repos come from the engine settings written in Stage 1. Repo URL validation: HTTPS, must return a valid index. A failed repo must not block others.
2. 18+ handling per FR-NSFW: settings.content store, confirmation dialog ("I confirm I am 18 or older", Cancel/Confirm), hide adult extensions/sources/manga when off, 18+ badge from the engine's NSFW flags (use whatever flags engine-api-notes.md says exist; do not invent per-manga ratings), blur-cover option, Hide 18+ content button.
3. Browse (/browse) per FR-BRW: per-source, Popular/Latest, search, source-provided filters rendered dynamically (text, checkbox, select, sort, group), result cards with cover, title, "In library" marker only. Central request queue with retry/backoff for any direct HTTP calls.
4. Manga details (/manga/:key) per FR-DET: header, collapsible description, Add to Library (category picker comes in Stage 4, use a simple add for now), Continue/Start reading (opens the reader route placeholder), virtualized chapter list with search, sort, filters, per-chapter read toggle and download icon, bulk select. No ratings, view counts, bios, related, or share.
5. Community demo per FR-COM: CommunityApi interface + in-memory mock with seeded demo comments; Like, composer, list with Top/Newest sort, replies, Report, signed-out state. Render only when FEATURE_COMMUNITY is true.
6. Top-bar search box searches the active source on Browse.

Verify with the five "Done when" checks for Stage 2.
```

---

## Stage 3 — Reader

**Goal:** The signature feature. Reading feels smooth and auto-scroll feels great.

**SRS IDs (P0 unless noted):** FR-RDR-01, 02, 04, 10 to 16, 18 to 21, 23 to 26, 28, 29, 31; P1: FR-RDR-05, 17, 22; FR-SET-02; NFR-02, NFR-04; shortcut registry (SRS 9).

**Deliverables**
- Webtoon and paged (LTR/RTL) modes, fit modes, zoom, backgrounds.
- Auto-scroll engine (`useAutoScroll`, rAF + delta time), floating control bar, speed 1 to 10, pause rules, end-of-chapter prompt, paged auto page-turn.
- Page scrubber, chapter navigation, Go to chapter, preload and image-window memory management.
- Progress written to the engine (and ready for events in Stage 4), resume position.
- Fullscreen, focus mode, top bar that auto-hides, quick controls panel, per-image Retry.
- Central shortcut registry with the default map (rebinding UI comes in Stage 7).
- Reader settings under Settings > Reader.

**Done when**
1. A chapter opens in webtoon mode; Space starts auto-scroll; Up/Down change speed; wheel input pauses; Space resumes; the end of the chapter prompts for the next.
2. Auto-scroll holds 60 fps on a 100+ page chapter on the reference laptop and moves at the same speed on 60 Hz and 144 Hz displays.
3. Memory stays bounded across a long chapter.
4. Paged mode works in LTR and RTL; fullscreen and focus mode work; Esc behaves as specified.
5. Closing and reopening resumes at the saved position.
6. One failed page shows a placeholder with Retry, not a broken chapter.

**Prompt**
```
STAGE 3 — Reader.
Implement SRS IDs: FR-RDR-01,02,04,05,10..16,17,18..21,22,23..26,28,29,31; FR-SET-02 (reader section); NFR-02, NFR-04. Build the shortcut registry with all defaults from SRS section 9 (rebinding UI is Stage 7).

1. Route /read/:chapterKey; sidebar hidden; top bar auto-hides.
2. Webtoon mode: continuous column, pages stacked, lazy loading, decoded-image window around the viewport to bound memory. Paged mode: single page, LTR/RTL, click zones, arrow keys. Fit width/height/original, Ctrl+= / Ctrl+- / Ctrl+0.
3. useAutoScroll hook (standalone, mode-independent): requestAnimationFrame with delta time and sub-pixel accumulation; speed 1..10 mapped by an exponential curve (about 30 px/s to 400 px/s) from one config file; Space toggles; Up/Down change speed while active; pause on wheel/scrollbar drag/selection drag/key navigation; Space resumes; pause on window blur (setting, default on); end-of-chapter prompt with 5 s countdown (Prompt / Continue / Stop setting); paged mode auto page-turn 2..30 s (default 8).
4. Floating control bar: play/pause, speed slider with label, previous/next chapter; fades after 2 s without mouse movement; never covers the scrubber.
5. Page scrubber with current/total and drag to jump; [ and ] chapter navigation; Ctrl+G go-to-chapter dialog.
6. Preload next N pages (default 3) and the start of the next chapter.
7. Write progress to the engine (mark chapter read at last page or 95% scrolled; store last page); resume on reopen. Leave a clean hook where Stage 4 will record events and honor Incognito.
8. F/F11 fullscreen, H focus mode, Esc exits fullscreen/focus then goes back; quick controls panel (direction, layout, fit, zoom, background, auto-scroll options).
9. Failed page = inline placeholder with Retry.
10. Reader settings page under /settings/reader bound to settings.json (SRS 5.5 reader keys).

Verify with the six "Done when" checks for Stage 3. Report measured fps and memory numbers.
```

---

## Stage 4 — Library

**Goal:** Keep what you read. This completes the MVP.

**SRS IDs:** FR-LIB-01 to 10; FR-CMD-01, 02; FR-RDR-27, 30; DAT-02; event recording (SRS 5.4); FR-DET-03 (category picker); FR-NAV-05 (Updates badge wiring prepared).

**Deliverables**
- Library grid with unread badges, optional progress bar, density setting, heart on covers, context menu.
- Chips: Favourites, All, user categories; toolbar with search, sort, filters, Downloaded-only chip.
- Categories screen with seeded shelves (Reading, Plan to read, Finished), reorder, color, default category.
- Recent screen from `events`, with resume.
- Incognito mode (no events, no history, visible indicator).
- Bookmarks (B), per-manga reader preferences, favourites table usage.
- Event recording: `chapter_opened`, `chapter_read`, `library_added/removed`, `favourited/unfavourited`, `bookmark_added`; reading-time accumulation.
- Ctrl+K command palette.

**Done when**
1. Adding a manga puts it in the Library under a chosen category; unread badge matches the engine's unread count.
2. Heart toggles Favourites and the Favourites chip filters correctly.
3. Closing and reopening the app keeps library, categories, progress, and Recent.
4. Incognito reading leaves no new rows in `events` or `reading_time` and no Recent entry.
5. Ctrl+K finds library titles, screens, and actions with keyboard only.
6. The whole MVP checklist (SRS 12.1) passes.

**Prompt**
```
STAGE 4 — Library.
Implement SRS IDs: FR-LIB-01..10; FR-CMD-01,02; FR-RDR-27,30; DAT-02; event recording per SRS 5.4; FR-DET-03 category picker.

1. Library (/library): cover grid (virtualized), unread badge from engine data, optional progress bar, density setting, heart on cover toggling favourites (table in yomuverse.db), context menu (open, add/remove, change category, mark read, download). Top chips: Favourites (built-in filter), All, user categories, "+" to manage. Toolbar: search, sort (last read, unread, date added, title), filters (unread, downloaded, completed, status), Downloaded-only chip. No right-hand panel, no trending/quick-access block. Optional single Continue reading strip.
2. Categories (/categories): create, rename, reorder, color, delete, default category; seed Reading, Plan to read, Finished. Favourites built-in and undeletable. Categories live in the engine; keep the UI as the single place to manage them.
3. Recent (/recent): history grouped by day from events, with cover, chapter, page, time, resume.
4. Incognito: toggle in Library toolbar and Settings > Content; visible indicator; while on, skip all writes to events and reading_time and skip Recent.
5. Record events (chapter_opened, chapter_read, library_added/removed, favourited/unfavourited, bookmark_added) from the data layer, not from components. Accumulate reading_time per day/manga only while the reader is focused and active (idle >2 min stops the clock).
6. Bookmarks (B in reader) and per-manga reader prefs table (mode, direction, fit, zoom, autoscroll_speed) with "Use defaults".
7. Ctrl+K palette: library manga, screens, actions (toggle sidebar, open data folder, toggle Incognito); keyboard-only.
8. Empty library state linking to Extensions/Browse.

Verify with the six "Done when" checks for Stage 4, then run through SRS 12.1 and report each item pass/fail.
```

---

## Stage 5 — Offline

**Goal:** Read without internet and keep disk use under control.

**SRS IDs:** FR-DL-01 to 05, 07; FR-DATA-05; FR-SET-04; FR-LIB-03 (Downloaded-only wiring).

**Deliverables**
- Downloads screen (queue with progress, speed, pause/resume, reorder, retry, remove, clear).
- Download actions from chapter list and Library; "next N unread".
- Offline reading verified; settings for concurrency, auto-download next, keep after read, optional `.cbz` compression.
- Drag-and-drop `.cbz`/`.zip`/folder as a local item (engine local source if VERIFY allows, otherwise a minimal local reader).
- Cache management: page/cover cache sizes, Clear buttons, size limit with LRU eviction.
- Free-space checks.

**Done when**
1. A chapter downloaded with Wi-Fi on opens and reads with Wi-Fi off.
2. Pause, reorder, retry, and clear work on a queue of five chapters.
3. Dropping a `.cbz` onto the window opens it in the reader.
4. Cache stays under the limit; Clear empties it.
5. Low disk space shows a clear error instead of failing silently.

**Prompt**
```
STAGE 5 — Offline.
Implement SRS IDs: FR-DL-01..05,07; FR-DATA-05; FR-SET-04; Downloaded-only filter wiring (FR-LIB-03).

1. Downloads (/downloads) from engine download state: list with progress, speed, size; pause/resume all and per item; reorder; retry failed; remove; clear queue; live badge on the sidebar item.
2. Download from chapter list (single, multiple, next N unread) and from the Library context menu.
3. Offline reading must work with the network disabled; the reader must prefer local files.
4. Settings > Downloads: max concurrent (default 2), auto-download next chapter, keep files after reading (default on), optional .cbz compression, link to Data and storage.
5. Drag-and-drop .cbz/.zip/image folder: use the engine's local source if engine-api-notes.md confirms it, else implement a minimal local reader; show the item in a "Local" source in Browse.
6. Cache controls on /storage: page cache and cover cache sizes, Clear buttons, size limit (default 500 MB) with LRU eviction, per engine-api-notes.md on which layer owns each cache.
7. Check free space before large batches and show a clear error when full.

Verify with the five "Done when" checks for Stage 5.
```

---

## Stage 6 — Updates

**Goal:** The app tells you when there's something new, even from the tray.

**SRS IDs:** FR-UPD-01 to 08; FR-SYS-01, 02, 03; FR-EXT-06; FR-NAV-05 (badges live).

**Deliverables**
- Scheduled library refresh via the engine (6 h / 12 h / 24 h / manual, default 12 h), skip-completed option.
- Updates screen grouped by date with Check now.
- Aggregated Windows notification that opens the chapter on click.
- Badges: covers, sidebar Updates count, tray dot.
- Auto-download-new-chapters per manga.
- Tray icon and menu, Start minimized to tray, Launch at Windows startup, close-to-tray setting, Ctrl+Shift+H boss key.
- Extension update checks on the same schedule.

**Done when**
1. With the interval set to a short test value, a new chapter appears in Updates and triggers one notification.
2. Clicking the notification opens that chapter.
3. Closing to tray keeps checks running; the tray menu works; the boss key hides and restores the window.
4. Launch-at-startup and start-minimized work after a Windows restart.
5. Completed manga are skipped when the setting is on.

**Prompt**
```
STAGE 6 — Updates.
Implement SRS IDs: FR-UPD-01..08; FR-SYS-01,02,03; FR-EXT-06; live badges (FR-NAV-05).

1. Scheduler in main process: triggers the engine library update on the chosen interval (6/12/24 h or manual; default 12 h) only while the app/tray instance runs; skip completed (setting); observe update status via the mechanism documented in engine-api-notes.md.
2. Updates (/updates): new chapters grouped by date with cover, manga, chapter, read/download actions; Check now with progress.
3. Notifications: one aggregated Windows notification per check ("3 new chapters: Title"); click opens the chapter; setting to disable.
4. Badges: unread on covers, count on sidebar Updates, dot on tray icon.
5. Per-manga auto-download toggle.
6. Tray: icon + menu (Open, Check for updates, Pause downloads, Quit); settings Start minimized to tray, Launch at Windows startup (app.setLoginItemSettings), Close to tray.
7. Boss key Ctrl+Shift+H via globalShortcut: hide to tray, press again to restore.
8. Extension update checks on the same schedule feeding the Extensions badge.

Verify with the five "Done when" checks for Stage 6. Use a short test interval to prove it.
```

---

## Stage 7 — Polish and data safety

**Goal:** Statistics, backups, themes, rebindable shortcuts, About, and the remaining settings.

**SRS IDs:** FR-STAT-01 to 05; FR-DATA-06 to 09 (10 optional); FR-SET-01, 03, 04, 06; FR-ABOUT-01 to 04; FR-NAV-04, 09; FR-SYS-05; FR-ENG-01; NFR-03, 10, 11.

**Deliverables**
- Statistics screen (cards, status donut, top genres, reading-time chart with 7/30/90 range, top 5 manga, recent activity, streaks).
- Backup/restore (engine backup + `yomuverse.db` + `settings.json`, downloads excluded), auto-backup schedule, history list, pre-restore safety backup.
- Settings: Appearance (Dark/Light/System, accent, font scale, sidebar style), rebindable Shortcuts table with conflict detection and reset, Downloads, Content, Advanced (engine status, debug, GPU toggle, re-run setup, reset, clear data).
- About screen with credits, licenses, disclaimer, diagnostics.
- Window state memory, minimum window size, auto-collapse under 1200 px, titleBarOverlay controls.
- Accessibility pass: contrast, focus rings, hit targets, reduced motion.

**Done when**
1. A backup created on one machine restores the library, categories, progress, favourites, and settings on another, with downloads absent and clearly stated as excluded.
2. A failed restore leaves the previous state intact.
3. Every default shortcut can be rebound and conflicts are caught.
4. Light theme renders every screen correctly.
5. Statistics numbers match the underlying events for a hand-checked sample.
6. All screens pass a keyboard-only walkthrough.

**Prompt**
```
STAGE 7 — Polish and data safety.
Implement SRS IDs: FR-STAT-01..05; FR-DATA-06..09; FR-SET-01,03,04,06; FR-ABOUT-01..04; FR-NAV-04,09; FR-SYS-05; FR-ENG-01; NFR-03,10,11.

1. Statistics (/statistics) per FR-STAT from events/reading_time and engine data; range selector 7/30/90 days; nothing recorded in Incognito.
2. Backup/restore on /storage per FR-DATA-06..09: zip with engine backup + yomuverse.db + settings.json; downloads and caches excluded and labeled so; auto-backup Off/Daily/Weekly with keep-last-N and folder; history list with Restore/Delete; automatic safety backup before any restore; restore is transactional with rollback.
3. Settings: Appearance (Dark/Light/System, accent, font scale 80-130%, sidebar style), Keyboard shortcuts (rebindable table, record-a-key, conflict detection, reset to defaults, Esc fixed), Downloads, Content, Advanced (engine status pill, debug mode, GPU acceleration toggle with restart, update channel, Re-run setup, Reset to defaults, Clear app data with typed confirmation).
4. About (/about): logo-full, versions (app, engine, runtime), Check for updates button (wired in Stage 8), Open data folder, View logs, Copy diagnostics (no personal data), credits and licenses list generated at build time, disclaimer text from FR-ABOUT-04.
5. Window: remember size/position/maximized, min 1100x700, auto-collapse sidebar under 1200 px, titleBarStyle hidden with titleBarOverlay.
6. Accessibility: contrast >= 4.5:1, visible focus rings, hit targets >= 32 px, prefers-reduced-motion respected. Light theme for every screen.

Verify with the six "Done when" checks for Stage 7.
```

---

## Stage 8 — Ship

**Goal:** A clean installer anyone can run, with a public variant that is safe to share.

**SRS IDs:** SRS 6.4 (installer); FR-SYS-04; FR-ABOUT-05; SYS-08; NFR-12, NFR-15; SRS 8.2 (build variants); SRS 12.1 (MVP checklist); remaining P1 gaps.

**Deliverables**
- electron-builder NSIS installer (per-user, directory choice, desktop and Start menu shortcuts, icon, no data deletion on uninstall).
- `electron-updater` via GitHub Releases, with a Check for updates flow.
- Runtime trimmed with `jlink` if the installer exceeds about 350 MB.
- Two build scripts: `dist:private` (uses `seed-repos.json`) and `dist:public` (no seed file, adult off, placeholder art, Community off).
- Smoke test (app starts, engine ready, GraphQL ping) and the unit tests from NFR-15.
- Written QA checklist and known-issues list; README with build steps.

**Done when**
1. The installer works on a clean Windows 11 machine with no Java or other prerequisites.
2. Uninstalling leaves the Data and Downloads folders intact.
3. An update published to GitHub Releases is detected, downloaded, and installed.
4. `dist:public` output contains no seed repos and no real manga art, and the app starts with adult content off and an empty repo list.
5. The full SRS 12.1 checklist passes on the installed build.

**Prompt**
```
STAGE 8 — Ship.
Implement SRS 6.4; FR-SYS-04; FR-ABOUT-05; SYS-08; NFR-12; NFR-15; build variants per SRS 8.2.

1. electron-builder NSIS config: appId com.ogunmuyiwajonathan.yomuverse, productName YomuVerse, per-user install, allowToChangeInstallationDirectory, createDesktopShortcut always, createStartMenuShortcut, shortcutName YomuVerse, icon resources/icon.ico, deleteAppDataOnUninstall false; bundled runtime and engine as extraResources.
2. electron-updater with GitHub Releases: check on start and from About, download in background, prompt to restart.
3. Measure installer size; if above ~350 MB, trim the runtime with jlink and report before/after.
4. Scripts: dist:private (includes seed-repos.json from a local path) and dist:public (no seed file, ADULT_DEFAULT false, FEATURE_COMMUNITY false, placeholder art only). Prove the public build has no seed repos and no real manga art.
5. Tests per NFR-15 (auto-scroll math, migrations, key mapping, settings validation, folder-move logic) plus a smoke test: start app, wait for engine ready, GraphQL ping.
6. Write docs/QA-checklist.md (the SRS 12.1 items plus install/uninstall/update checks) and docs/KNOWN-ISSUES.md; update README with build and release steps and SmartScreen/antivirus notes.

Verify with the five "Done when" checks for Stage 8.
```

---

## Stage 9 — Backend (later)

**Goal:** Optional online features without breaking local-first.

**SRS IDs:** FR-COM-04, 05; FR-NSFW-06; sync via the existing data layer (SYS-10); sign-in and Trending (new requirements to be written).

**Scope**
- Sign-in (optional; the app always works signed-out).
- Trending and "best picks" from aggregated user events (opt-in only).
- Real likes and comments with moderation (report, admin delete, rate limits), 18+ comment gating.
- Sync layer slotted behind the data layer; the UI does not change.
- Likely backend: Supabase.

**Before starting Stage 9:** write new SRS sections and a privacy policy (opt-in analytics, what is stored, how to delete it), then re-cut this stage into smaller ones.

---

## Dependency and order notes

- Stages 0 to 4 are strictly sequential.
- Stage 1 Step A (engine spike) can change later stages. If the engine behaves differently from the SRS, update the SRS and this roadmap before continuing.
- Stages 5, 6, and 7 are mostly independent and may be reordered; recommended order is 5, 6, 7 because offline and notifications matter more day to day than statistics.
- After Stage 4, use the app for real reading for a few days and write down what annoys you. Feed that into Stage 5 onward before building further.

## Change log

| Version | Date | Notes |
|---|---|---|
| 0.1 | 2026-10-12 | First roadmap cut from SRS 0.1 |
