# YomuVerse — ROADMAP

| | |
|---|---|
| **Version** | 0.155 (draft) |
| **Date** | 2026-12-04 |
| **Source of truth** | `info/YomuVerse-SRS.md` (requirement IDs below refer to it) |
| **Product context** | `info/PRD.md` |
| **Progress** | `info/STAGES.md` |

How to use this file: build **one stage at a time**. Paste the **Shared prompt header** first, then the stage's prompt. A stage is finished only when every "Done when" line is true and OpenCode has reported the requirement IDs it covered, deviations, and any VERIFY findings.

---

## Overview

| Stage | Name | Outcome | MVP? |
|---|---|---|---|
| Pre | Engine spike (Step A) | Download the real engine, answer all 27 VERIFY items, write `docs/engine-api-notes.md`. **Runs before any Stage 0 code** | Gate |
| 0 | Foundation | App opens with the flat collapsible sidebar, design tokens, shared states, branding, in-app scroll-spike harness | Yes |
| 1a | Engine | Sidecar + auth, loopback, repo reconcile | Yes |
| 1b | Storage | SQLite, settings, data-location pointer, GraphQL client, logging | Yes |
| 1c | First launch | Wizard, folder choice, resumable | Yes |
| 2 | Discovery | Extensions, 18+ gate, Browse, Manga details and chapters, Community demo UI | Yes |
| 3 | Reader | Webtoon/horizontal/paged reader with auto-scroll, scrubber, shortcuts, progress | Yes |
| 4 | Library | Library, favourites, categories, Recent, Incognito, bookmarks, Ctrl+K | Yes |
| — | Offline | Downloads screen, offline reading, `.cbz` drag-drop, cache controls | v1 |
| — | Updates | Update checker, Updates feed, notifications, tray, boss key, startup | v1 |
| — | Polish and data safety | Statistics, backup/restore, **Data-folder move (FR-DATA-03)**, themes, rebindable shortcuts, About, settings | v1 |
| — | Ship | Installer, public build variant, QA pass | v1 |
| — | Final Stage: GitHub release and auto-updater 🔒 | Repo, `electron-updater`, update UI (floating icon, panel, launch card, offline gating), CI release, install test — **only on the owner's push-to-GitHub instruction** | locked |
| — | Backend (later) | Sign-in, Trending, real likes/comments, sync | Later |

**MVP = Stages 0 to 4.** Stop after Stage 4 and use the app for real reading before continuing.

> **Run the Pre engine spike before Stage 0.** The spike can invalidate parts of this plan. Building the
> shell first means rewriting it if the engine behaves differently than the SRS assumes.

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
- Mockups are style, not spec. Never render data the engine cannot supply (no ratings, view counts, trending, author bios). See info/README.md for exactly what survives Section 11 in each board.
- Items tagged VERIFY in the SRS (authoritative list: SRS 14.1) must be confirmed against the real engine (docs, server.conf, GraphQL introspection) before use. Record results in docs/engine-api-notes.md. If reality differs from the SRS, stop and report instead of working around it silently.
- TypeScript strict, no `any`, no localStorage/sessionStorage, small files, feature folders as in SRS section 7, all persistence through the data layer.
- Navigation is a flat, collapsible sidebar (no "More" page). Never add an account/"Online" badge.
- Routes carry engine numeric IDs only (/manga/:id, /read/:id). `manga_key` and `chapter_key` never appear in a URL (SRS 5.2).
- YomuVerse owns the repo/store list in settings.json and reconciles it into the engine on every launch (SYS-11, SYS-12). Never let the engine be the source of truth for it.
- Never parse or validate extension index files. Hand the URL to the engine and show the engine's result (FR-EXT-04a).
- The engine requires auth: image loads from the loopback origin need the Authorization header injected in main via session.webRequest.onBeforeSendHeaders (SYS-02a). Never relax CSP to work around a missing header.
- Use placeholder art for demo/dev data. Never commit real manga covers or pages. Never commit seed-repos.json (keep it in .gitignore).
- Every screen needs loading, empty, error, and (where destructive) confirm states using the shared components.
- Write unit tests in the same stage as the code they cover (NFR-15). Vitest is configured in Stage 0.

WHEN FINISHED, REPORT:
- What was built, and the requirement IDs covered
- Deviations from the SRS and why
- VERIFY results
- Commands to run it, and the result of: typecheck, lint, build, and the "Done when" checks
```

---

## Stage 0 — Foundation

**Goal:** An empty but real app: correct shell, tokens, and plumbing everything else hangs on.

**SRS IDs:** FR-NAV-01, 02, 02a, 03, 05, 06, 07, 08; FR-UI-01, 02, 03; FR-SYS-06; SYS-07; SYS-10 (structure only); NFR-14; NFR-08; NFR-15 (runner wiring only); NFR-01a (the spike); SRS 6.1 (tokens); SRS 8.4 (flags); SRS 7 (folder structure).
**Also lays groundwork for:** SYS-14 (pin `v2.4.2366` + SHA256 in the build config now, so Stage 1a only implements the verify), SYS-06a (CSP shape).

**Deliverables**
- Project scaffolded with electron-vite (`react-ts`), Tailwind v4, Zustand, Framer Motion, React Router (HashRouter), electron-builder config skeleton.
- **Engine pin recorded in the build config** (SYS-14): `Suwayomi-Server v2.4.2366`, SHA256 `af9feb20af9d7ebe9e30769e6c6ebc7fc7ab1c447388d42e0280b1da5fe07bfd`. Stage 1a implements the verify-before-launch.
- **`vitest` configured** (NFR-15) so later stages can write tests in the stage that owns the code.
- `src/shared/config.ts` with `APP_NAME = "YomuVerse"`, `FEATURE_COMMUNITY = false`, `ADULT_DEFAULT = false`, `ENGINE_MAX_HEAP_MB = 1024`.
- Branding assets wired: window icon, sidebar logo, About-ready `logo-full.png`. **Sidebar wordmark is composed in code** from `logo-mark.png` + styled text (FR-NAV-02a).
- Design tokens as Tailwind theme variables (colors, radius, typography), dark theme.
- Flat collapsible sidebar (expanded 240 px, collapsed 64 px with tooltips and badges), toggle button, Ctrl+B, persisted state.
- Routes with placeholder pages for every sidebar item.
- Shared components: skeleton, empty state, error state with Retry, confirm dialog, toast.
- Typed IPC bridge (`window.api`), contextIsolation on, nodeIntegration off, one test channel, native folder-picker channel.
- **CSP scaffold shaped for SYS-06a**: `img-src` and `connect-src` limited to `'self'` plus the engine loopback origin (Stage 1a injects the live dynamic port; for now a placeholder loopback origin).
- Data-layer folder skeleton (no SQLite yet).

### Scroll-performance spike (in-app; gates Stage 3 entry — D-34)

Validates the riskiest unproven claim in the plan before any reader code exists. This is the
**Stage 3 entry gate**, not a Stage 0 deliverable (D-34); the pre-registered pass bar and every
recorded run live in `info/STAGES.md` → "Stage 3 entry gate". This section describes the method
only and restates no numbers.

1. **The pass bar is pre-registered in `info/STAGES.md` before any measurement** and is not edited
   afterwards. Read the thresholds there — they are not repeated here.
2. The harness **ships in the app**, not as a throwaway page: `/dev/scroll-spike`, 150 placeholder
   pages with byte-unique blobs, driven by the one-command runner (`npm run spike` →
   `scripts/spike-runner.mjs`). It replaced the old git-ignored `spike/` page.
3. Measure on the **reference laptop, on AC, on the built app** — a battery run is recorded but is
   **NON-VALID**. Record fps, frame-time percentiles, memory, and whether 60 Hz and 144 Hz behave
   identically.
4. Real runs are **committed** under `docs/evidence/spike/<timestamp>/` (only `*-dry/` wiring runs
   are git-ignored) and the verdict is written into the Stage 3 entry gate in `info/STAGES.md`.
5. If it **fails** — apply mitigation **in this order** and re-measure after each:
   `content-visibility` → `decoding=async` → `createImageBitmap` resize → smaller decoded-image
   window. If all four fail, the reader needs a custom scroll compositor: **stop and report**,
   because that changes the Stage 3 plan and probably NFR-02 itself.

**Done when**
1. `npm run dev` opens a window titled YomuVerse with the logo and flat sidebar.
2. Sidebar collapses/expands with the button and Ctrl+B, remembers state after restart, and shows tooltips when collapsed.
3. Every sidebar route renders a placeholder inside the shared layout.
4. Shared components are demonstrated on a hidden `/dev/components` route.
5. `npm run build`, typecheck, and lint pass.
6. **`vitest` runs (one trivial test proves wiring).**
7. **Scroll spike: pass bar pre-registered in `info/STAGES.md` first, then measured. Result and numbers recorded at the Stage 3 entry gate there (D-34).**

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

## Pre — Engine spike (Step A) (GATE: runs before Stage 0 code)

**Goal:** Learn what the engine actually does. No app code.

**SRS IDs:** none. The deliverable is `docs/engine-api-notes.md` answering **all 27 items in SRS 14.1**.

**Deliverables**
- Download the current Suwayomi-Server Windows bundle (it ships JRE + ElectronJS + launcher).
- Run it standalone. Do not wire it into Electron yet.
- Answer every VERIFY item in SRS 14.1, with evidence (config file excerpt, introspection query, log line).
- Record **measured** engine-ready time on the reference laptop with and without an `-Xmx` cap (NFR-01).

**Done when — COMPLETE 2026-10-14 (see `docs/engine-api-notes.md`)**
1. ~~`docs/engine-api-notes.md` exists and answers all 27 items in SRS 14.1.~~ Written against Suwayomi-Server v2.4.2366.
2. ~~Every answer cites how it was found. No guesses.~~ Every answer carries its evidence (config excerpt, introspection, log line, `netstat`, HTTP status).
3. ~~Every contradiction listed under "SRS corrections needed".~~ **Six corrections**, that file §7 — including the GraphQL path being `/api/graphql` (not `/api/v1/graphql`) and `authMode` being the uppercase enum `BASIC_AUTH`.
4. ~~Measured engine-ready time recorded, NFR-01 retargeted.~~ **Method: wall clock from process spawn to the first successful AUTHENTICATED GraphQL response (`{ aboutServer { version } }` returning HTTP 200).** Numbers in `docs/engine-api-notes.md` §3.2.
5. ~~Default port and auth behaviour known.~~ Port **4567**, bind **0.0.0.0**, auth **NONE** — the shipped defaults are insecure and every one is overridden.

**Carried forward — these did NOT close**
- **V-06** local-source registration for a dropped `.cbz` — the source is live and queryable (`source: "0"` returns OK), but registering a dropped file is **untested → blocks Stage 5**.
- **V-13** MPL obligations — read from source, **must be re-read from the LICENSE in the exact bundled release in Stage 8**.
- **`-Xmx` headroom** — **measured**: browse + read-a-page passes at **1024m / 768m / 512m**, peak RSS ~590 MB at every cap, no OOM, so the default stays 1024 MB. A 100+ page webtoon chapter is still unmeasured (**Stage 3**).
- **Engine process death** observed once with no stack trace → SYS-03 restart is untested against a real crash.
- **GraphQL calling convention:** input variables must be declared `NON_NULL`, and list-returning payload fields (`mangas`, `chapters`) are **plain lists, not Relay connections** — see §5.4 of the notes before generating the client.

**Closed since the first spike write-up**
- ~~`fetchSourceManga` NPE~~ — **our bug, not the engine's**; `getSourceOrNull(id)!!` at `SourceMutation.kt:264` rejects ids whose extension is not installed. Fixed; browse verified on POPULAR/LATEST/SEARCH. Notes §5.5.
- ~~V-10 local install~~ — **the SRS was wrong**: the engine needs a **`.jar`, not a `.apk`** (`.apk` → `java.lang.VerifyError`). Install verified working. Notes §6.1.
- **No engine version pin required** — the browse path is sound.

**Prompt**
```
PRE — Engine spike (Step A). Do not write application code.

1. Download the current Suwayomi-Server release for Windows (the win64 bundle includes JRE,
   ElectronJS and a launcher). Run it standalone.
2. Answer every item in SRS section 14.1 and write docs/engine-api-notes.md. For each item record
   the answer AND how you found it (server.conf excerpt, GraphQL introspection, log line, docs URL).
3. Specifically confirm: server.ip / authMode / webUIEnabled config keys; the config file name and
   location; root+data directory and downloads path options; JRE minimum; -Xmx headroom; default
   port and default auth behaviour.
4. Confirm the extension store story: which index formats the engine accepts (.min.json, .json,
   .pb); how engine 2.3+ migrates repos to Extension Stores and whether entries are dropped on
   upgrade; the API to list/add stores and install/update/uninstall extensions; whether a local
   .apk install API exists; whether package name is exposed per extension.
5. Confirm: NSFW flags at source level AND manga level; GraphQL filter for manga by sourceId + URL;
   whether page/cover images are proxied through the engine or fetched direct from the source host
   (this decides whether a strict CSP is possible); whether image endpoints accept an Authorization
   header or only a cookie; backup/restore API; library update trigger and status; cache ownership;
   GraphQL paging at 1500 rows; local source behaviour for .cbz.
6. Measure engine-ready time on THIS laptop, with and without -Xmx. Record both.
7. List every point where reality contradicts the SRS under "SRS corrections needed".

STOP and report before any Stage 0 code is written.
```

---

## Stages 1a (Engine) and 1b (Storage)

**Goal:** The bundled engine runs under our control, and data has a safe home.

**SRS IDs:** SYS-01 to SYS-06, SYS-08, SYS-09, SYS-11, SYS-12, SYS-02a, SYS-02b; FR-ENG-02, 03; INT-01 to 04; DAT-01, 03, 04; FR-DATA-01, 04, 11, 12; SRS 5 (schema, settings.json, data-location pointer)

**Deliverables**
- Engine bundled (JRE + jar) as `extraResources`; sidecar manager with health check, dynamic loopback port, **`-Xmx` cap**, crash restart (3 tries), orphan cleanup, clean shutdown.
- Launched with `server.ip=127.0.0.1`, `authMode=basic_auth` + random per-launch password, `server.webUIEnabled=false`.
- `session.webRequest.onBeforeSendHeaders` injects the `Authorization` header, scoped to the loopback origin only (SYS-02a).
- Typed GraphQL client generated from the engine schema; TanStack Query set up.
- **Repo reconciliation:** `settings.json` `repos` re-added into the engine on every launch (SYS-12).
- SQLite (`better-sqlite3`, WAL) with `schema_version` migrations and the v1 schema from SRS 5.3 — **plus unit tests for the migrations** (NFR-15).
- `settings.json` atomic read/write with validation; `data-location.json` pointer for the Data folder.
- Rotating logs; single-instance lock.
- Disk usage panel (read-only — folder moves are Stage 7).

**Done when**
1. Engine runs only on `127.0.0.1`; **the whole Java process tree is killed** with `taskkill /PID <pid> /T /F` on quit and on the next launch's orphan-cleanup pass — no orphan java/CEF process after a normal quit, a forced kill, or a relaunch (SYS-04, D-14).
2. Killing the engine triggers automatic restart; after 3 failures an error screen with Retry and View logs appears. **Also start the engine with a 60 s hard timeout** — if it has not become ready, treat it as a failure (SYS-03, D-19).
3. Auth works: page and cover images load in the renderer through the injected header, **and the CSP is not relaxed to achieve it**.
4. **Safe-at-rest config:** before every launch `server.conf` is rewritten with `ip = 127.0.0.1`, `authMode = BASIC_AUTH` and a throwaway password; real per-launch credentials are passed via `-D` only and never written to disk. **After start, self-test that an unauthenticated `/api/graphql` request returns 401 and the listening socket is loopback-only — kill the engine and show an error if either fails** (SYS-02, D-15).
5. `server.kcefEnabled=false` is set on every launch; the engine's embedded browser is only enabled when the user turns it on in Settings > Advanced (SYS-13, FR-SET-06, D-13).
6. Deleting the engine's store list and relaunching restores it from `settings.json` via `addExtensionStore(indexUrl:)` (SYS-12 proven).
7. **The jar's SHA256 is verified against the pinned value before launch** (`v2.4.2366`, `af9feb20…7bfd`); a mismatch refuses to start and says so (SYS-14, D-26).
8. **Every unexpected engine exit records the process exit code and the last 50 engine log lines** (SYS-09, D-27) — a silent death must be diagnosable.
9. Migrations run on startup and are unit-tested; a corrupt `settings.json` falls back to defaults and is backed up.
10. Uninstall does not delete user data (`deleteAppDataOnUninstall: false`).
11. Engine-dependent screens show a skeleton while starting and the shared ErrorState on failure.

**Prompt**
```
STAGES 1a (Engine) and 1b (Storage).
Implement SRS IDs: SYS-01..06, SYS-08, SYS-09, SYS-11, SYS-12, SYS-13, SYS-02a, SYS-02b;
FR-ENG-02,03; INT-01..04; DAT-01,03,04; FR-DATA-01, 04, 05, 11, 12.

Base every engine detail on docs/engine-api-notes.md from the Pre engine spike. If you need something that is
not in it, stop and add it to that file first.

1. Sidecar manager in src/main/engine: spawn the bundled runtime with -Xmx from config on a dynamic
   loopback port; rewrite server.conf with safe-at-rest values (127.0.0.1 / BASIC_AUTH / throwaway
   password) first; pass real per-launch credentials via -D flags ONLY; set webUIEnabled=false,
   initialOpenInBrowserEnabled=false, systemTrayEnabled=false, kcefEnabled=false. Health check with
   a 60 s hard timeout; status events to the renderer; restart up to 3 times; orphan cleanup on
   launch; graceful shutdown using `taskkill /PID <pid> /T /F` so the whole process tree dies.
   Capture logs into rotating app logs (max 5 x 2 MB) in the Data folder.
2. POST-START SELF-TEST (D-15): once ready, assert (a) an unauthenticated POST to
   /api/graphql returns 401 and (b) the listening socket is loopback-only. If either fails, kill
   the engine and surface an error. Never continue in a known-unsafe state.
3. In main, register session.webRequest.onBeforeSendHeaders to add the Authorization header for
   requests to the engine's loopback origin ONLY. Verify a non-loopback request is untouched.
   NOTE: the GraphQL path is /api/graphql, NOT /api/v1/graphql.
4. Bundle runtime + jar as electron-builder extraResources; resolve paths in dev and packaged mode.
   Add "postinstall": "electron-builder install-app-deps".
5. Generate a typed GraphQL client from the running engine schema (introspection) and commit it;
   set up TanStack Query. Keep the introspection dump as a regeneration script.
6. SQLite via better-sqlite3 in src/main/db: WAL, schema_version migrations, exact v1 schema from
   SRS 5.3. Write unit tests for the migrations in this stage.
7. settings.json (SRS 5.5, including the new `repos` key) with atomic writes, validation, and
   fallback-to-defaults with a backup of the bad file. data-location.json in default userData holding
   dataDir.
8. Reconcile settings.json `repos` into the engine on every launch via addExtensionStore(indexUrl:)
   (SYS-12). Prove it by deleting the engine-side list and relaunching.
9. Single-instance lock; second launch focuses the window.
10. /storage screen: both folders and disk usage (async, cached). Page/cover cache sizes are
    measured from the ENGINE's cache folder; Clear calls clearCachedImages(cachedPages,
    cachedThumbnails). Do not delete engine cache files directly and do not build an app-side LRU
    (no engine setting exists — that is P2). NO folder-move logic here — FR-DATA-02/03 are Stage 7.
11. Uninstall must not delete user data (deleteAppDataOnUninstall: false).

Verify with the eleven "Done when" checks for Stages 1a and 1b.
```

---

## Stage 1c — First launch

**Goal:** A new user gets from install to a working, running app.

**SRS IDs:** FR-SETUP-01 to 07; SYS-01, SYS-05; FR-DATA-01; SRS 8.4

**Deliverables**
- First-launch wizard at `/setup` (full-screen, no sidebar), resumable.
- Writes the chosen Data and Downloads folders, starts the engine with progress, seeds repos, stores the 18+ choice.

**Done when**
1. First launch shows the wizard; completing it starts the engine and lands in the app.
2. Closing the app mid-wizard and relaunching resumes where it left off (FR-SETUP-07).
3. Free-space display and write-permission check both work on the chosen folders.
4. With no `seed-repos.json`, the repo list is empty with a working "Add repo" field.
5. The 18+ step defaults to off.

**Prompt**
```
STAGE 1c — First launch.
Implement SRS IDs: FR-SETUP-01..07; SYS-01, SYS-05; FR-DATA-01.

1. Wizard at /setup, full-screen, no sidebar: welcome; choose Data folder (default
   %APPDATA%\YomuVerse) and Downloads folder, each with free-space display and a write-permission
   check; engine start with progress; repos step (if seed-repos.json exists write those repos to
   the engine silently, else show an empty list with an Add repo field — hand the URL to the
   engine, never parse it); "Show 18+ content?" off by default (store the choice only; the confirm
   dialog itself is Stage 2); "Install your first extension" links to /extensions.
2. Resumable: record wizard progress in settings.json and restore it on relaunch (FR-SETUP-07).
3. On completion, write data-location.json and settings.json, then navigate into the app.

Verify with the five "Done when" checks for Stage 1c.
```

---

## Stage 2 — Discovery

**Goal:** From a fresh install to an open manga page with chapters, safely.

**SRS IDs:** FR-EXT-01 to 10; FR-NSFW-01 to 05, 07; FR-BRW-01 to 05, 07; FR-DET-01 to 06, 08, 09; FR-COM-01 to 03; FR-NAV-07 (search bar).

**Deliverables**
- Extensions screen: list, install/update/uninstall, search, language filter, Update all, repo panel (view/add/remove with validation), 18+ badges, sidebar update badge.
- 18+ gate: Settings > Content toggle with the "I confirm I am 18 or older" dialog, hide/show of adult extensions, sources, and manga, optional cover blur, one-click re-lock.
- Browse: source picker, Popular/Latest tabs, search, source-provided filters, result cards, loading/empty/error states.
- Manga details: header, collapsible description, actions, virtualized chapter list with search/sort/filters and per-chapter read/download state, bulk select.
- Community demo UI (mock implementation, flagged off by default).

**Done when**
1. From a clean install, the user can install an extension from the preloaded list with one tap.
2. **The Extensions list is virtualized and grouped by extension, with a language filter defaulting to English.** One installed extension produced **62 per-language source rows** and one store produced **1,433 extensions** — a flat list is unusable (FR-EXT-01, D-16).
3. Adult content handled as **three states**: `NSFW` hidden until the 18+ confirmation is accepted; `SAFE` shown normally; `MIXED` shown **with a badge and a one-time notice**. Re-lock hides `NSFW` again. **No per-manga 18+ badge** — the engine exposes no trustworthy per-title rating (FR-NSFW-01/03, D-17).
4. A source can be browsed (Popular, Latest), searched, and filtered; failures show Retry. **Source filters are a GraphQL union of 8 types** (`CheckBoxFilter`, `SelectFilter`, `TextFilter`, `SortFilter`, `TriStateFilter`, `HeaderFilter`, `SeparatorFilter`, `GroupFilter`) — render them generically via `... on X`.
5. A manga page shows description, genres, status, and a chapter list that scrolls smoothly with 1,500 rows.
6. Routes use numeric engine IDs (`/manga/:id`); opening from a stored `manga_key` resolves it via `mangas(filter: { sourceId, url })` — **the base64url fallback is gone** (D-05/D-20).
7. **Source-availability guard**: every call that takes a `sourceId` first checks the engine's loaded-`sources` list. Uninstall an extension mid-session and the affected screen shows **"Source unavailable — install the extension"** with a link to Extensions — **no crash, no raw NPE** (FR-BRW-08, FR-EXT-11, D-22, D-24).
8. With `FEATURE_COMMUNITY=true` the Community section renders with demo data; with it false nothing appears.

**Deferred to Stage 8 (now P2):** local `.jar` install (FR-EXT-09). Recipe is in `docs/engine-api-notes.md` §6.1 — dialog filter `.jar`, never `.apk`.

**Prompt**
```
STAGE 2 — Discovery.
Implement SRS IDs: FR-EXT-01..10; FR-NSFW-01..05,07; FR-BRW-01..05,07; FR-DET-01..06,08,09;
FR-COM-01..03; FR-NAV-07.

Base engine behaviour on docs/engine-api-notes.md. Do not guess field names — use the committed
typed client.

1. Extensions screen (/extensions) per FR-EXT. The store yields ~1,430 rows: VIRTUALIZE the list,
   GROUP BY EXTENSION, and default the language filter to English (FR-EXT-01, D-16). Repo URL
   validation is HTTPS + well-formed only — never download or parse an index file. Hand the URL to
   the engine and show the engine's own result (FR-EXT-04a); the engine accepts index.pb and
   index.json (FR-EXT-04a hint text). A failed repo must not block others. De-duplicate by package
   name across repos (FR-EXT-10). Adding a repo shows an untrusted-code warning dialog first.
   Source-availability guard on every sourceId call (FR-BRW-08) — see the Done-when list.
   Local `.jar` install is **Stage 8 (P2)**, not this stage (FR-EXT-09).
2. 18+ handling per FR-NSFW, three states. settings.content store, confirmation dialog ("I confirm
   I am 18 or older", Cancel/Confirm). NSFW hidden while off. SAFE normal. MIXED shown with a badge
   and a one-time notice. Badge comes from the engine's ContentWarning on SourceType and
   ExtensionType (FR-NSFW-03). NO per-manga badge — `MangaType.age` came back as a TIMESTAMP, not a rating.
   Optional blur-cover option, Hide 18+ content button.
3. Browse (/browse) per FR-BRW: sources GROUPED BY EXTENSION with a language filter defaulting to
   English (one extension = 62 per-language sources). Popular/Latest per source, search, and
   source-provided filters rendered GENERICALLY from the Filter union (8 concrete types; SelectFilter
   values are plain strings, SortFilter.default is SortSelection { ascending, index }). Result cards
   with cover, title, "In library" marker only. Central request queue with retry/backoff.
   NOTE: `fetchSourceManga.filters` is a LIST of FilterChange, and POPULAR/LATEST ignore it entirely.
   NOTE: payload list fields (`mangas`, `chapters`) are plain lists, NOT Relay connections.
4. Manga details (/manga/:id) per FR-DET: header, collapsible description, Add to Library,
   Continue/Start reading, virtualized chapter list with search, sort, filters, per-chapter read
   toggle and download icon, bulk select. No ratings, view counts, bios, related, or share.
5. Community demo per FR-COM: CommunityApi interface + in-memory mock with seeded demo comments;
   Like, composer, list with Top/Newest sort, replies, Report, signed-out state. Only when
   FEATURE_COMMUNITY is true.
6. Top-bar search box searches the active source on Browse.

Verify with the eight "Done when" checks for Stage 2.
```

---

## Stage 3 — Reader

**Goal:** The signature feature. Reading feels smooth and auto-scroll feels great.

**SRS IDs (P0 unless noted):** FR-RDR-01, 02, 04, 10 to 16 (10/11 amended: floating bar holds the mode + direction toggles, adjusts live, pinnable; speed maps 1..10 between configurable MIN/MAX with Normal 400 / Fast 800 / Turbo 1200 presets), 18 (amended: `useAutoScroll` axis-aware with unit tests for both axes) to 21, 23 to 26, 28, 29, 31; P1: FR-RDR-05, 06a (brightness + night tint), 07 (horizontal scroll mode — built after the Stage 3 checks pass), 17 (**deferred to LATER**, owner decision 2026-11-03: the timed paged auto page-turn is removed from v1), 22, 33 (position-preserving mode/direction switch), 34 (stall-aware auto-scroll); FR-RDR-06b stays P2; FR-SET-02; NFR-02, NFR-04; shortcut registry (SRS 9).

**Deliverables**
- Webtoon and paged (LTR/RTL) modes, fit modes, zoom, backgrounds.
- Auto-scroll engine (`useAutoScroll`, rAF + delta time, axis-aware from the start with unit tests for both axes), floating control bar (play/pause, mode toggle Vertical/Horizontal/Paged, direction toggle LTR/RTL, speed 1 to 10 between configurable MIN/MAX with Normal 400 / Fast 800 / Turbo 1200 presets), pause rules, stall-aware pausing with a "waiting for page" indicator, end-of-chapter prompt. Auto-scroll is **vertical strip modes only**; the timed paged auto page-turn (FR-RDR-17) is deferred to after submission.
- Horizontal scroll mode (FR-RDR-07, P1, **after the Stage 3 checks pass**): pages fit height and sit side by side; RTL lays out right-to-left with a mirrored scrubber; wheel deltaY maps to horizontal scroll; warn or default to vertical for webtoon strips. Horizontal performance is measured in Stage 3 — the Stage 0 spike only tested vertical.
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
7. **Horizontal mode (P1, after 1–6 pass):** mode/direction switch preserves position; horizontal auto-scroll holds its frame budget on a measured run in Stage 3.

**Stage 3 note (from owner-approved wording):** build `useAutoScroll` axis-aware from the start. Vertical and paged first; horizontal mode is a P1 add after the Stage 3 checks pass. The Stage 0 scroll spike only tests vertical, so horizontal performance is measured in Stage 3.

**Planned additions (specified 2026-11-03, built during Stage 3):** FR-RDR-35 to 48 — per-title view mode memory (35); reader settings persistence through the existing settings store (36); resume position per chapter plus the four-state Details Read button (see FR-RDR-24/25 and FR-DET-03); controls visibility, default **Top bar: Always visible** with session auto-hide in fullscreen/focus (37); page scrubber (38); keep screen awake (39); resize anchoring (40); smart default mode from genres, labelled heuristic (41); paged click zones (42); max page width (43); chapter and per-page loading states with reserved heights and the 300 ms / 15 s budget (48). The same block carries the SOON items: drag-to-pan and double-click zoom (44), scrubbing bookmark ticks (45), colour filters (46), page right-click menu (47). Build order, drawer layout and acceptance boxes live in `STAGES.md`. **After submission, not in v1:** FR-RDR-51 continuous chapters — the next chapter joins the same reading surface behind a divider, one chapter's pages decoded at a time; v1 keeps FR-RDR-15's manual "Next: Ch N" card and never switches by itself (D-66; item Q in `STAGES.md`).

**Owner decision 2026-11-03 (auto-scroll vs autoplay):** the timed page-turn "Autoplay" is removed from v1 and deferred to LATER. Auto-scroll is the continuous px/s FR-RDR-10..15/34 behaviour, **vertical strip and vertical strip with gaps only**, named "Auto-scroll", with a 1–10 speed slider capped at Fast 800 px/s until Turbo 1200 is measured. It is scheduled as build step 2.5 and uses one shared read-button state (FR-RDR-49) for Details, the Library continue row and Recent. D-53's hold is lifted for this item only; its re-entry condition was met on 2026-11-03 by the fixture window-policy run over the real Reader (a real 100+ page chapter re-run stays welcome and box P keeps that wording), and Turbo 1200 stays held. Requirement text lives in `STAGES.md` items C/P.

**Prompt**
```
STAGE 3 — Reader.
Implement SRS IDs: FR-RDR-01,02,04,05,10..16,17,18..21,22,23..26,28,29,31; FR-SET-02 (reader section); NFR-02, NFR-04. Build the shortcut registry with all defaults from SRS section 9 (rebinding UI is Stage 7).

1. Route /read/:chapterKey; sidebar hidden; top bar auto-hides.
2. Webtoon mode: continuous column, pages stacked, lazy loading, decoded-image window around the viewport to bound memory. Paged mode: single page, LTR/RTL, click zones, arrow keys. Fit width/height/original, Ctrl+= / Ctrl+- / Ctrl+0.
3. useAutoScroll hook (standalone, mode-independent, **axis-aware from the start**: `{ axis: 'y' | 'x', reverse: boolean }`, with unit tests for both axes): requestAnimationFrame with delta time and sub-pixel accumulation; speed 1..10 mapped by an exponential curve between a configurable MIN (default 30 px/s) and MAX (default 400 px/s) from one config file, with max-speed presets Normal 400 / Fast 800 / Turbo 1200; Space toggles; Up/Down change speed while active; pause on wheel/scrollbar drag/selection drag/key navigation; Space resumes; pause on window blur (setting, default on); stall-aware: if the next page is not loaded, pause and resume automatically with a "waiting for page" indicator (FR-RDR-34); end-of-chapter prompt with 5 s countdown (Prompt / Continue / Stop setting); paged mode auto page-turn 2..30 s (default 8).
4. Floating control bar: play/pause, mode toggle (Vertical / Horizontal / Paged), direction toggle (LTR / RTL), speed slider with label, previous/next chapter; all settings adjust live without leaving the reader; pinnable; fades after 2 s without mouse movement; never covers the scrubber. Switching mode or direction mid-chapter preserves the reading position (FR-RDR-33).
5. Page scrubber with current/total and drag to jump; [ and ] chapter navigation; Ctrl+G go-to-chapter dialog.
6. Preload next N pages (default 3) and the start of the next chapter.
7. Write progress to the engine (mark chapter read at the last page only; store last page); resume on reopen. Leave a clean hook where Stage 4 will record events and honor Incognito.
8. F/F11 fullscreen, H focus mode, Esc exits fullscreen/focus then goes back; quick controls panel (direction, layout, fit, zoom, background, auto-scroll options).
9. Failed page = inline placeholder with Retry.
10. Reader settings page under /settings/reader bound to settings.json (SRS 5.5 reader keys).

Verify with the six "Done when" checks for Stage 3. Report measured fps and memory numbers.
```

---

## Stage 4 — Library

**Goal:** Keep what you read. This completes the MVP.

**SRS IDs:** FR-LIB-01 to 10, **16**; FR-CMD-01, 02, **04**; FR-BRW-06, **10**; FR-DET-12; FR-RDR-27, 30; DAT-02; event recording (SRS 5.4); FR-DET-03 (category picker); FR-NAV-05 (Updates badge wiring prepared).

**Planned additions (specified 2026-11-03, built in this stage):** FR-LIB-12 (Continue reading row, last 3–5 titles), FR-LIB-13 (library controls: grid-size slider, sort, filters, per-card unread badge), FR-LIB-14 (category drag-reorder + count per tab), FR-BRW-09 ("In library" badge on Browse cards via one lookup per page), FR-DET-10 (add to library from Details with category picker and Undo toast), FR-DET-11 (chapter-list tools: All/Unread/Downloaded, jump to number, mark previous read, dimmed rows, re-measured 347/1500-row list), FR-CMD-03 (Ctrl+K also runs actions), FR-UI-05 (designed empty states, shared with Stage 5), FR-UI-06 (Undo toast is the default for reversible actions). The Details Read button and progress refresh come from Stage 3's per-chapter progress (FR-RDR-24/25, FR-DET-03), and the Library continue row and Recent use the **same shared FR-RDR-49 read-button state** rather than recomputing the label.

**Planned additions (specified 2026-12-04, docs-only, nothing built — owner spread):** FR-BRW-06 promoted to P1 + FR-BRW-10 (global search across installed sources; Browse **All sources** mode + palette **Search all sources**; **Ctrl+K stays the palette**), FR-DET-12 (migrate source with progress + chapter-mapping preview), FR-LIB-16 (sort adds **latest chapter**; filters acceptance for downloaded/unread/completed), FR-LIB-08 extended (private mode chip + reader pill + optional launch default), FR-CMD-04 (palette actions: Search all sources, Create backup, Open Data folder, Go to Library, Go to Downloads, Toggle Incognito, Pause all downloads). **Tour anchors only for backup (FR-DATA-14, Stage 7), global search (FR-BRW-10) and the palette (FR-CMD-04).** A2/A3 land in Stage 5; A1/AMOLED/storage land in Stage 7; tours, splash and the GitHub Final Stage stay last.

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
6. **Uninstalling an extension badged its library items "Missing extension"; opening one offered a route to Extensions, and progress data survived reinstall** (FR-LIB-11, D-25).
7. The whole MVP checklist (SRS 12.1) passes.
8. Global search fans out to all installed sources; one failed source never blocks the others; Ctrl+K still opens the palette (FR-BRW-06/10).
9. Migrate source preserves category, Favourite and mapped progress; unmatched chapters are listed, never invented; Cancel leaves source A intact (FR-DET-12).
10. Library sort includes last read, latest chapter, unread count, date added, title; filters include downloaded, unread, completed (FR-LIB-16).
11. Private mode chip + reader pill visible while on; no history/events/statistics writes (FR-LIB-08).
12. Palette runs the FR-CMD-04 action set with keyboard only (FR-CMD-04).

**Prompt**
```
STAGE 4 — Library.
Implement SRS IDs: FR-LIB-01..10,16; FR-CMD-01,02,04; FR-BRW-06,10; FR-DET-12; FR-RDR-27,30; DAT-02; event recording per SRS 5.4; FR-DET-03 category picker.

1. Library (/library): cover grid (virtualized), unread badge from engine data, optional progress bar, density setting, heart on cover toggling favourites (table in yomuverse.db), context menu (open, add/remove, change category, mark read, download). Top chips: Favourites (built-in filter), All, user categories, "+" to manage. Toolbar: search, sort (last read, latest chapter, unread, date added, title), filters (unread, downloaded, completed, status), Downloaded-only chip. No right-hand panel, no trending/quick-access block. Optional single Continue reading strip.
2. Categories (/categories): create, rename, reorder, color, delete, default category; seed Reading, Plan to read, Finished. Favourites built-in and undeletable. Categories live in the engine; keep the UI as the single place to manage them.
3. Recent (/recent): history grouped by day from events, with cover, chapter, page, time, resume.
4. Incognito: toggle in Library toolbar and Settings > Content; visible indicator; while on, skip all writes to events and reading_time and skip Recent. Extended private mode: persistent chip in Library toolbar + reader pill while on; Settings > Content can default it on at launch (FR-LIB-08).
5. Record events (chapter_opened, chapter_read, library_added/removed, favourited/unfavourited, bookmark_added) from the data layer, not from components. Accumulate reading_time per day/manga only while the reader is focused and active (idle >2 min stops the clock).
6. Bookmarks (B in reader) and per-manga reader prefs table (mode, direction, fit, zoom, autoscroll_speed) with "Use defaults".
7. Ctrl+K palette: library manga, screens, actions (toggle sidebar, open data folder, toggle Incognito); keyboard-only. Palette action set (FR-CMD-04): Search all sources, Create backup, Open Data folder, Go to Library, Go to Downloads, Toggle Incognito, Pause all downloads. Ctrl+K stays the palette (FR-CMD-01) and is never rebound.
8. Empty library state linking to Extensions/Browse.
9. Missing-extension state (FR-LIB-11): an item whose source extension is not installed shows a "Missing extension" badge and offers a route to Extensions; unread counts and progress are preserved and reappear if the extension is reinstalled.
10. Global search (FR-BRW-06/10): Browse top bar "All sources" mode beside the per-source picker (default stays last-used single source); one query fans out with concurrency cap 3; results grouped per source; each group loads/fails independently. Palette action "Search all sources" navigates to Browse with All sources and focuses the query. Adult sources hidden unless enabled (FR-NSFW).
11. Migrate source (FR-DET-12): move a title from source A to source B preserving category, Favourite, and reading progress; chapter-mapping preview (matched/unmatched) before confirm; ConfirmDialog only on confirm; Cancel leaves source A untouched.

Verify with the twelve "Done when" checks for Stage 4, then run through SRS 12.1 and report each item pass/fail.
```

---

## Stage 4.5 — Discover (Browse's online catalogue tab)

**Goal:** Show what is worth reading (AniList's catalogue: genres, origins, trending, popularity, scores, covers) and hand the reading to the user's own installed sources — opt-in, main-process, honest labels.

**SRS IDs:** FR-DSC-01..22 (SRS §4.20; 22 added 2026-11-11); reuses FR-BRW-01..05 (Sources tab untouched), FR-NSFW-05, FR-UI-01/05, FR-RDR-49 (`readButtonState`), FR-EXT; decisions D-17, D-28, D-38, D-61, D-62, D-67, D-68, D-72.

**Placement:** Fractional 4.5, added the way Stage 7.5 was added (D-62) — no stage renumbered — because the "In library" badge and "Continue Ch N" reuse Stage 4's library and saved progress; it gates neither the MVP nor Stage 5.

**Deliverables**
- `Discover | Sources` tab inside Browse; Sources default; last tab remembered (`ui.viewPrefs`); opt-in card + Settings → Content switch; no AniList request before opt-in.
- Main-process AniList provider behind typed `DiscoveryProvider` / `SourceMatcher` interfaces; covers through the existing main-process cover cache as `data:` URLs; hours-long result cache; CSP unchanged.
- Search box (debounced ~400 ms, minimum 3 characters) and origin chips All / Japan / Korea / China from AniList's country-of-origin field; genre chip row with arrow (All + genres, tags as finer filter).
- Sections: featured cover carousel + rating chip; Trending / Popular / Top rated (honest labels, "via AniList" + "Powered by AniList" credit).
- **Title page** at `#/discover/<anilistId>` (a route, not an overlay): cover, title + alternate titles, rating, format/status/origin, genres, synopsis with Read more, Official links (omitted when absent), Back restoring the tab, search text and filters, and the **"Where to read it"** check (FR-DSC-19) as the primary action; **Search manually** keeps the prefilled Sources Search handoff.
- **"Where to read it" (v1):** installed sources only, checked with title + alternate titles, source by source under a per-source timeout, cache and small concurrency cap; Found ("Read on {source}" → that manga, "Continue Ch N" from saved progress), Not found only after the source answered, "Add a source" to Extensions; no uninstalled extension is ever named.
- No-sources onboarding: three plain steps (Extensions → Repos → Add repo → install), no site names, licensed-titles note; public build preinstalls nothing.
- Shared failure states (no machinery words), 18+ honouring the existing Content switch, privacy wording sweep when the real provider ships.
- Demo on the dev-only route `/dev/discover-fixture` inside the real Browse frame, labelled "Demo data", with a labelled "Preview of a later version" Phase-2 panel.

**Done when**
1. Sources tab is byte-for-byte today's screen; switching tabs remembers the choice across restart with Sources as the default before opt-in.
2. No AniList request happens before opt-in (verified in the network log); the switch lives on the existing Content board.
3. CSP diff on `src/main/csp.ts` is empty and `src/main/csp.test.ts` stays green.
4. Labels and credit read exactly Trending/Popular/Top rated + "via AniList"/"Powered by AniList"; no score is invented or re-scaled.
5. Search is debounced and origin/genre chips filter the AniList rows.
6. A card opens the **title page** with alternate titles, Read more and Official links (or none when absent); Back restores the tab/search/filters; "Where to read it" lists only installed sources and "Read on {source}" opens that manga, with "Continue Ch N" when progress exists; no uninstalled extension is named; no sources shows the three-step onboarding with no site names.
7. Offline and AniList-down render with shared artwork and a working Retry; the rest of the app is unaffected.
8. Built-app screenshots at 100 % and 150 % of every state under `docs/evidence/stage-4.5-discover/<date>/`.

**Explicitly LATER:** Phase 2b "Check more sources" (FR-DSC-22: tick at most 3 extensions, the add-repo untrusted-code warning, sequential install → search → Keep/Remove, cached; dropped if the engine does not release a removed extension's memory before a restart); the "Search manually" match record (FR-DSC-09 — the v1 fallback stores nothing); "Latest from your sources" row (FR-DSC-20); MangaDex latest-updates row (after terms read); backend `DiscoveryProvider` (shared cache, "Popular on YomuVerse", crowd-confirmed matches) — requires Stage 9's SRS sections + privacy policy first and falls back to the direct AniList provider; "Downloaded" on the title page (Stage 5); contributing confirmed matches off-device.

**Prompt**
```
STAGE 4.5 — Discover (Browse's online catalogue tab).
Implement SRS IDs: FR-DSC-01..22 (SRS section 4.20). v1 scope revised 2026-11-11 (D-72): the installed-source check is v1 and a card opens a title page.

1. Add a `Discover | Sources` tab to Browse's TopBar. Sources stays the default and must be untouched; remember the last tab through one new ui.viewPrefs registry key (D-61). FEATURE_DISCOVER flag default OFF, following FEATURE_COMMUNITY.
2. Opt-in: one-time card on the Discover tab + a switch on the existing Settings → Content board. Zero AniList requests before opt-in.
3. Main-process AniList provider behind typed DiscoveryProvider and SourceMatcher interfaces; new IPC in the existing discovery:* result shape; covers via the existing main-process cover cache as data: URLs; hours-long TTL; renderer CSP unchanged.
4. Keep the fixture providers and the demo route /dev/discover-fixture inside the real Browse frame, labelled "Demo data". Invented titles ("Sample Title 1"…) and generated placeholder covers only — no real manga art.
5. Content: debounced search (~400 ms, minimum 3 characters); origin chips All / Japan / Korea / China; genre chips with arrow (All + genres, tags as finer filter); featured carousel + rating chip; Trending / Popular / Top rated with "via AniList" + "Powered by AniList" credit.
6. Card click → title page at `#/discover/<anilistId>` (a route, not an overlay): cover, title + alternate titles, rating, format/status/origin, genres, synopsis with Read more, Official links (omit when absent), Back restoring the tab/search/filters, and "Where to read it" as the primary action. "Search manually" keeps the Sources Search handoff (prefilled, last-used source, picker available).
7. No sources installed → three plain steps (Extensions → Repos → Add repo → install) with no site names, plus the licensed-titles note. Public build preinstalls nothing; install/remove refreshes source-dependent UI.
8. Offline and AniList-down through describeFailure with shared artwork and Retry; no machinery words on screen. 18+ reuses the existing Content switch; AniList's flag applies only to Discover.
9. "Where to read it" (FR-DSC-19): check only the installed sources with the title + alternate titles, source by source, under a per-source timeout, a cache and a small concurrency cap. Found → "Read on {source}" opens that manga in that source, "Continue Ch N" from readButtonState; Not found only after the source answered; "Add a source" → Extensions. Never name an uninstalled extension.
10. The demo route keeps a labelled "Preview of a later version" section for Phase 2b "Check more sources" only — design only, no install.
11. Record AniList's terms and rate limit in SRS 4.20, then enable the real provider (main process, opt-in unchanged). Do NOT make any MangaDex request, add analytics, or change the CSP.
12. Evidence: every state at 100/150 %, the no-sources onboarding, a found/continue/not-found run, and the MATCH-RATE CHECK (~20 titles) recorded with the target it set.

Verify with the "Done when" checks above; evidence under docs/evidence/stage-4.5-discover/<date>/.
```

---

## Stage 5 — Offline

**Goal:** Read without internet and keep disk use under control.

**SRS IDs:** FR-DL-01 to 05, 07, **08, 09**; FR-DATA-05; FR-SET-04, **11**; FR-LIB-03 (Downloaded-only wiring).

**Planned additions (specified 2026-12-04, docs-only, nothing built — owner spread A2/A3/data-saver):** FR-DL-08 (local source folder: point at a folder of CBZ/ZIP/image folders, indexed as a Local source, Rescan + auto-scan, opens in the reader; drag-drop FR-DL-05 still works), FR-DL-09 (smart downloads: download next N while reading, auto-delete after read, keep last N per manga, storage cap with threshold warning — all opt-in), FR-SET-11 (data saver: lower-quality pages where supported, skip cover preloads on metered connections, concurrency 1 while on).

**Deliverables**
- Downloads screen (queue with progress, speed, pause/resume, reorder, retry, remove, clear).
- Download actions from chapter list and Library; "next N unread".
- Offline reading verified; settings for concurrency, auto-download next, keep after read, optional `.cbz` compression.
- Drag-and-drop `.cbz`/`.zip`/folder as a local item (engine local source if VERIFY allows, otherwise a minimal local reader).
- **Local source folder (FR-DL-08)** — a chosen folder of CBZ/ZIP/image folders indexed as a Local source.
- **Smart downloads (FR-DL-09)** — next-N while reading, auto-delete after read, keep last N, storage cap.
- **Data saver (FR-SET-11)**.
- Cache management: page/cover cache sizes, Clear buttons, size limit with LRU eviction.
- Free-space checks.

**Done when**
1. A chapter downloaded with Wi-Fi on opens and reads with Wi-Fi off.
2. Pause, reorder, retry, and clear work on a queue of five chapters.
3. Dropping a `.cbz` onto the window opens it in the reader.
4. Cache stays under the limit; Clear empties it.
5. Low disk space shows a clear error instead of failing silently.
6. Pointing at a folder of CBZ/ZIP/image folders indexes them as a Local source; Rescan works; titles open in the reader (FR-DL-08).
7. Smart-download settings apply: next-N while reading, auto-delete after read, keep last N, storage cap warning/refusal (FR-DL-09).
8. Data saver on lowers image quality where supported and caps concurrency to 1; off restores defaults (FR-SET-11).

**Prompt**
```
STAGE 5 — Offline.
Implement SRS IDs: FR-DL-01..05,07,08,09; FR-DATA-05; FR-SET-04,11; Downloaded-only filter wiring (FR-LIB-03).

1. Downloads (/downloads) from engine download state: list with progress, speed, size; pause/resume all and per item; reorder; retry failed; remove; clear queue; live badge on the sidebar item.
2. Download from chapter list (single, multiple, next N unread) and from the Library context menu.
3. Offline reading must work with the network disabled; the reader must prefer local files.
4. Settings > Downloads: max concurrent (default 2), auto-download next chapter, keep files after reading (default on), optional .cbz compression, link to Data and storage.
5. Drag-and-drop .cbz/.zip/image folder: use the engine's local source if engine-api-notes.md confirms it, else implement a minimal local reader; show the item in a "Local" source in Browse.
6. Local source folder (FR-DL-08): Settings points at a folder of CBZ/ZIP/image folders; index subfolders/archives as manga, inner image sets as chapters; Rescan + auto-scan on start; titles open in the reader.
7. Smart downloads (FR-DL-09): download next N while reading (default 0), auto-delete after read (default off, ConfirmDialog), keep last N per manga (0 = keep all), global storage cap with 90% threshold warning and clear refusal past the cap. Free-space check still runs first.
8. Data saver (FR-SET-11): lower-quality pages where supported (VERIFY), skip cover preloads on metered connections, concurrency 1 while on. Default off.
9. Cache controls on /storage: page cache and cover cache sizes, Clear buttons, size limit (default 500 MB) with LRU eviction, per engine-api-notes.md on which layer owns each cache.
10. Check free space before large batches and show a clear error when full.

Verify with the eight "Done when" checks for Stage 5.
```

---

## Stage 6 — Updates

**Goal:** The app tells you when there's something new, even from the tray.

**SRS IDs:** FR-UPD-01 to 08; FR-SYS-01, 02, 03; FR-EXT-06; FR-NAV-05 (badges live).

**Planned addition (specified 2026-11-03, built in this stage):** FR-UPD-09 — Updates groups entries by **Today / Yesterday / Earlier** and offers "Mark all as read".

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
3. Closing to tray **keeps the engine running** — checks continue, in-flight downloads are unaffected, and only Quit stops the engine (FR-UPD-07, D-29); the tray menu works; the boss key hides and restores the window.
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
6. Tray: icon + menu (Open, Check for updates, Pause downloads, Quit); settings Start minimized to tray, Launch at Windows startup (app.setLoginItemSettings), Close to tray. **Closing to tray hides the window and leaves the engine running** so checks and downloads continue; only Quit stops the engine (FR-UPD-07, D-29).
7. Boss key Ctrl+Shift+H via globalShortcut: hide to tray, press again to restore.
8. Extension update checks on the same schedule feeding the Extensions badge.

Verify with the five "Done when" checks for Stage 6. Use a short test interval to prove it.
```

---

## Stage 7 — Polish and data safety

**Goal:** Statistics, backups, themes, rebindable shortcuts, About, and the remaining settings.

**SRS IDs:** FR-STAT-01 to 05; FR-DATA-02, 03, 06 to 09 (10 optional), **14, 15, 16**; FR-SET-01, 03, 04, 06, **10**; FR-ABOUT-01 to 04; FR-NAV-04, **10, 11, 12**, 09; FR-UI-08 (superseded), FR-UI-09, FR-RDR-50; FR-SYS-05; FR-ENG-01; NFR-03, 10, 11.

**Planned additions (specified 2026-11-03, built in this stage):** FR-NAV-13 (window size/position/maximized memory, clamped to the work area), FR-NAV-14 (engine-status splash: wordmark lands in the sidebar header; ~1 s minimum, ~20 s message, reduced motion, no white flash), FR-SET-08 (whole-app UI scale, not page zoom — D-54), FR-SET-09 (reduce motion, also makes reader shimmer/pulse static), FR-STAT-06 (statistics with personality: streak, 12-week heatmap, top genres, total time), FR-UI-05 (designed empty states, shared with Stages 4–6), FR-UI-07 (app-wide `?` shortcut cheat sheet, same component as the reader's), FR-UI-09 and FR-RDR-50 (two live first-run tours, built last; FR-UI-08 is superseded) and FR-DATA-13 (scheduled backups keep the last three, with the date shown on Data and storage).

**Planned additions (specified 2026-12-04, docs-only, nothing built — owner spread A1/AMOLED/storage):** FR-DATA-14 (one-click full backup: single Create backup → one zip with engine backup + yomuverse.db including history + settings.json; confirm sheet states scope; optional include-downloads with size estimate; restores through FR-DATA-07 — **tour anchor: backup**), FR-DATA-15 (import from Mihon/Tachiyomi: accept `.tachibk` or engine format (**VERIFY** against a real file), map titles/categories/read state/history, pre-import preview of mapped/unmatched/skipped, unmatched listed never dropped, offer to install missing sources, never overwrite data-location.json), FR-DATA-16 (storage manager: per-manga sizes in Downloads, clear cache already FR-DATA-05, delete downloads for read chapters with ConfirmDialog, total size before confirm), FR-SET-10 (AMOLED black: pure `#000000` surfaces, off by default, choosing Light clears it; accent stays FR-SET-01). **Tours, splash and the GitHub Final Stage stay last.**

**Deliverables**
- Statistics screen (cards, status donut, top genres, reading-time chart with 7/30/90 range, top 5 manga, recent activity, streaks).
- Backup/restore (engine backup + `yomuverse.db` + `settings.json`, downloads excluded), auto-backup schedule, history list, pre-restore safety backup.
- Settings: Appearance (Dark/Light/System, accent, font scale, sidebar style), rebindable Shortcuts table with conflict detection and reset, Downloads, Content, Advanced (engine status, debug, GPU toggle, re-run setup, reset, clear data).
- About screen with credits, licenses, disclaimer, diagnostics.
- Window state memory, minimum window size, auto-collapse under 1200 px, titleBarOverlay controls.
- **Startup splash (FR-NAV-14), before the tours:** engine-status driven (cold start and Task-Manager reopen only, never after the wizard or with the engine already running); CSS-gradient glow + pulsing mark; on ready the wordmark glides into the sidebar header (collapsed: mark only); ~1 s minimum, ~20 s message, 60 s failure screen still applies, reduced motion is a plain fade, `SURFACE_HEX` over the caption strip, `YOMUVERSE_E2E=1` skips it.
- **Sidebar width + narrow-window behaviour (FR-NAV-10, 11, 12):** drag-to-resize with a persisted width and double-click reset; overlay sidebar on narrow windows; a lowered minimum window size chosen from real layout testing.
- Accessibility pass: contrast, focus rings, hit targets, reduced motion.
- **Two first-run tours (FR-UI-09, FR-RDR-50), built LAST in this stage:** one generic live overlay over the real controls; the app tour is offered once after the wizard (Extensions in at most 5 steps, then the grouped sidebar in 4) and the reader tour runs once on the first ready chapter (at most 5 steps). No screenshots, no separate animation; targets are `data-tour` anchors; seen flags in `settings.tours` written whole (D-61); replay from Settings/About and the reader drawer; a collapsed or overlay sidebar is expanded transiently without saving it (D-42); both are disabled when `YOMUVERSE_E2E=1`.

> **Note — FR-NAV-10, 11 and 12 are one design and MUST be implemented together, not independently.** Resizable sidebar + overlay mode + a lower minimum window size are the three parts of one coherent narrow/half-screen window experience; testing any one in isolation will not validate the combined behaviour (a resized-narrow window has to trigger overlay, and overlay at the new minimum has to stay usable).


**Done when**
1. A backup created on one machine restores the library, categories, progress, favourites, and settings on another, with downloads absent and clearly stated as excluded.
2. A failed restore leaves the previous state intact.
3. Every default shortcut can be rebound and conflicts are caught.
4. Light theme renders every screen correctly.
5. Statistics numbers match the underlying events for a hand-checked sample.
6. All screens pass a keyboard-only walkthrough.
7. Sidebar resize + overlay + lowered minimum work as one unit: the width persists across a restart and double-click resets it; a narrow or resized-narrow window switches the sidebar to overlay (backdrop click and Esc close it, focus stays trapped while open); the new minimum is verified at 100 % and 150 % scaling with overlay active below it.
8. Both first-run tours meet their acceptance boxes in `info/STAGES.md`: each appears once, Skip and Done both mark it seen, replay works, a missing-target step is skipped, no tour appears on an error screen or the engine gate, the caption buttons stay clickable, and the Stage 7.5 E2E run is unaffected.
9. The startup splash meets its acceptance boxes: no splash after the wizard; a cold start lands the wordmark in the sidebar header; a Task-Manager reopen shows it again; the collapsed variant lands mark-only; no white flash or caption band; the ~20 s message and the 60 s failure screen still work; reduced motion is a plain fade; `YOMUVERSE_E2E=1` skips it.

**Prompt**
```
STAGE 7 — Polish and data safety.
Implement SRS IDs: FR-STAT-01..05; FR-DATA-02,03,06..09; FR-SET-01,03,04,06; FR-ABOUT-01..04; FR-NAV-04,09,10,11,12; FR-UI-08 (superseded), FR-UI-09, FR-RDR-50; FR-SYS-05; FR-ENG-01; NFR-03,10,11.

1. Statistics (/statistics) per FR-STAT from events/reading_time and engine data; range selector 7/30/90 days; nothing recorded in Incognito.
2. Backup/restore on /storage per FR-DATA-06..09: zip with engine backup + yomuverse.db + settings.json; downloads and caches excluded and labeled so; auto-backup Off/Daily/Weekly with keep-last-N and folder; history list with Restore/Delete; automatic safety backup before any restore; restore is transactional with rollback. **data-location.json is NOT in the archive and is regenerated from the destination the user picks on restore (FR-DATA-06, FR-DATA-07).** Extend with FR-DATA-14 (one-click Create backup with confirm sheet + optional include-downloads size estimate; history included) and FR-DATA-15 (Mihon/Tachiyomi import with pre-import preview; unmatched listed, never dropped; offer missing-source install; never overwrite data-location.json).
2a. Storage manager (FR-DATA-16): per-manga sizes in Downloads (top consumers first); delete downloads for read chapters (one title or all, ConfirmDialog — permanent); total selected size shown before confirm. Extends FR-DATA-04.
2b. AMOLED black (FR-SET-10) in Appearance: pure `#000000` surfaces, off by default, choosing Light clears it. Accent stays FR-SET-01.
3. Data-folder move (FR-DATA-03) — this is where it lives now: stop engine, copy, verify sizes/checksums, update data-location.json, restart engine, only then offer to delete the old folder, rollback on any failure. Unit-test the move and rollback logic (NFR-15).
4. Downloads-folder change (FR-DATA-02) with optional move of existing downloads.
5. Settings: Appearance (Dark/Light/System, accent, font scale 80-130%, sidebar style), Keyboard shortcuts (rebindable table, record-a-key, conflict detection, reset to defaults, Esc fixed), Downloads, Content, Advanced (engine status pill, debug mode, GPU acceleration toggle with restart, update channel, Re-run setup, Reset to defaults, Clear app data with typed confirmation).
6. About (/about): **logo-full.png** full lockup, versions (app, engine, runtime), Check for updates (wired in the **Final Stage: GitHub release and auto-updater**), Open data folder, View logs, Copy diagnostics (no personal data), credits and licenses list generated at build time, disclaimer text from FR-ABOUT-04.
7. Window and sidebar — implement FR-NAV-10, 11, 12 **together**: remember size/position/maximized; drag-to-resize sidebar (64 px min, ~400-480 px cap and never >~40 % of window width, width persisted in settings.json, double-click resets to 264 px); below the chosen width threshold the sidebar floats over a blurred/dimmed backdrop instead of pushing content, closed by backdrop click or Esc; test the whole layout, then choose and document the new minimum window size (no longer 1100x700) at 100 % and 150 % scaling, with overlay mode guaranteed below it; titleBarStyle hidden with titleBarOverlay.
8. Accessibility: contrast >= 4.5:1, visible focus rings, hit targets >= 32 px, prefers-reduced-motion respected. Light theme for every screen.
9. Startup splash (FR-NAV-14), after item 7 and **before the tours**: engine status decides visibility (cold start / Task-Manager reopen only); CSS-gradient glow + pulsing `logo-mark`; on ready the pulse stops, "YomuVerse" slides out and the lockup glides into the sidebar header (collapsed: mark only) while the shell fades in; ~1 s minimum; ~20 s "taking longer than usual"; the 60 s failure screen still applies; reduced motion is a plain fade; `SURFACE_HEX` over the 64 px caption strip (reconcile with the `#050B1F` window background); `YOMUVERSE_E2E=1` skips it.
10. Two first-run tours (FR-UI-09, FR-RDR-50) **LAST**, after item 7 and the splash, before Stage 7.5: one generic live overlay over real `data-tour` targets; an offer card after the wizard; Extensions in at most 5 steps then the grouped sidebar in 4; a reader tour on the first ready chapter in at most 5 steps; `settings.tours` written whole (D-61); Skip counts as seen; replay in Settings/About/drawer; transient sidebar expand never saved (D-42); `YOMUVERSE_E2E=1` disables both. **Tour anchors for the 2026-12-04 pass cover only backup (FR-DATA-14), global search (FR-BRW-10, Stage 4) and the command palette (FR-CMD-04, Stage 4)** — no other new feature gets a tour step.

Verify with the Stage 7 "Done when" checks.
```

---

## Stage 8 — Ship

**Goal:** A clean installer anyone can run, with a public variant that is safe to share.

**SRS IDs:** SRS 6.4 (installer); FR-SYS-04; FR-ABOUT-05, 05a to 05e; SYS-08, **SYS-15**; NFR-12, NFR-15; SRS 8.2 (build variants); SRS 12.1 (MVP checklist); remaining P1 gaps; D-69.

**Deliverables**
- **Background engine (SYS-15) — the FIRST item, built last before packaging:** the app's main process in the tray plus the engine it manages (never a Windows service); window close only hides; Quit stops the whole engine tree (D-14); "Keep running in the background when the window is closed" setting with the default as an **open question** (recommendation ON); a second launch raises the hidden window (D-58); same-PID reopen with no splash; installer and uninstaller (and the final-stage updater) stop both and wait; no idle-timeout kill; Stage 7.5 does a real Quit and asserts no engine process remains.
- electron-builder NSIS installer (per-user, directory choice, desktop and Start menu shortcuts, icon, no data deletion on uninstall).
- **No updater in this stage.** Auto-update moved to the Final Stage below; it is locked until the owner says they are pushing to GitHub.
- Runtime trimmed with `jlink` if the installer exceeds about 350 MB.
- Two build scripts: `dist:private` (uses `seed-repos.json`) and `dist:public` (no seed file, adult off, placeholder art, Community off).
- Smoke test (app starts, engine ready, GraphQL ping) and the unit tests from NFR-15.
- Written QA checklist and known-issues list; README with build steps.

**Done when**
1. The installer works on a clean Windows 11 machine with no Java or other prerequisites.
2. Uninstalling leaves the Data and Downloads folders intact.
3. `dist:public` output contains no seed repos and no real manga art, and the app starts with adult content off and an empty repo list.
4. The full SRS 12.1 checklist passes on the installed build.
5. **Background engine (SYS-15):** closing the window leaves the engine on the same PID; the window-close setting exists with the recorded default; a second launch raises the hidden window; the installer/uninstaller (and the final-stage updater) stop the tray app and the engine before replacing files; reopening attaches with no splash; `npm run e2e` performs a real Quit and leaves no engine process.

**Prompt**
```
STAGE 8 — Ship.
Implement SRS 6.4; FR-SYS-04; FR-ABOUT-05; SYS-08; SYS-14; FR-EXT-09 (now P2); NFR-12; NFR-15; build variants per SRS 8.2.

1. electron-builder NSIS config: appId com.ogunmuyiwajonathan.yomuverse, productName YomuVerse, per-user install, allowToChangeInstallationDirectory, createDesktopShortcut always, createStartMenuShortcut, shortcutName YomuVerse, icon resources/icon.ico, deleteAppDataOnUninstall false; bundled runtime and engine as extraResources. The bundled engine stays pinned to v2.4.2366 with its SHA256 in the build config (SYS-14, D-26).
6. Local extension install (FR-EXT-09, P2): dialog filter `.jar` ONLY. `.apk` files fail with java.lang.VerifyError because the engine loads extensions on the JVM. GraphQL multipart upload to installExternalExtension with the Upload declared as a TOP-LEVEL variable; no REST route exists. Untrusted-code warning naming the file first. Copy the recipe verbatim from docs/engine-api-notes.md §6.1.
2. **No updater here.** electron-updater, release hosting and the Check for updates flow are the Final Stage; they start only when the owner says they are pushing to GitHub. The FR-ABOUT-05a..05e rules stay in the SRS and move with them.
3. Measure installer size; if above ~350 MB, trim the runtime with jlink and report before/after.
4. Scripts: dist:private (includes seed-repos.json from a local path) and dist:public (no seed file, ADULT_DEFAULT false, FEATURE_COMMUNITY false, placeholder art only). Prove the public build has no seed repos and no real manga art.
5. Tests per NFR-15 (auto-scroll math, migrations, key mapping, settings validation, folder-move logic) plus a smoke test: start app, wait for engine ready, GraphQL ping.
6. Write docs/QA-checklist.md (the SRS 12.1 items plus install/uninstall checks) and docs/KNOWN-ISSUES.md; update README with build steps. Release steps and SmartScreen/antivirus notes belong to the Final Stage.
7. Verify the engine jar SHA256 at build time and at launch against the pinned v2.4.2366 value; a mismatch must fail loudly (SYS-14, D-26).
8. Background engine (SYS-15, D-69) **FIRST**, before the installer: tray app + managed engine (not a service); window close hides, Quit stops the engine tree (D-14); "Keep running in the background when the window is closed" with the default left as the recorded open question; second launch raises the hidden window (D-58); same-PID reopen with no splash; installer and uninstaller (and the final-stage updater) stop both and wait; no idle-timeout kill; the E2E suite does a real Quit and asserts no engine process remains.

Verify with the five "Done when" checks for Stage 8 plus item 6 above (local .jar install) and item 7 (hash verification). The updater is not part of this gate.
```

---

## Stage 9 — Backend (later)

**Goal:** Optional online features without breaking local-first.

**SRS IDs:** FR-COM-04…11 (community); FR-NSFW-06; sync and Trending still need their own SRS sections.

**Scope (cut into three steps on 2026-11-05)**

- **9a — Community UI on the mock.** Title and chapter threads keyed by `sourceId:mangaId[:chapterId]`, sorting, one-level replies, spoiler-closed bodies, composer with a kept draft, report, block/mute and the signed-out read-only state. No backend, no accounts. This is the first step and the only one that can start now.
- **9b — Discussions backend.** Real threads behind the same `CommunityApi`, anonymous device identity for reads, rate limits, report queue, 18+ gating, and the privacy policy that says what is stored and for how long.
- **9c — Accounts, moderation and privacy.** Optional sign-in, account export and deletion, moderator tools, published policy pages.

Reading never requires an account, and no community call may block Details, the reader or the offline app. **Explicitly out of this cut:** reading sync, Trending and opt-in analytics — they are not community features and need their own SRS sections.

**Before starting 9b:** write and publish the privacy policy (what is stored, retention, export, deletion), then the backend contract. Do not begin from the old outline.

---

## Final Stage — GitHub release and auto-updater 🔒

**Status:** locked. Do **not** create the GitHub repo, workflow file or release until the owner says they are pushing to GitHub. Until then: local git only.

**Order:** last, after Stage 7's splash and tours, Stage 8's background engine and installer, and Stage 9.

**SRS IDs:** FR-ABOUT-05, 05a–05s (**05f–05s**: floating icon, sidebar signals, update panel, launch card, download policy, notifications, offline gating, Settings rows, state store, mock-first build order); FR-ABOUT-02; FR-SYS-01; FR-SET-06; SYS-15.

**Tasks, in order**

1. **a.** Create the GitHub repo through MCP — public releases repo; **ask the owner whether to use a separate releases-only repo so the source stays private** first.
2. **b.** Install `electron-updater`; add electron-builder `publish` (`github`, owner `ogunmuyiwajonathan`, repo as chosen). NSIS, `oneClick: false`, `deleteAppDataOnUninstall: false`.
3. **c.** Main-process module: `autoDownload: false`, `autoInstallOnAppQuit: true`, check 5 s after launch only when `app.isPackaged`; check/download/install IPC; forward checking / available / none / progress / ready / error to the renderer.
4. **d.** Preload `window.updater` (`check`, `download`, `install`, `on`), `contextIsolation` on.
5. **e.** UI, built mock-first against the updater store (FR-ABOUT-05k), connected to the real events only after (c) lands — no UI rework: floating update icon (05f), sidebar dots and the version line (05g), anchored update panel (05h, 05m), launch What's-new card (05n, 05o), OS notification (05p), offline gating (05q) and the Tray & updates rows (05r). The full behaviour of each is in `info/STAGES.md` under "Update UI (task e in detail)".
6. **f.** GitHub Actions on tag `v*`: windows-latest, `npm ci`, build, `electron-builder --win --publish always`, `GH_TOKEN: secrets.GITHUB_TOKEN`, `permissions: contents: write`.
7. **g.** README release procedure: `npm version patch`, `git push`, `git push --tags`.
8. **h.** Test plan: install v0.1.0 from the installer, publish v0.1.1, verify detect → download → install → relaunch and that library, settings and downloaded manga survive.

**Constraints:** installed NSIS build only (not dev or portable); version strictly higher; releases not draft or pre-release; no code signing in v1 (SmartScreen warning accepted); user data folder never touched; stop and wait for the engine before `quitAndInstall`, back up engine data on an engine bump. The app never restarts itself (only the user's Restart to update, or the next quit — FR-ABOUT-05l); the update check never blocks or delays startup, and offline is a normal state, not an error (FR-ABOUT-05q).

---
## Dependency and order notes

- Stages 0 to 4 are strictly sequential.
- The Pre engine spike (Step A) can change later stages. If the engine behaves differently from the SRS, update the SRS and this roadmap before continuing.
- Stages 5, 6, and 7 are mostly independent and may be reordered; recommended order is 5, 6, 7 because offline and notifications matter more day to day than statistics.
- After Stage 4, use the app for real reading for a few days and write down what annoys you. Feed that into Stage 5 onward before building further.

## Change log

| Version | Date | Notes |
|---|---|---|
| 0.1 | 2026-10-12 | First roadmap cut from SRS 0.1 |
| 0.2 | 2026-10-14 | Applied decisions D-01 to D-11: new engine spike (today's **Pre**, Step A) as a gate that runs **before** Stage 0 code; Stage 1 split into 1a (engine), 1b (storage) and 1c (first launch); data-folder move moved to the Polish stage (D-06); Stage 0 gained the throwaway scroll spike and Vitest wiring (D-10, D-11); shared prompt header now states the engine auth/repo-ownership/routing rules; `bootstrap.json` renamed `data-location.json` throughout |
| 0.3 | 2026-10-15 | **Engine spike (Pre) closed; plan v0.5.** The spike marked complete with its answers in `docs/engine-api-notes.md`. Applied D-13…D-29: KCEF off by default (SYS-13/FR-SET-06), process-tree kill on exit (SYS-04), safe-at-rest `server.conf` + post-start 401/loopback self-test (SYS-02), group sources by extension with a language filter defaulting to English (FR-BRW-01/FR-EXT-01), three-state NSFW (FR-NSFW-01/03), engine-owned caches (FR-DATA-05), NFR-01 retargeted to a measured ~15 s with a 60 s hard timeout, D-05 confirmed, **`.jar`-only local install demoted to Stage 8 P2**, source-availability guard (FR-BRW-08), missing-extension badge (FR-LIB-11), **engine pinned to v2.4.2366 + SHA256 (SYS-14)**, exact CSP (SYS-06a), exit diagnostics (SYS-09), and closing-to-tray keeps the engine alive (FR-UPD-07). Stage 0 is now unblocked |
| 0.4 | 2026-10-16 | **Reader additions, owner-approved wording, docs only — nothing implemented.** Stage 3 now carries the amended FR-RDR-10/11/18, the new FR-RDR-07 (horizontal mode, P1 after the checks pass) and FR-RDR-33/34 (P1), plus the FR-RDR-06a/06b split (brightness + night tint P1, invert + brighten P2). `useAutoScroll` is built axis-aware from the start with unit tests for both axes; horizontal performance is measured in Stage 3 because the Stage 0 spike only tests vertical |
| 0.5 | 2026-10-18 | **Doc-audit corrections (docs only, no code).** The scroll spike is the **Stage 3 entry gate**, not a Stage 0 deliverable (D-34): the "throwaway git-ignored `spike/` page, delete it on pass" method is replaced by the in-app harness (`/dev/scroll-spike`, one command `npm run spike`), committed evidence under `docs/evidence/spike/`, and the pre-registered bar in `info/STAGES.md` — this roadmap now restates no spike numbers and points at STAGES.md as authoritative. Stage 0's outcome line and Stage 1b's contents no longer say "bootstrap" (the file is `data-location.json`), and Stage 3's name now includes horizontal mode (FR-RDR-07) |
| 0.6 | 2026-10-19 | **Stage labels renumbered to match the tracker (docs only).** The engine spike — previously labelled Stage 1a — is now **Pre (Step A)**, matching `info/STAGES.md`. Stage 1 is split as **1a = Engine** (sidecar, loopback, auth, repo reconcile) and **1b = Storage** (SQLite, settings, data-location pointer, GraphQL client, logging). The combined engine-and-storage section keeps both halves under one heading because its deliverables, its eleven "Done when" checks and its prompt interleave them. Touched: the stage table, the Pre and 1a/1b section headings, both prompt headers, the dependency note, and the 0.2 row's D-06 reference; the 0.3 row's "Stage 1a closed" was reworded so it reads as the spike, not the engine stage |
| 0.7 | 2026-11-05 | **Continuous chapters planned after submission (FR-RDR-51, D-66) — docs only, no code.** Stage 3's v1 behaviour is unchanged: FR-RDR-15's manual "Next: Ch N" card, no countdown, no automatic switch. After submission, FR-RDR-51 appends chapter N+1 to the same reading surface behind a labelled divider, keeps the chapter label/counter/scrubber on the chapter in view, bounds the decoded-image window to that chapter, marks each chapter read at its own last page, gives N+1 its own resume record, orders through FR-RDR-49 and offers a global On/Off drawer toggle. It reuses the existing page fetch and next-chapter preload; six unchecked acceptance boxes Q1–Q6 live in `STAGES.md`. No build step is added to Stage 3. The roadmap change log had no rows for the 2026-11-03/04 planned additions — recorded as a gap, not backfilled |
| 0.8 | 2026-11-05 | **Corrected the 2026-11-03 auto-scroll note (docs only).** D-53's hold is lifted for item P only and its re-entry condition was met on 2026-11-03 by the fixture window-policy run over the real Reader (a real 100+ page chapter re-run stays welcome and box P keeps that wording); Turbo 1200 stays held. The note previously said the lift was "not marked lifted yet". No code |
| 0.9 | 2026-11-06 | **Stage 9 re-cut into 9a/9b/9c (docs only).** 9a community UI on the mock (`CommunityApi`, seeded data): title/chapter threads keyed `sourceId:mangaId[:chapterId]`, sorting, one-level replies, spoiler-closed bodies, composer with kept draft, report, block/mute, signed-out read-only state — the only step that can start now. 9b discussions backend behind the same interface: anonymous device identity for reads, rate limits, report queue, 18+ gating, privacy policy first. 9c optional sign-in, account export/deletion, moderator tools, policy pages. FR-COM-06…11 govern; reading never requires an account and no community call may block Details, the reader or the offline app. Reading sync, Trending and opt-in analytics are out of this cut |
| 0.10 | 2026-11-06 | **Stage 4.5 — Discover specified (FR-DSC-01..15, D-67) — docs only, no code.** Fractional stage after Stage 4 (panel reuses Stage 4 library/progress; no renumbering, D-62 precedent). Browse gains an opt-in `Discover | Sources` tab over AniList's public read-only catalogue: main-process requests, CSP unchanged, covers through the existing cache, honest Trending/Popular/Top rated labels with "via AniList" credit, featured carousel + genre chips, "Latest from your sources" per-source progressive fill, "Where to read it" panel (Checking/Found/Continue Ch N/Not in your sources yet/Search manually) with a local portable match record, 18+ on the existing Content switch, shared failure states, typed `DiscoveryProvider` + fixture demo on `/dev/discover-fixture`. LATER: MangaDex row, backend provider (Stage 9 gate + fallback), Downloaded state. Privacy wording sweep listed for when the real provider ships |
| 0.11 | 2026-11-06 | **Stage 4.5 Discover v1 scope revised (FR-DSC-16..20, D-68) — docs only, no code.** v1: info panel on card click (alternate titles, rating, format/status/origin, genres, synopsis + Read more, Official links) with one **"Find in my sources"** button landing on Sources Search prefilled; debounced search (~400 ms, min 3 chars); origin chips All/Japan/Korea/China; genre/tag chips; trending/popular/top rated; no-sources onboarding with three plain steps and no site names. Phase 2 (specced, not built): "Where to read it" panel, "Search manually" with a local portable match record, "Latest from your sources", MATCH-RATE CHECK. Demo carries `SourceMatcher` + a labelled "Preview of a later version" panel. Backend provider, MangaDex row and Downloaded state stay LATER |
| 0.12 | 2026-11-06 | **Stage 7 splash + Stage 8 background engine specified (FR-NAV-14 expanded, SYS-15 expanded, D-69) — docs only, no code.** Splash is engine-status driven (cold start and Task-Manager reopen only; never after the wizard — step 2 starts the engine and gates Continue on `ready`; never with the engine already running; never on an in-app crash), lands the wordmark in the sidebar header (~1 s minimum, ~20 s message, 60 s timeout still applies, reduced motion plain fade, `SURFACE_HEX` over the caption strip, `YOMUVERSE_E2E=1` skips it), and is built **before** the tours. Stage 7.5 prerequisite now skips the splash too. Background engine is the **first Stage 8 item, built last before packaging**: tray app + managed engine (not a Windows service), Quit stops the tree (D-14), close only hides, window-close setting with an **open default** (recommendation ON), launch-at-startup OFF, installer/updater/uninstaller stop both and wait, second launch raises the hidden window (D-58), same-PID reopen with no splash, no idle-timeout kill, real-Quit E2E assertion |
| 0.13 | 2026-11-06 | **FR-DSC-21 added — the Discover search box had no requirement row — docs only, no code.** Debounced ~400 ms with a 3-character minimum, no request per keystroke, a short term keeps the current rows, search respects origin/genre/18+, same three states, "No matches" is an empty state |
| 0.14 | 2026-11-08 | **Sidebar order changed (D-70) — Browse moved directly under Library, Ctrl+1..6 renumbered.** Group 1: Library (Ctrl+1), Browse (Ctrl+2), Updates (Ctrl+3), Recent (Ctrl+4); Downloads and Extensions keep Ctrl+5/Ctrl+6. One source of truth (`nav.ts` + `shortcuts.ts`), routes/icons/badges unchanged, built-app check at 100 %/150 % in `docs/evidence/nav/20261108/` |
| 0.153 | 2026-12-01 | **Auto-updater moved to a locked Final Stage — docs only, no code.** Owner order: GitHub release and auto-updater are the final stage, after the splash, tours, tray engine and everything else, and start only when the owner says they are pushing to GitHub. Stage 8 in STAGES/ROADMAP no longer delivers or gates an updater; a new **Final Stage: GitHub release and auto-updater** section records tasks a–h in order (public releases repo through MCP with the separate-repo question, `electron-updater` + publish block, main-process module, preload bridge, UI, tag workflow, README release procedure, install test), the constraints (installed NSIS only, strictly higher version, no draft/pre-release, no v1 signing, user data untouched) and a locked-until-instruction status. SRS FR-ABOUT-02/05/05e, FR-SYS-01 and the packaging table now point to the Final Stage. No repo, workflow file or updater code created. |
| 0.154 | 2026-12-04 | **Final Stage update behaviour specified (FR-ABOUT-05f–05s) — docs only, no code.** Owner follow-up to 0.153: the locked Final Stage now carries the full update UI and policy, mock-first so it can be built before a release exists. **05f** floating circular download-icon button (only while an update waits, app-wide bottom-right, hidden in the reader, draggable within the window, clamps to bounds, snaps to the nearest edge, position persisted, soft pulse until first opened, progress ring while downloading). **05g** accent dot on the sidebar Settings item and the Tray & updates tab, and `v0.0.1 · Update available` in the version line. **05h** panel as an anchored popover, not a modal: version → version, date, size, markdown release notes in a capped scroll region, Download → progress percent → Restart to update, View on GitHub / Later / Skip this version, error plus Retry, downloads-in-progress warning on restart, user data never touched. **05i** Settings placement — Tray & updates gets auto-check, last checked, channel and a mirrored Restart button; Advanced gets only Check for updates plus last checked, no second app-restart control, and the "arrive with the release channel" hint is removed once wired. **05j** one updater store every surface reads from. **05k** mock-first build with a dev-only state switch; the Final Stage only connects `electron-updater` events. **05l** download policy — check after launch once idle then every few hours (`latest.yml`), `autoDownload` off by default, "Download updates automatically" never while chapters download, install only on Restart to update or next quit, never self-restart, critical releases get a louder prompt but still wait for the user. **05m** panel closes on outside click, Esc or the icon; closing does not stop a download; progress ring. **05n** launch What's-new card after the splash on an idle main page, Download / Later / Skip / X / Esc, never in the wizard, tours, splash, reader or over another popup, deferred past an active tour, and an "Updated to X" card once after upgrading. **05o** Later at most twice per version then icon only; Skip stores `skippedVersion`, silences the card and the notification, keeps a dimmed icon, and a newer release clears the skip. **05p** native OS notification once per release only when minimised or in the tray, never for a skipped version. **05q** online gating on `navigator.onLine` plus a failed-request fallback: silent when offline, Tray & updates shows an offline line with a disabled Check button, one debounced silent check on reconnect, an interrupted download pauses as "Waiting for connection" with Retry, and startup is never blocked. **05r** Tray & updates rows (auto-check on, auto-download off, launch prompts on, Reset skipped version, last checked, channel). **05s** store fields offline/skipped/`dismissedCount`/`lastNotifiedVersion`/`lastCardShownVersion` and count, with the dev switch simulating offline, available, downloading, ready, error and skipped. STAGES gained an "Update UI (task e in detail)" section with 13 numbered groups, constraints and 12 new acceptance boxes; ROADMAP task e and constraints restated. Still local git only — no repo, workflow, updater code or release created. |
| 0.155 | 2026-12-04 | **Priority A1–A5, library polish and QoL staged — docs only, no code.** Owner spread across existing stages: Stage 4 gains FR-BRW-06 promoted to P1 + FR-BRW-10 (global search; Browse **All sources** mode + palette **Search all sources**; **Ctrl+K stays the palette**), FR-DET-12 (migrate source with progress + chapter-mapping preview), FR-LIB-16 (sort adds **latest chapter**; filters acceptance for downloaded/unread/completed), FR-LIB-08 extended (private mode chip + reader pill + optional launch default) and FR-CMD-04 (palette actions: Search all sources, Create backup, Open Data folder, Go to Library, Go to Downloads, Toggle Incognito, Pause all downloads). Stage 5 gains FR-DL-08 (local source folder), FR-DL-09 (smart downloads) and FR-SET-11 (data saver). Stage 7 gains FR-DATA-14 (one-click full backup), FR-DATA-15 (Mihon/Tachiyomi import), FR-DATA-16 (storage manager) and FR-SET-10 (AMOLED black); accent colour already ships as FR-SET-01. Tour anchors cover only backup, global search and the palette. Tours, splash and the GitHub Final Stage stay last. Reader upgrades live only in `info/BACKLOG.md` under “Reader upgrades (unscheduled)” — no IDs, no stage slot |
