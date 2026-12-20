# YomuVerse — Software Requirements Specification (SRS)

| | |
|---|---|
| **Product** | YomuVerse — desktop manga reader for Windows |
| **Document version** | 0.8 |
| **Date** | 2026-12-04 |
| **Owner** | Jonathan Ogunmuyiwa |
| **Audience** | Owner, Claude (architecture and prompts), OpenCode (implementation agent) |
| **Location in repo** | `info/YomuVerse-SRS.md` |
| **Next gate** | **Stage 0 — Foundation.** Stage 1a is complete (`docs/engine-api-notes.md`); remaining open items are listed in its §8 |

---

## 1. Introduction

### 1.1 Purpose
This document defines what YomuVerse must do and the constraints it must respect. It is the single source of truth for implementation. Where a mockup in `info/` conflicts with this document, **this document wins** (see section 11, Design Overrides).

### 1.2 Product summary
YomuVerse is a local-first desktop manga reader inspired by Mihon (Android). It lets a user install source extensions, browse and search manga, read with a first-class auto-scroll reader, keep a library with categories and favourites, download chapters for offline reading, and receive notifications when new chapters appear. All user data lives on the user's own laptop, in folders the user can choose.

### 1.3 Scope
**In scope (v1):** Windows 10/11 x64 desktop app; extension-based sources via a bundled Suwayomi-Server; library, updates, recent, browse, reader, downloads, categories, statistics, data and storage, settings, extensions management, 18+ content gate, About page, tray behaviour, auto-update (**Final Stage only, locked until the owner says they are pushing to GitHub**), and a feature-flagged Community UI demo (likes and comments, mock data only).

**Out of scope (v1):** accounts and sign-in, cloud sync, Trending, real likes/comments, tracking services (AniList/MAL), plugin system of our own, translation/OCR, mobile apps, macOS/Linux builds, and any content hosting by us.

### 1.4 Definitions
| Term | Meaning |
|---|---|
| **Extension** | A Mihon/Tachiyomi-style source package, distributed through a repository index (`index.min.json`) |
| **Repo** | A URL pointing to an extension index |
| **Suwayomi-Server** | Open-source server that runs Tachiyomi extensions on desktop (JVM) and exposes a GraphQL API |
| **Sidecar** | A helper process (Suwayomi-Server) started and stopped by the Electron main process |
| **Library** | Manga the user has added to track |
| **Favourite** | A separate heart flag on a manga, independent of the Library |
| **Category** | A user-created shelf (for example Reading, Plan to read) |
| **Incognito** | Mode in which no history or progress is recorded |
| **Webtoon mode** | Continuous vertical scrolling reader |
| **Data folder / Downloads folder** | The two user-selectable storage locations (section 4.13) |

### 1.5 Conventions
- Requirement IDs look like `FR-RDR-03`. Keywords **MUST**, **SHOULD**, **MAY** follow RFC 2119.
- Priority: **P0** = MVP, **P1** = v1 release, **P2** = later.
- Items tagged **VERIFY** depend on Suwayomi-Server behaviour that has not yet been checked against the current release. The implementing agent MUST confirm them (documentation, `server.conf`, GraphQL introspection) before building on them and report differences. The authoritative list is **§14.1**; answers go in `docs/engine-api-notes.md`.

### 1.6 References (in `info/`)
- `info/README.md` — map of what to take from each reference file
- YomuVerse mockup boards (Browse/Search, Manga details/Chapters, Reader, Download queue/Categories/Statistics, Data and storage, Settings/First launch)
- Third-party references (idea sources only): Houdoku shortcuts table, Komga reader, Seanime details page
- Logo set: `resources/icon.png`, `resources/icon.ico`, `logo-mark.png`, `logo-full.png`
- Built-in default extension stores `DEFAULT_SEED_REPOS` in `src/shared/setup.ts` (three live `index.pb` stores shipped in every build) plus optional local-only file `seed-repos.json` (not in git) whose entries are appended as owner extras

---

## 2. Overall description

### 2.1 Product perspective
YomuVerse is **our own Electron user interface on top of a bundled Suwayomi-Server**. We do not reimplement source scraping, extension loading, downloading, or library refresh. We consume Suwayomi's GraphQL API and add our own features around it.

```
+-------------------------------------------------------------+
| YomuVerse (Electron)                                        |
|                                                             |
|  Renderer (React 19 + TS + Tailwind v4 + Zustand)           |
|     |  window.api (typed IPC, contextIsolation)             |
|  Main process                                               |
|     |-- Sidecar manager: spawns bundled JRE + Suwayomi jar  |
|     |-- Own SQLite (better-sqlite3): extras                 |
|     |-- Tray, notifications, global shortcut, updater       |
|     '-- File dialogs, folder moves, backup zip              |
+-----|-------------------------------------------------------+
      |  HTTP + GraphQL on 127.0.0.1:<port> (never LAN)
      v
+-------------------------------------------------------------+
| Suwayomi-Server (JRE 21+, bundled)                          |
|  runs extensions from user's repos, library, categories,    |
|  chapters, read state, downloads, library updates, backup   |
+-----|-------------------------------------------------------+
      v
   Manga sources (via installed extensions)
```

### 2.2 Data ownership
| Data | Owner | Stored in |
|---|---|---|
| Extensions, sources, library, categories, chapters, read state, downloads, library-update schedule | Suwayomi-Server | Data folder (Suwayomi subfolder) and Downloads folder |
| Favourites, bookmarks, per-manga reader preferences, events (statistics, history), reading-time totals | YomuVerse | `yomuverse.db` (SQLite) in Data folder |
| App settings (theme, sidebar state, shortcuts, adult-content choice, update interval, window state) **and the extension repo/store list** | YomuVerse | `settings.json` in Data folder |
| Location of the Data folder itself | YomuVerse | `data-location.json` in the default Electron `userData` path (small pointer file). Machine-local; never in a backup (FR-DATA-06) |
| Engine-side copy of the repo list | Suwayomi | **Treated as a cache.** Reconciled from `settings.json` on every launch (SYS-11, SYS-12) |
| Page and cover caches | YomuVerse / Suwayomi (**VERIFY** which layer caches what) | Cache folder under Data folder |

### 2.3 User classes
| Class | Description |
|---|---|
| **Primary: owner/reader** | Reads manga daily on a Windows laptop, often with limited bandwidth; wants speed, auto-scroll, offline reading, and control over disk location |
| **Secondary: demo audience** | Clients or reviewers shown the app (Community demo mode) |

There is one local user. No roles or permissions in v1.

### 2.4 Operating environment
- Windows 11 (Windows 10 SHOULD work), x64, no GPU required.
- Developed on a CPU-only Windows 11 Home machine; all targets in section 7 are measured on such a machine.
- Internet required for installing extensions, browsing, and fetching chapters. Previously downloaded chapters MUST be readable offline.

### 2.5 Technology constraints
| Area | Decision |
|---|---|
| Shell | Electron, built with electron-vite (`react-ts` template) |
| UI | React 19, TypeScript (strict), Tailwind v4, Zustand, Framer Motion, React Router (**HashRouter** — required so `loadURL` works against `file://` in production) |
| Own data | SQLite via `better-sqlite3` (rebuilt for Electron with `electron-builder install-app-deps`) |
| Engine | Suwayomi-Server v2.4.2366 (verified) with a bundled JRE 21+ (verified: 21.0.9), launched as a child process |
| Packaging | electron-builder, NSIS installer; `electron-updater` via GitHub Releases belongs to the **Final Stage**, not Stage 8 |
| Forbidden | `localStorage`/`sessionStorage` for app data; `nodeIntegration`; remote code loading; binding the engine to non-loopback addresses |

### 2.6 Assumptions and dependencies
1. Suwayomi-Server exposes everything needed through GraphQL (library, categories, chapters, pages, downloads, extension install, repo settings, library update, backup). Gaps found during implementation are reported, not worked around silently.
2. Suwayomi ships with **no default extensions**; repos are supplied by us at first launch.
3. Extension availability and quality are outside our control. Sources break; the app MUST degrade gracefully.
4. Extension metadata is limited (title, author, artist, description, genres, status, cover). Ratings, view counts, character data, and "related" lists are **not** assumed to exist.

---

## 3. System architecture requirements

| ID | Requirement | Pri |
|---|---|---|
| SYS-01 | Main process MUST start the engine on app launch, wait for a health check, and expose its status to the UI (starting, ready, failed) | P0 |
| SYS-02 | The engine MUST be launched on a free port with `server.ip=127.0.0.1`, `authMode=BASIC_AUTH` (**enum value is uppercase — lowercase `basic_auth` is rejected**), and `server.webUIEnabled=false`. Real credentials MUST be passed as `-D` system properties only and MUST NOT be written to disk. Before every launch the app MUST rewrite `server.conf` with safe-at-rest values (`ip = 127.0.0.1`, `authMode = BASIC_AUTH`, a throwaway password) because the engine persists its config in plaintext. After the engine reports ready the app MUST **self-test**: an unauthenticated request to `/api/graphql` MUST return **401**, and the listening socket MUST be loopback-only. If either check fails the engine MUST be killed and an error surfaced — never continue in a known-unsafe state. The port MUST NOT be reachable from the network | P0 |
| SYS-02a | Because the engine requires auth, the renderer MUST obtain a working session. Image and cover loads from the engine MUST carry an `Authorization` header injected in the main process via `session.webRequest.onBeforeSendHeaders`, **scoped to the engine's loopback origin only** — never to any other request | P0 |
| SYS-02b | The engine JVM MUST be launched with an explicit `-Xmx` cap (value in `src/shared/config.ts`, default **1024 MB**). Measured on the reference laptop: browse + read-a-chapter-page completed cleanly at **1024m, 768m and 512m**, with peak RSS ~590 MB at every cap (JVM fixed overhead dominates), so the cap did not fail and the default was left unchanged. **A 100+ page webtoon chapter remains unmeasured** — re-validate in Stage 3 (`docs/engine-api-notes.md` §3.5) | P0 |
| SYS-03 | If the engine exits unexpectedly the app MUST restart it up to 3 times, then show an error screen with "Retry", "View logs", and "Copy diagnostics" | P0 |
| SYS-04 | On app quit the engine MUST be terminated cleanly, with no orphan Java processes. The engine is known to spawn a **process tree** (a `java` launcher plus a JCEF/CEF child), so the app MUST track the spawned pid and terminate the whole tree (`taskkill /PID <pid> /T /F` on Windows), both on exit and as an orphan-cleanup pass on the next launch | P0 |
| SYS-05 | Engine paths (data, downloads) MUST be passed at launch from the user's settings; changing them requires a controlled engine restart (FR-DATA) | P0 |
| SYS-06 | The renderer MUST NOT talk to the engine directly with unrestricted access; GraphQL calls go through a typed client in the renderer targeting the loopback URL provided by main, with CSP limiting connections to that origin plus the image hosts needed for covers/pages | P0 |
| SYS-06a | **CSP is exact, not permissive.** Because the engine proxies chapter pages and covers (verified: `fetchChapterPages` returns engine-relative `/api/v1/**` paths — `docs/engine-api-notes.md` §3.6), the renderer needs **no third-party image host at all**. The CSP MUST set `img-src 'self' http://127.0.0.1:<port>` and `connect-src 'self' http://127.0.0.1:<port>` and nothing broader. The port is dynamic, so main MUST inject the live port into the policy. Relaxing either directive to work around a missing header is forbidden (SYS-02a) | P0 |
| SYS-07 | `contextIsolation: true`, `nodeIntegration: false`, sandboxed renderer, typed `window.api` bridge; every IPC channel validated | P0 |
| SYS-08 | The app MUST be single-instance; a second launch focuses the existing window | P1 |
| SYS-09 | A central logger writes rotating log files (max 5 files, 2 MB each) to the Data folder; "View logs" opens the folder. **On every unexpected engine exit the app MUST record the process exit code and the last 50 lines of engine log output**, so a silent death (already observed once during Stage 1a, with no stack trace and no `hs_err_pid*.log`) is at minimum diagnosable | P1 |
| SYS-10 | All persistent app code paths MUST go through a **data layer** (repository modules), never ad-hoc storage calls, so a sync layer can be added in Stage 9 without touching UI | P0 |
| SYS-11 | The extension repo/store list is owned by **YomuVerse** and lives in `settings.json` (key `repos`). The engine is treated as a cache of it | P0 |
| SYS-12 | On **every** launch, once the engine is ready, YomuVerse MUST reconcile `settings.json` `repos` into the engine: any repo/store present in settings but missing from the engine MUST be re-added via `addExtensionStore(indexUrl:)`. This exists because **engine 2.3+ migrates the old "repos" model to "Extension Stores" and may drop entries on upgrade** (**the exact drop behaviour could not be reproduced in Stage 1a — it needs a real 2.3→2.4 upgrade; see `docs/engine-api-notes.md` §8**) | P0 |
| SYS-13 | The engine's embedded CEF browser (`server.kcefEnabled`) MUST be **disabled by default** and exposed only as an opt-in toggle in Settings > Advanced (FR-SET-06). Enabled, it downloads ~268 MB and adds roughly 2.5 minutes to first boot for a WebView YomuVerse does not use (it renders pages itself) | P0 |
| SYS-14 | **The engine version is pinned.** The build MUST pin exactly `Suwayomi-Server v2.4.2366` and record its SHA256 (`af9feb20af9d7ebe9e30769e6c6ebc7fc7ab1c447388d42e0280b1da5fe07bfd`) in the build config. The launcher MUST verify the jar hash **before** starting and refuse to run on a mismatch. Upgrades are **deliberate, never automatic**: an engine upgrade requires re-running the Stage 1a VERIFY checks, re-reading `docs/engine-api-notes.md`, backing up engine data, and updating this table | P0 |
| SYS-15 | **The engine outlives the window.** Closing the app window by any means (X, Alt+F4, taskbar close) MUST leave the engine process running; it ends only on an explicit **Quit** from the tray, on OS shutdown/restart, or when it crashes and SYS-03's auto-restart takes over. Relaunching, or restoring from the tray, MUST reconnect to the already-running engine — same PID, no spawn, no "Starting the engine…" wait. This **extends D-29** (close-to-tray) to a full window close. Accepted tradeoff, deliberate: the engine may sit idle in memory for days if the window is closed and never reopened — that is the intended instant-reopen behaviour, and an idle-timeout kill MUST NOT be added without an owner decision. **Requested as "FR-SYS-07"; recorded as SYS-15 because SYS-07 is the sandbox requirement.** Scheduled for the final stage (Stage 8), not built yet The close behaviour is that setting; its default is an **open question** recorded in D-69. A second launch while the app is hidden raises the hidden window (D-58). The installer, updater and uninstaller stop the tray app and the engine and wait for exit before replacing files. The Stage 7.5 E2E suite performs a real Quit and asserts no engine process remains | P1 |

---

## 4. Functional requirements

### 4.1 Navigation shell (FR-NAV)
Flat, collapsible sidebar. **No "More" page.**

| ID | Requirement | Pri |
|---|---|---|
| FR-NAV-01 | Sidebar items, in order, with dividers: **Library, Browse, Updates, Recent** / **Downloads, Extensions, Categories, Statistics, Data and storage** / **Settings, About**. Browse sits directly under Library so the two reading-destination screens are one pair (D-70). App version shown at the bottom | P0 |
| FR-NAV-02 | Expanded width about 240 px (icon, label, shortcut hint); collapsed width about 64 px (icons only, tooltip with name and shortcut) | P0 |
| FR-NAV-03 | Collapse/expand via a toggle button in the header and **Ctrl+B**; animated; state persisted in `settings.json` | P0 |
| FR-NAV-04 | Window width below 1200 px auto-collapses the sidebar; minimum window size 1100 x 700 | P1 |
| FR-NAV-05 | Badges remain visible when collapsed: Updates (unread new chapters), Downloads (active queue count) | P0 |
| FR-NAV-06 | The sidebar MUST be hidden while reading (reader owns the full window); a toggle or screen-edge hover reveals it | P0 |
| FR-NAV-07 | Global search bar in the top bar searches the active source (Browse) or the library (Library); **Ctrl+K** opens quick search (FR-CMD) | P0 |
| FR-NAV-08 | No sidebar user/account badge in v1 | P0 |
| FR-NAV-09 | Custom window controls MUST use Electron `titleBarStyle: 'hidden'` with `titleBarOverlay` so Windows 11 snap layouts and dragging keep working | P1 |
| FR-NAV-10 | **Resizable sidebar (Stage 7).** A drag handle on the sidebar's right edge resizes it continuously between the collapsed width (64 px) and a maximum. The maximum MUST NOT approach full-window: a reasonable nav-sidebar cap of roughly 400–480 px, and never more than ~35–40 % of the window width; pick and document the final default during implementation. Width persists in `settings.json` alongside the existing collapsed state. Double-clicking the handle resets to the default width (264 px — the built `16.5rem` rail per D-41; FR-NAV-02's "about 240 px" is stale and is reconciled to 264 px when this lands) | P1 |
| FR-NAV-11 | **Narrow-window overlay sidebar (Stage 7).** Below a defined window-width threshold, opening the sidebar renders it as a **floating overlay on top of page content** with a blurred/dimmed backdrop, instead of pushing content over. Clicking the backdrop or pressing **Esc** closes the overlay. The threshold MUST be coordinated with the auto-collapse threshold in FR-NAV-04 — reuse it or define a separate one, and document the choice. Note the built shell currently auto-collapses below **1000 px** (D-42) while FR-NAV-04 says 1200 px, so implementation must settle on one value and record it. This mode composes with FR-NAV-10: a resized-narrow or naturally narrow window goes to overlay rather than squeezing a pushed-over rail into the remaining space | P1 |
| FR-NAV-12 | **Lower the minimum window size for genuine half-screen use (Stage 7).** The 1100 x 700 minimum in FR-NAV-04/NFR-11 blocks roughly half of a 1920 x 1080 screen at 150 % display scaling (~640 x 540 logical px). Before lowering the limit, verify the full layout (collapsed/overlay sidebar, main content, every screen built so far) actually works and looks correct at the new size — do not change the number blindly. Target: a minimum that allows comfortable half-screen side-by-side use at 100 % and 150 % scaling at least; pick the actual value from testing and document it with the reason. **Below the new minimum the sidebar MUST be in overlay mode (FR-NAV-11), never pushed-over mode**, and that interaction is part of the verification. Supersedes the 1100 x 700 minimum in FR-NAV-04 and NFR-11 once landed | P1 |
| FR-NAV-13 | **Window memory.** The window's size, position and maximized state are saved and restored on launch, validated against the current work area so a window can never be restored off-screen (D-36). A display change that makes the saved geometry impossible falls back to the clamped default | P2 |
| FR-NAV-14 | **Startup splash, driven by engine status.** Shown only while the window is open and the engine is **not yet running**: a cold start, or reopening after the engine died. Never after the first-run setup, never when the engine is already ready on first observation, never on an in-session engine crash (EngineGate owns that screen), and never with `YOMUVERSE_E2E=1`. **Built visual spec (D-100):** `SURFACE_HEX` base; three slow radial-gradient layers, a moon glow upper-right and a deterministic 24-dot starfield — transform/opacity only, no injected `<style>` (D-38) and no animated blur. A ~1.6 s staged intro brings up the mark and its sparkle, one diagonal light sweep, a masked "Yomu"/"Verse" and the tagline "Your library, your way.". The wait loop breathes the logo, sweeps every ~4 s, shows a numberless indeterminate line, an honest status line at 0 s / 8 s / 30 s and a rotating verified tip. On finish the line fills, one light pulse expands, and the mark and wordmark glide onto the **real sidebar targets**, measured through `data-splash-target` attributes with a pure `landingTransform` — collapsed sidebar lands the mark only. No spinner, orbiting accent dot, or guessed top-right offset. Minimum total dwell ~1.8 s. Reduced motion: a static composition with a plain crossfade. **Budget:** p95 <= 20 ms and >= 55 fps over a 30 s wait and the landing at 150 % scaling. The shell stays unpainted until the splash resolves, so no homepage frame leaks through; the window and splash paint `SURFACE_HEX` over the 64 px caption strip (D-43/D-54/D-56). Built in Stage 7 before the first-run tours | P2 |

**FR-NAV-10, FR-NAV-11 and FR-NAV-12 are one design and ship together** (Stage 7): resize + overlay + a lower minimum produce the narrow/half-screen window experience, and testing one in isolation does not validate the combined behaviour.

### 4.2 First launch wizard (FR-SETUP)
Full-screen, no sidebar. Shown once, and re-runnable from Settings > Advanced.

| ID | Requirement | Pri |
|---|---|---|
| FR-SETUP-01 | Step 1: Welcome | P0 |
| FR-SETUP-02 | Step 2: choose **Data folder** (default `%APPDATA%\YomuVerse`) and **Downloads folder**, with free-space display and write-permission check | P0 |
| FR-SETUP-03 | Step 3: engine starts with a progress indicator; failure shows retry and logs | P0 |
| FR-SETUP-04 | Step 4: the three built-in working stores (`DEFAULT_SEED_REPOS`, each a live `index.pb` URL) are listed pre-ticked; a local `seed-repos.json` appends owner extras. On Continue the selection is saved to `settings.json` and added to the engine, and only failures are reported (soft notice, Continue still possible). The list is grouped **verified first**, then any stores marked `(unverified)` under a divider; a verified store is pre-ticked and cannot be cleared in the wizard (removal belongs to Extensions → Repos), while unverified stores and URLs the user typed stay toggleable | P0 |
| FR-SETUP-05 | Step 5: "Show 18+ content?" Off by default; turning on triggers the age confirmation dialog (FR-NSFW) | P0 |
| FR-SETUP-06 | The Ready step (step 5) offers two actions: "Install your first extension" opens the Extensions screen and "Skip for now" lands on an empty Library with a clear call to action. The app tour (FR-UI-09) is offered once after either handover. | P0 |
| FR-SETUP-07 | The wizard MUST be resumable if the app is closed mid-way | P1 |

### 4.3 Engine management (FR-ENG)
Covered by SYS-01 to SYS-05 plus:

| ID | Requirement | Pri |
|---|---|---|
| FR-ENG-01 | A status pill in Settings > Advanced shows engine state, version, port, and memory use | P1 |
| FR-ENG-02 | UI screens that need the engine show a skeleton/loader while it is starting; they never throw raw errors | P0 |
| FR-ENG-03 | Engine log output is captured into the app log | P1 |

### 4.4 Extensions and repos (FR-EXT)
Sidebar entry **Extensions**.

| ID | Requirement | Pri |
|---|---|---|
| FR-EXT-01 | Show all extensions available from configured repos with name, language, version, 18+ badge, and state (Not installed, Installed, Update available). **The list contains ~1,435 rows for a single well-known store, so it renders 60 rows at a time with a "Show more" append (no page jump)**, a list/grid toggle, sort (**A–Z default**, Z–A, by store, by language), a filter over name/language/store, and **lazy-loaded icons proxied through main** (the engine's `BASIC_AUTH` blocks a plain `<img>`; icons load only as rows near the viewport), and **grouped by extension** so per-language source variants do not read as duplicates | P0 |
| FR-EXT-02 | **Install**, **Update**, and **Uninstall** actions with progress and error states | P0 |
| FR-EXT-03 | Search box and language filter; "Update all" button | P1 |
| FR-EXT-04 | Repo/store list panel: view, add, remove. Adding a repo MUST show an **untrusted-code warning dialog** before it is added. Preloaded repos are marked "preloaded" but can still be removed. The screen splits into **Extensions (default) | Repos** tabs with live counts in the labels, so the daily catalogue is never pushed below the fold by the repo cards. Each repo row shows a live state — **Fetching…** (spinner), **N extensions**, **Not indexed yet — refresh to fetch this store's list**, **No extensions in this store**, or a failed state with **Retry** — and never a bare 0 with no explanation | P0 |
| FR-EXT-04a | **The app MUST NOT parse or validate index file contents.** Repo URL validation is limited to: HTTPS scheme, well-formed URL, and a non-empty path. The URL is handed to the engine and **the engine's own result is what the UI shows**. YomuVerse never downloads or interprets an index file itself (**VERIFY** which index formats the engine accepts — `index.min.json`, `index.json`, `index.pb` — so the URL hint text in the add-repo dialog can tell the user which forms work) | P0 |
| FR-EXT-05 | Extensions flagged 18+ MUST be hidden unless adult content is enabled (FR-NSFW). The catalogue states how many are hidden and where to enable them ("N extensions hidden because 18+ is off — enable in Setup or Settings"); `MIXED` extensions stay visible per FR-NSFW-01. The toggle is the same `settings.showAdultContent` field the setup wizard writes — one source of truth, two entry points | P0 |
| FR-EXT-06 | A badge on the Extensions sidebar item shows the number of available updates | P1 |
| FR-EXT-07 | The app MUST NOT bundle extension packages in the installer; extensions are always installed from repos at runtime | P0 |
| FR-EXT-08 | Each repo's contents are unverified; installation failures from one repo MUST NOT block others | P0 |
| FR-EXT-09 | **Install an extension from a local `.jar` file** chosen through a native file dialog. **`.jar` only — an `.apk` fails** with `java.lang.VerifyError` inside the extension's constructor, because the engine loads extensions on the JVM (verified, `docs/engine-api-notes.md` §6.1). The dialog filter is `.jar`; the untrusted-code warning MUST name the file and its source before installing. Transport is a GraphQL multipart upload to `installExternalExtension`; there is **no REST install route**, and the engine substitutes files into **top-level** variables only. **Demoted P1 → P2**: the normal path is installing from a store, and one well-known store already carries 1,430 extensions, so local-file install is a power-user convenience rather than an MVP need | P2 |
| FR-EXT-10 | Extensions MUST be de-duplicated across repos by **package name** (`ExtensionType.pkgName`, confirmed present and unique — one store exposed **1,430** extensions). Where the same package appears in more than one repo, the app MUST show it once and indicate which repos offer it | P1 |
| FR-EXT-11 | **Browse calls MUST resolve the source id from the live `sources` list immediately before use.** Engine source ids are deterministic (derived from package name + language) and therefore *survive* a database reset while the source itself may not exist. `fetchSourceManga` answers an unknown id with a bare `NullPointerException` (`SourceMutation.kt:264`, `getSourceOrNull(sourceId)!!`) and no message, so the data layer MUST NOT let an NPE reach the UI as a raw error — it means "stale source id", i.e. the extension was uninstalled | P0 |

### 4.5 Browse and search (FR-BRW)
Browse is **per source**, not a unified feed.

| ID | Requirement | Pri |
|---|---|---|
| FR-BRW-01 | Source picker listing **only installed sources**, **grouped by the extension that provides them** (one installed extension can expose many per-language sources — MangaDex alone produced 62). Includes a **language filter defaulting to English**, remembers the last used source. Adult sources hidden unless enabled (FR-NSFW) | P0 |
| FR-BRW-02 | Tabs **Popular** and **Latest** per source (when the source supports them) | P0 |
| FR-BRW-03 | Search within the selected source, paginated or infinite scroll, with loading, empty ("No results"), and error (with Retry) states | P0 |
| FR-BRW-04 | Filter panel renders the filters **provided by the source** (text, checkbox, select, sort, group) | P1 |
| FR-BRW-05 | Result cards: cover, title, "In library" indicator; no ratings or counts | P0 |
| FR-BRW-06 | **Global search** across all installed sources: one query fans out with a concurrency cap (default 3), results grouped per source, each group with its own loading / empty / error + Retry (a slow or failed source never blocks the others). Adult sources hidden unless enabled (FR-NSFW). **Promoted P2 → P1 (2026-12-04).** Entry points are FR-BRW-10 | P1 |
| FR-BRW-10 | **Global search entry points.** (1) Browse top bar gains an **All sources** mode beside the per-source picker (default stays the last-used single source). (2) The command palette action **"Search all sources"** navigates to Browse with All sources and focuses the query. **Ctrl+K stays the palette (FR-CMD-01) and is never rebound to global search.** Results and keyboard behaviour are FR-BRW-06; library-only search stays on Library (FR-NAV-07) | P1 |
| FR-BRW-07 | A central request queue with retry, backoff, and a descriptive User-Agent for direct HTTP calls the app makes itself | P1 |
| FR-BRW-08 | **Source availability guard.** Before *any* engine call that takes a `sourceId` (browse, popular/latest, search, filters, manga fetch), the data layer MUST confirm the source is present in the engine's loaded-`sources` list. If it is missing, or if the engine returns a bare `NullPointerException` (FR-EXT-11), the app MUST show **"Source unavailable — install the extension"** with a link to Extensions, and MUST NOT surface a crash or a raw NPE. This is the single highest-frequency error a user will hit, because uninstalling an extension silently invalidates its source ids | P0 |
| FR-BRW-09 | **"In library" badge on Browse cards.** Browse marks titles already in the library with a small badge, resolved by one `manga_key` lookup per page rather than a query per card | P2 |

### 4.6 Manga details and chapters (FR-DET)

| ID | Requirement | Pri |
|---|---|---|
| FR-DET-01 | Header: cover, title, author, artist, status, genre chips, source name, 18+ badge when applicable | P0 |
| FR-DET-02 | Description collapsed to 4 lines with "Show more" | P0 |
| FR-DET-03 | Actions: **Add to Library** / **In Library** (with category picker), **Favourite** heart, **Continue reading** / **Start reading**, overflow menu (refresh, open in browser, download). The reading action's label and target come from the shared FR-RDR-49 state (Read / Continue Ch N / Continue Ch N+1 / Read again), never recomputed per screen | P0 |
| FR-DET-04 | Chapter list: virtualized scroll (no pagination), search, sort asc/desc, filters (unread, downloaded, bookmarked), read/unread styling, upload date, scanlator when provided | P0 |
| FR-DET-05 | Per-chapter download icon with state (not downloaded, queued, downloading, downloaded); per-chapter read toggle | P0 |
| FR-DET-06 | Bulk select (checkboxes): mark read/unread, download, delete download, mark previous as read | P1 |
| FR-DET-07 | Source selector on the page when the same manga exists in several sources (migrate/switch source) | P2 |
| FR-DET-08 | **Community** section (likes, comments) rendered only when `FEATURE_COMMUNITY` is on (section 4.17) | P1 |
| FR-DET-09 | No ratings, view counts, author biographies, character lists, or "More like this" in v1 | P0 |
| FR-DET-10 | **Add to library from Details.** A heart/button with a category picker and a confirmation toast carrying **Undo** (FR-UI-06). Adding is reversible, so it uses the toast rather than a dialog | P2 |
| FR-DET-11 | **Chapter list tools.** Filter (All / Unread / Downloaded), jump to a chapter number, and "Mark previous as read" in a row's context menu; read rows are **not** dimmed (owner, 2026-12-07 — every row keeps full contrast) and the in-progress row shows its page. The `content-visibility` virtualisation and the 347 / 1,500-row measurements MUST stay valid and are re-measured after the change. The Downloaded filter stays inert until Stage 5 supplies downloads. The highest chapter (by number; date then id break ties) carries a red "New" pill while it is unread (owner, 2026-12-12) — the same latest that heads the title in Updates | P2 |
| FR-DET-12 | **Migrate source.** Move a library title from source A to source B while preserving category, Favourite flag, and reading progress (last chapter + page where chapter keys can be matched; otherwise nearest mapped chapter, stated in the preview). Flow: pick target source → search/select the matching manga → **chapter-mapping preview** (matched / unmatched counts) → confirm. Unmatched chapters keep read state only when a stable key exists; the preview never invents a match. Confirm is the only destructive step and uses a dialog naming what moves; Cancel leaves the source-A entry untouched. Depends on installed sources (FR-BRW-01) and Stage 4 library rows. **Promoted with FR-DET-07 (P2 selector) as the v1 migrate path (2026-12-04)** | P1 |

### 4.7 Reader (FR-RDR)
The reader is the signature feature.

**Modes**

| ID | Requirement | Pri |
|---|---|---|
| FR-RDR-01 | **Webtoon (vertical) mode**: continuous scroll of all pages in the chapter, with pages stacked without gaps (configurable gap, default 0) | P0 |
| FR-RDR-02 | **Paged mode**: single page at a time; direction **LTR** or **RTL**; click zones and arrow keys | P0 |
| FR-RDR-03 | Double-page spread for landscape windows | P2 |
| FR-RDR-04 | Fit modes: fit width, fit height, original size; zoom out **50 to 100 %** (1 = the fit itself, 100 % is the ceiling — owner decision 2026-11-03; Ctrl + / -, Ctrl+0 resets to fit width), Ctrl+wheel zoom | P0 |
| FR-RDR-05 | Background color options (dark, grey, sepia, white, custom) | P1 |
| FR-RDR-06a | Page brightness (dim 20 to 100% via an overlay) and a warm night tint, with sliders in the reader's gear panel and rebindable shortcuts (suggest Alt+Up / Alt+Down). Split out of the old FR-RDR-06 per owner wording | P1 |
| FR-RDR-06b | Invert colors and brighten-above-100%. Stays pending a performance measurement | P2 |
| FR-RDR-07 | **Horizontal scroll mode**: pages fit the window height, laid out side by side, continuous. Direction LTR or RTL (RTL lays pages out right-to-left and scrolls leftward; the scrubber mirrors). Mouse-wheel deltaY maps to horizontal scroll. Warn, or default to vertical, for very tall pages (webtoon strips). New row, owner-approved wording | P1 |

**Auto-scroll** (webtoon mode first, paged mode as auto page-turn)

| ID | Requirement | Pri |
|---|---|---|
| FR-RDR-10 | **Space** starts/pauses auto-scroll. A floating control bar shows play/pause, speed slider (1 to 10), current speed label, previous/next chapter. The floating bar also holds a mode toggle (Vertical / Horizontal / Paged) and a direction toggle (LTR / RTL). All settings adjust live over the pages without leaving the reader, and the bar can be pinned open | P0 |
| FR-RDR-11 | Speed 1..10 maps exponentially between a configurable MIN (default 30 px/s) and MAX (default 400 px/s). Max-speed presets: Normal 400 / Fast 800 / Turbo 1200. Constants live in one config file | P0 |
| FR-RDR-12 | Implementation MUST use `requestAnimationFrame` with delta time (not `setInterval`) so speed is identical across refresh rates, with sub-pixel accumulation to avoid stutter at low speeds | P0 |
| FR-RDR-13 | While auto-scroll is active, **Up/Down** change speed by 1; when inactive they scroll normally | P0 |
| FR-RDR-14 | Auto-scroll pauses on mouse-wheel input, scrollbar drag, text selection drag, or key navigation; **Space** resumes. Setting: "Pause when window loses focus" (default on) | P0 |
| FR-RDR-15 | At the end of a chapter in **v1**: show the **"Next: Ch N"** card with a button and the existing `[` / `]` chapter keys. There is **no countdown and no "Continue automatically" setting** in v1 — the reader never switches chapters by itself. Continuous auto-advance is **FR-RDR-51**, planned after submission (D-66) | P0 |
| FR-RDR-16 | The control bar fades after 2 s of no mouse movement and reappears on movement; never covers the progress scrubber | P0 |
| FR-RDR-17 | Paged mode auto page-turn interval 2 to 30 s (default 8 s), same Space behaviour. **Deferred to LATER (owner decision 2026-11-03):** the timed page turn is removed from v1 and its interval with it. Auto-scroll (FR-RDR-10..15, 34) is the shipping behaviour and is **vertical strip modes only** — never LTR/RTL paged; paged modes therefore page manually only | P1 |
| FR-RDR-18 | Auto-scroll lives in a standalone hook/module (`useAutoScroll`) independent of reader mode so it can be reused. `useAutoScroll` is axis-aware (`{ axis: 'y' \| 'x', reverse: boolean }`) with unit tests for both axes | P0 |
| FR-RDR-19 | Speed and mode are remembered per manga (FR-RDR-30) with a global default | P0 |

**Navigation and progress**

| ID | Requirement | Pri |
|---|---|---|
| FR-RDR-20 | Page scrubber with current page / total pages; drag to jump | P0 |
| FR-RDR-21 | Previous/next chapter via **[** and **]**, arrow keys at boundaries in paged mode, and on-screen buttons | P0 |
| FR-RDR-22 | **Ctrl+G** go to chapter; chapter picker dialog | P1 |
| FR-RDR-23 | Preload: next 3 pages (configurable 1 to 6) and the first pages of the next chapter; release decoded images outside a window of pages around the viewport | P0 |
| FR-RDR-24 | Progress (chapter read, last page) MUST be written to Suwayomi and to YomuVerse events, except in Incognito. A chapter counts as read when **its last page is reached**; a partial scroll never marks it read (reconciled 2026-11-03) | P0 |
| FR-RDR-25 | Reopening a chapter resumes at the saved page/scroll position | P0 |
| FR-RDR-49 | **One read-button state for Details, Library and Recent.** A single pure function `readButtonState(chapters, progress, incognito)` supplies the label and target for the Details Read button (FR-DET-03), the Library "Continue reading" row (FR-LIB-12) and Recent. Rules: (1) "first" and "next" follow **chapter-number order**, never the Oldest/Newest display toggle; (2) Ch 0 and decimals (12.5) are shown as the source gives them, a chapter without a number labels the button with its own title ("Continue <title>"), and no label ever contains an internal id; (3) a **gap** is skipped — continue with the next higher chapter that exists — and "Read again" appears only when **every listed chapter is read**, never because of a gap; (4) when the saved chapter no longer exists, fall back to the **nearest remaining** chapter, and when its source or extension is gone show the existing source-removed screen instead of a dead button; (5) **incognito** reads and writes no progress and shows "Read"; (6) progress is keyed by **source + manga**, so the same title on another source starts at "Read"; (7) the button follows the **most recently opened** chapter — opening an older chapter marks that chapter read separately and does not rewind "last read" past newer progress unless it really was the latest opened; (8) new chapters arriving after "Read again" turn the label into "Continue Ch N+1", page 1. Unit tests cover each rule | P1 |

**Chrome and controls**

| ID | Requirement | Pri |
|---|---|---|
| FR-RDR-26 | **F** and **F11** toggle fullscreen; **H** toggles focus mode (hides all UI except pages); **Esc** exits fullscreen/focus, then returns to the previous screen | P0 |
| FR-RDR-27 | **B** bookmarks the current page (stored with chapter and page index) | P1 |
| FR-RDR-28 | Quick controls panel (reading direction, page layout, fit, zoom, background, auto-scroll settings) opened from a gear icon | P0 |
| FR-RDR-29 | Top bar (auto-hides): back, manga title, chapter label, mode toggle, settings, fullscreen | P0 |
| FR-RDR-30 | Per-manga reader preferences (mode is `'webtoon'` \| `'horizontal'` \| `'paged'`, plus direction, fit, zoom, auto-scroll speed) stored in `reader_prefs`; "Use defaults" resets | P1 |
| FR-RDR-31 | Failed page load shows an inline placeholder with Retry; the reader never blanks the whole chapter for one failed image | P0 |
| FR-RDR-32 | Optional "Data saver" mode requests lower-quality images where the source supports it (**VERIFY** feasibility through extensions) | P2 |
| FR-RDR-33 | Switching mode or direction mid-chapter preserves the reading position. New row, owner-approved wording | P1 |
| FR-RDR-34 | Stall-aware auto-scroll: if the next page is not loaded, auto-scroll pauses and resumes automatically when it loads, with a small "waiting for page" indicator. New row, owner-approved wording | P1 |
| FR-RDR-35 | **Per-title view mode memory.** The view mode is stored per manga in `reader_prefs`, keyed by `manga_key` (SRS 5.3 `mode` column). A title with nothing saved uses the global default (or the FR-RDR-41 smart default). The drawer shows "Saved for this title" and a "Reset to default" action. Fit and zoom stay global for v1. This is the first real write to `reader_prefs`, so the V-11 `manga_key` → engine-id resolution carried to Stage 4 is a dependency: the row can be written before it lands, but cannot be honoured across a reinstall until it does | P1 |
| FR-RDR-36 | **Reader settings persistence.** Fit (Width / Height / 1:1), zoom %, view mode, direction, **auto-scroll speed**, brightness, controls behaviour and the scrubber setting persist through the existing settings store (the same `settings.json` mechanism as FR-UI-04/D-61; never `localStorage`). The block is written whole, with zoom debounced; invalid or missing values fall back to their defaults individually. They load when the Reader mounts, so leaving and re-entering, or restarting the app, keeps them. Global for v1 | P1 |
| FR-RDR-37 | **Top-bar and scrubber visibility.** Top bar setting **Top bar: Auto-hide / Always visible**, default **Auto-hide** for new profiles (global; already-saved choices are preserved). In **Auto-hide** a normal window fades the bar and scrubber after ~1.5 s of settled downward scrolling; they return on upward scroll, the top of the chapter, a pointer in the top 72 px, or a **single tap on the middle third of the page** (one tap hides, next tap reveals; drags/pan are rejected). Auto-hide has **no Full screen button** and the **`F` key is disabled** — the chrome manages its own visibility. In **Always visible** the button and `F` remain, and `F` / Full screen enter cinema mode; the "Show controls" pill appears **only in fullscreen/focus** as the exit affordance, never in a normal auto-hiding window. The chrome stays visible while a menu or drawer is open, during auto-scroll, and while loading. **Hiding is opacity only — `barPx` and the page+fraction anchor never move.** The scrubber's own setting (FR-RDR-38, default Auto-hide) is independent. **D-43/D-54/D-56 constraint:** the native caption strip stays painted in a normal window; only the controls hide | P1 |
| FR-RDR-38 | **Page scrubber behaviour.** Bottom-edge overlay (`position: fixed`, no layout impact): 3 px idle, ~8 px with a handle when the pointer is within ~24 px of the bottom edge or while dragging, fading after ~2 s. A drag shows an "N / total" bubble; click jumps; Left/Right step one page when focused; `role="slider"` with `aria-valuenow`/`aria-valuemax`; fills right-to-left in RTL. It maps through the existing page offsets and `fit.ts` page+fraction anchor, never raw `scrollTop`; paged modes snap to whole pages. During a drag, scroll updates per rAF but the decoded-image window is planned only on pause/end. A drag counts as interaction for auto-scroll. Setting: Off / Auto-hide / Always visible (default Auto-hide); Off removes it and its listeners | P1 |
| FR-RDR-39 | **Keep screen awake.** While the Reader is open, an Electron `powerSaveBlocker` prevents display sleep, started on mount and stopped on unmount through one IPC channel (renderer stays sandboxed). Default on; no per-title state | P1 |
| FR-RDR-40 | **Resize anchoring.** A window resize preserves the page and the fraction scrolled into it through the same `fit.ts` page+fraction anchor used for fit and zoom changes (FR-RDR-04/33), not only on explicit layout changes | P1 |
| FR-RDR-41 | **Smart default view mode (labelled heuristic).** A title with no saved mode (FR-RDR-35) defaults to Vertical strip when its genres include Manhwa, Manhua or Webtoon, and to Paged right-to-left otherwise. The user's saved choice always wins; "Reset to default" returns to this smart default, not a fixed mode. The global default applies only when genres are unknown. The drawer labels it as a best-effort heuristic | P1 |
| FR-RDR-42 | **Click zones (paged modes only).** Left/right thirds turn the page; the middle third toggles controls (FR-RDR-37). Zones flip in RTL and are labelled by action, never by side. Setting **Click zones: On/Off**, default On, persisted globally. Inactive in strip modes, where a middle click only toggles controls. Must not fire while dragging the scrubber (FR-RDR-38) or panning (FR-RDR-44) | P1 |
| FR-RDR-43 | **Max page width.** A drawer slider caps the page column at 40–100 % of the window width (default 100 %), centred, with background either side. It applies on top of fit: Fit Width means fit to `min(window, max width)`. Persisted globally; changing it keeps the page and fraction through the `fit.ts` anchor | P1 |
| FR-RDR-44 | **Drag-to-pan.** When the page still overflows the viewport (fit height or original on a narrow window), dragging pans it. Zoom is capped at 100 %, so the old double-click fit ↔ 200 % toggle is dropped (owner decision 2026-11-03) | P2 |
| FR-RDR-45 | **Bookmark ticks on the scrubber.** FR-RDR-27's `B` bookmark appears as a tick on the scrubber at that page; clicking a tick jumps to it. Depends on the V-11 `manga_key` resolution carried to Stage 4 | P2 |
| FR-RDR-46 | **Colour filters.** Grayscale, invert and warm night tint alongside brightness (FR-RDR-06a/06b); CSS filters on the page layer only, never the bar or drawer; persisted globally | P2 |
| FR-RDR-47 | **Right-click menu on a page.** Save page as image, copy image, open chapter in the browser. Saving goes through main/IPC; the renderer stays sandboxed | P2 |
| FR-RDR-48 | **Chapter and page loading states.** (1) **Chapter open:** the top bar shows the real chapter name; the centre shows the logo mark with a soft pulse and "Opening chapter…", appearing only after ~300 ms so a fast load does not flash. After ~15 s it switches to "This is taking longer than usual" with Retry through the existing TimeoutBoundary pattern; a hard failure uses the chapter-not-found artwork screen. The subtitle never shows ids or "Loading". (2) **Per page:** a placeholder tile at the expected page size (the first loaded page's ratio, else the default portrait ratio) with a faint shimmer and the page number; the image fades in over ~150 ms; a failed page becomes the FR-RDR-31 "Retry this page" tile. Height is reserved up front and the reading position is preserved through the `fit.ts` page+fraction anchor when real dimensions arrive, so there is no layout jump. (3) **Next-chapter preload is silent**; the "Next: Ch N" card shows a spinner only if clicked before its pages are ready. (4) Shimmer is CSS-only using the existing Skeleton token (D-38: no injected `<style>`), with no per-frame element creation or removal (D-49); reduced motion makes the shimmer and pulse static once FR-SET-09 lands | P1 |
| FR-RDR-50 | **Reader tour — DEFERRED (owner, 2026-12-09): not offered until the owner asks for it.** Nothing starts it, so opening a chapter never interrupts reading; the step list (`READER_TOUR_STEPS`) and the reader `data-tour` anchors stay in the code, and enabling it is mounting `ReaderTourHost` back into `Reader`. As specified when it was built: runs once, the first time a chapter reaches `loadState === 'ready'`, and never on the error screen, while loading, on the engine failure gate, on `/dev/reader-fixture` or when the chapter is opened from "Continue reading". **At most 5 steps (4 in horizontal/paged), every step individually skippable:** back arrow and title; fit modes and zoom; page counter and scrubber; the gear/drawer; and, in the vertical strip, **Space bar** for auto-scroll. FR-RDR-37's middle-click control toggle is not built today, so the tour MUST NOT describe it. While it runs auto-scroll is paused and the controls stay visible; Esc skips, Left/Right step, Tab is trapped in the card and focus returns to the trigger; the card is a labelled `aria-modal` dialog and never covers the native caption strip (D-43/D-54/D-56). | P2 |
| FR-RDR-51 | **Continuous chapters (post-submission — not v1).** When the last page of chapter N is reached, chapter N+1's pages join the **same reading surface** instead of showing the end-of-chapter card. **Strip modes:** N+1's first page follows N's last page behind a full-width divider labelled with the next chapter's number or title (`Ch 12.5`, or the title when the source gave no number); auto-scroll crosses it without pausing and without a scroll jump. **Paged modes:** turning past N's last page opens N+1 page 1, with the divider as a one-page marker; going back from N+1 page 1 returns to N's last page, mirrored in RTL. **One chapter at a time:** the top-bar chapter label, the `page / total` counter and the scrubber describe only the chapter on screen; the decoded-image window stays bounded to that chapter (FR-RDR-23/D-49) and the existing next-chapter preload supplies the start of the next. **Progress:** chapter N is marked read only when its own last page is reached (FR-RDR-24) and never by a partial scroll; N+1 starts its own resume record from its first page. **Order:** `chapterTargets` on already-ordered chapters (FR-RDR-49) — chapter-number order with Ch 0 and decimals, gaps skipped, unnumbered chapters last; never crosses to another title or source. **Failure:** a failed N+1 shows the FR-RDR-48 failure with Retry on the divider while N stays readable; the last chapter keeps the normal card. **Setting:** drawer toggle **Continuous chapters: On / Off**, global, default On when it ships, Off restores v1's manual card. Reuses `readerChapterPages`, the FR-RDR-23 preload and the FR-RDR-15 card; no new engine call shape and no new dependency. Scheduled **after submission**; no v1 build step | P2 |
| FR-RDR-53 | **The top bar never lets a group collide with the page counter.** Two independent lanes. **Left:** the title shrinks first (40 ch cap, 12 ch floor, truncated with its full text in a tooltip), then the Full screen label becomes the `F` key hint, then the Incognito chip keeps its dot and loses its word, then the chapter line hides. **Right:** fit and zoom (− % +) leave the bar **as one group** for the reader settings panel once the air between the centred page group and the right tools would fall below **20 px**. The air is `barWidth / 2 − 574` (160 px OS caption reserve + 350 px right tools **at their widest fit label** + 64 px half the page group), so the first bar width that keeps 20 px is **1188 px**, expressed against the header's nominal content box as **1012 px** after `pl-4` and the `pr-40` reserve (the real content box is 175.3 px narrower, so the query flips at 1187). The tools change width with the fit label — 325.22 px for `1:1`, 345.28 px for `Width`, 349.21 px for `Height` on the running app — and the threshold must hold for the widest, not the narrowest. Download, bookmark and the gear never leave. The panel's first section, **"Zoom and fit"**, carries the same three fits (Width / Height / 1:1), the same − % + stepper, whose percentage doubles as the reset (its hover title is "Reset zoom to 100%"; there is no fourth button), and the shortcut line (Ctrl +/−, Ctrl+0, Ctrl+wheel/pinch); keyboard, wheel and pinch zoom work wherever the buttons are, and the bottom-right zoom badge still reports the percentage when the bar's readout is gone. Both collapses are container queries on the existing `@container` header/cluster — no JS measurement — and their class literals live in the renderer so Tailwind emits them. When the reader tour (FR-RDR-50, not yet built) is built, its fit/zoom step must point at the panel's section whenever this lane is collapsed. | P1 |

### 4.8 Library, favourites, categories, recent (FR-LIB)

| ID | Requirement | Pri |
|---|---|---|
| FR-LIB-01 | Library grid of covers with title, unread-count badge, and optional progress bar; adjustable grid density | P0 |
| FR-LIB-02 | Top chips: **Favourites** (built-in), **All**, then user categories; "+" opens category management. Favourites is a filter chip, not a sidebar item | P0 |
| FR-LIB-03 | Toolbar: search in library, sort (last read, unread count, date added, title), filters (unread, downloaded, completed, status), **Downloaded only** chip | P0 |
| FR-LIB-04 | A single **Continue reading** strip may appear above the grid; no right-hand panel, no Trending or "Quick access" block | P0 |
| FR-LIB-05 | Heart on each cover toggles Favourite (stored in `favourites`); long-press/right-click context menu: open, add/remove from library, change category, mark read, download | P0 |
| FR-LIB-06 | **Categories** screen (sidebar): create, rename, reorder, delete, choose default category for new additions, color. Seed categories: Reading, Plan to read, Finished. Favourites is built-in and cannot be deleted. Categories are user shelves, not genres. **Built 2026-11-24:** create, inline **rename** (pencil → Enter/blur commits, Escape cancels; empty / length / case-insensitive duplicate refused; the engine's returned name is adopted), reorder (the strip order in `uiPrefs.libraryCategoryOrder`, because the engine has no order field), delete behind a confirmation (the engine delete has no undo), a per-shelf title count joined from the library rows rather than stored, and a create form that closes on click-outside or Escape. **Deliberately not exposed:** default-for-new-additions — the engine treats a default grouping as its own virtual shelf and `categoriesList()` hides it, so a toggle would make the shelf vanish with no in-app way to unset it; the backend `categoriesUpdate({default})` patch exists for a future explicit flow. **Not built:** colour (no UI). Seeds are whatever the engine created | P0 |
| FR-LIB-07 | **Recent** screen: history grouped by day, with cover, chapter, page, time, and a resume button; derived from `events` | P0 |
| FR-LIB-08 | **Incognito mode** (toggle in Library toolbar and Settings): no history, events, progress writes, or statistics while on; a visible indicator is shown. **Extended 2026-12-04 as the app's private mode:** the same flag is the only privacy mode (no second mode); the indicator is a persistent chip in the Library toolbar and a pill in the reader chrome while on; Settings → Content can default it on at launch | P1 |
| FR-LIB-16 | **Library sort and filter completeness (2026-12-04).** Sort MUST include **last read**, **latest chapter**, **unread count**, **date added**, and **title** (adds *latest chapter* to FR-LIB-03/13). Filters MUST include **downloaded**, **unread**, and **completed** (already in FR-LIB-03/13 — acceptance only). Sort and filter persist via FR-UI-04. Continue reading (FR-LIB-04/12) and unread badges (FR-LIB-01) stay as specified | P1 |
| FR-LIB-17 | **Library Bookmarked row (2026-12-11).** A "Bookmarked" rail under Continue reading lists every chapter bookmarked in the reader (engine flag, FR-RDR-56), shelved or not; one card per chapter (cover, title, chapter, bookmark mark), click opens the reader at that chapter. Cards order newest-read first (engine `lastReadAt`, epoch-seconds or ISO; never-read last, ties by chapter id). Right-click (or Shift+F10 on the focused card) opens the shared item pane with **Remove bookmark**, clearing the same engine flag and refreshing the row. The row also renders above the empty-library state, so bookmarks on unshelved titles stay reachable. Hidden when nothing is bookmarked; bookmark toggles invalidate the row and details queries so it appears without a reload. | P2 |
| FR-LIB-09 | Library-wide actions: mark all read, download unread, remove from library with confirm. **Built 2026-11-23:** a Select mode with per-card checkboxes and an action bar; bulk **remove from library** as sequential single-id writes with an Undo that restores exactly the landed ids (FR-UI-06 undo rule, not a confirm). Mark-all-read and download-unread still need chapter-level engine calls this app lacks | P1 |
| FR-LIB-10 | Empty library state with a link to Extensions/Browse | P0 |
| FR-LIB-11 | **Missing-extension state.** A library item whose source extension is no longer installed MUST show a **"Missing extension"** badge on its cover, and opening it MUST show **"Source unavailable — install the extension"** with a direct link to Extensions (FR-BRW-08). Unread and progress data is retained and reappears if the extension is reinstalled — the item is never silently dropped from the library. **Built 2026-11-23:** the badge and the blocked-open dialog are live; availability is the engine's loaded source list (`discoverySources`), matched against the row's numeric `sourceId`, so an uninstalled source's titles are badged while installed-source titles stay clean; a still-loading list shows no badge and local manga is never missing | P0 |
| FR-LIB-12 | **"Continue reading" row.** The library opens with the last 3–5 titles as cards carrying a **"Continue Ch N"** button driven by the same resume data as FR-RDR-24/25 through the shared **FR-RDR-49** read-button state; a title with no progress falls back to its first chapter. Depends on Stage 3 resume progress | P2 |
| FR-LIB-13 | **Library controls.** A grid-size slider, sort by title / last read / unread count / date added, filters for unread / completed / downloaded, and an unread badge on each card. Sort and filters persist through the FR-UI-04 registry; the slider too when it is a layout choice | P2 |
| FR-LIB-14 | **Category management.** Categories can be reordered by dragging and each tab shows its item count | P2 |

### 4.9 Updates (FR-UPD)

| ID | Requirement | Pri |
|---|---|---|
| FR-UPD-01 | Scheduled library refresh via Suwayomi: every 6 h, 12 h, 24 h, or manual only (default 12 h). Runs only while the app (or its tray instance) is running | P1 |
| FR-UPD-02 | Completed manga are skipped in scheduled checks (setting) | P1 |
| FR-UPD-03 | **Updates** screen: new chapters grouped by date with cover, manga, chapter, read/download actions; "Check now" button with progress. One row per title headed by its **highest chapter number** (owner, 2026-12-12): reading it clears the title from the feed even when older chapters remain unread — upload dates only break ties, so a re-uploaded past chapter never resurfaces as the update; the row shows a "+N more unread" hint | P1 |
| FR-UPD-04 | Windows notification when new chapters arrive ("3 new chapters: Title"); clicking opens the chapter. Setting to disable | P1 |
| FR-UPD-05 | Unread badge on library covers, a count on the Updates sidebar item, and a dot on the tray icon | P1 |
| FR-UPD-06 | Per-manga toggle: auto-download new chapters | P1 |
| FR-UPD-07 | Settings: **Start minimized to tray** and **Launch at Windows startup**; closing the window MAY minimize to tray (setting). **When closing to tray the engine keeps running** — that is the point of the tray: the scheduled library check (FR-UPD-01) and any in-flight download (FR-DL-01) must continue while the window is hidden. Only Quit terminates the engine (SYS-04) The window-close behaviour is the "Keep running in the background when the window is closed" setting (SYS-15, D-69); its default is an open question recorded in D-69 | P1 |
| FR-UPD-08 | Extension update checks run on the same schedule and feed FR-EXT-06 | P1 |
| FR-UPD-09 | **Updates grouped by day.** The update feed groups entries under Today / Yesterday / Earlier, and **"Mark all as read"** clears the whole group (or the whole list) without a confirmation dialog — it is reversible through the Undo toast (FR-UI-06) | P2 |

### 4.10 Downloads and local files (FR-DL)

| ID | Requirement | Pri |
|---|---|---|
| FR-DL-01 | **Downloads** screen (sidebar): active/waiting list with progress, speed, size; pause/resume all, per-item pause, reorder, retry failed, remove, clear queue | P0 |
| FR-DL-02 | Download single, multiple, or "next N unread" chapters from the chapter list and Library. **Built 2026-11-23:** per-row download and "Next 5 unread" exist; a "Download…" chooser on Details adds **All chapters / Unread only / Pick chapters…**, each printing its real count, queueing via `downloadsEnqueueMany` in batches of at most `DOWNLOAD_BATCH_LIMIT` so a whole series is several ordinary calls | P0 |
| FR-DL-03 | Offline reading: downloaded chapters open with the network off | P0 |
| FR-DL-04 | Settings: max concurrent downloads (default 2), auto-download next chapter, keep files after reading (default on), compress to `.cbz` (optional) | P1 |
| FR-DL-05 | Drag-and-drop a `.cbz`, `.zip`, or image folder onto the window to add it as a local item readable in the reader (**VERIFY** Suwayomi local-source behaviour; otherwise implement a minimal local reader) | P1 |
| FR-DL-06 | Export a downloaded chapter or manga to `.cbz` | P2 |
| FR-DL-07 | Free-space check before queuing large batches; clear error when the disk is full | P1 |
| FR-DL-08 | **Local source folder (2026-12-04).** Settings → Downloads (and Data and storage) can **point at a folder** of `.cbz`, `.zip`, or image folders. The folder is indexed as a local source: each subfolder or archive is a manga, inner image sets are chapters, cover = first image. **Rescan** action and auto-scan on app start. Titles appear in Browse under a **Local** source and open in the reader like any other item. Distinct from one-off drag-and-drop (FR-DL-05); drag-drop still works and MAY offer "add parent folder" | P1 |
| FR-DL-09 | **Smart downloads (2026-12-04).** Settings → Downloads, all **opt-in**, global defaults with per-manga override where noted: (1) **Download next N while reading** — after a chapter opens, queue the next N unread (N = 0 off, default 0); (2) **Auto-delete after read** — remove a chapter's files when it becomes read (default off; permanent, ConfirmDialog on the setting); (3) **Keep last N per manga** — retain only the newest N downloaded chapters per title (0 = keep all); (4) **Storage cap** — global downloads size cap with a warning at a threshold (default 90%) and a clear refusal past the cap (never a silent fail). Free-space check (FR-DL-07) still runs first. Queue UI stays FR-DL-01 | P1 |

### 4.11 Statistics (FR-STAT)

| ID | Requirement | Pri |
|---|---|---|
| FR-STAT-01 | Cards: titles in library, chapters read, total chapters, reading time | P1 |
| FR-STAT-02 | Charts: reading status breakdown, top genres, reading time per day (range selector 7/30/90 days) | P1 |
| FR-STAT-03 | Top 5 manga by chapters read; recent activity feed; current and longest reading streak | P1 |
| FR-STAT-04 | Data comes from `events` and `reading_time`; nothing is collected while Incognito is on | P1 |
| FR-STAT-05 | Reading time counts only while the reader window is focused and the user is interacting or auto-scroll is running (idle after 2 minutes stops the clock) | P1 |
| FR-STAT-06 | **Statistics with personality.** A reading streak, a 12-week heatmap, most-read genres and total time read, all computed from the Stage 4 `events` / `reading_time` rows (FR-STAT-04/05). Numbers must reconcile with those tables; an empty history shows the shared empty state (FR-UI-05), not zeros pretending to be data. **Partial 2026-12-11 (`e2a8c17`):** the 12-week heatmap ships (84 day cells, Sunday-first weeks, accent intensity). It counts chapter saves from the reading state the screen already uses, not `events`/`reading_time`; most-read genres and total time read are still unbuilt | P2 |

### 4.12 Command palette (FR-CMD)

| ID | Requirement | Pri |
|---|---|---|
| FR-CMD-01 | **Ctrl+K** opens a palette searching: library manga, screens (every sidebar item), and actions (toggle sidebar, check for updates, open data folder, toggle Incognito). **Redesigned 2026-12-08:** one-line rows (icon, title, optional hint, keycap chips), sticky group headers (Recent, Go to, Actions, Titles, Sources), fuzzy ranking with the matched characters highlighted, an empty query showing only Recent / Continue reading / Suggested, `>` `/` `@` type filters, and a "Search all sources" fallback row when nothing matches | P1 |
| FR-CMD-02 | Keyboard-only operation: arrows, Enter, Esc; Home/End, wrap at the ends, Tab shows more of a capped group; focus returns to the opener on close; combobox/listbox semantics with `aria-activedescendant` and an announced result count | P1 |
| FR-CMD-03 | **Ctrl+K runs actions, not only navigation.** The palette also executes app actions ("Open Settings", "Toggle sidebar", "Start auto-scroll" once it ships) through the same registry the reader shortcut sheet uses, with the destructive ones absent | P2 |
| FR-CMD-04 | **Palette action set (2026-12-04).** In addition to FR-CMD-01/03: **Search all sources** (FR-BRW-10; navigates, does not rebind Ctrl+K), **Create backup** (FR-DATA-14), **Open Data folder**, **Go to Library**, **Go to Downloads**, **Toggle Incognito**, **Pause all downloads**. Keyboard-only operation unchanged (FR-CMD-02). Destructive actions stay out (FR-CMD-03) | P1 |

### 4.13 Data and storage (FR-DATA)

| ID | Requirement | Pri |
|---|---|---|
| FR-DATA-01 | Show current **Data folder** and **Downloads folder** paths with "Change" buttons | P0 |
| FR-DATA-02 | Changing the **Downloads folder**: choose a new folder, optionally move existing downloads (progress, cancel, verify) or only change the location for new downloads | P0 |
| FR-DATA-03 | Changing the **Data folder**: stop the engine, copy data to the new location, verify checksums/sizes, update `data-location.json`, restart the engine, and only then offer to delete the old folder. On any failure, roll back and keep the old location. **Built in Stage 7 alongside backup/restore, not in Stage 1** | P1 |
| FR-DATA-04 | Disk usage panel: Library data, Downloads, **Extensions**, Page cache, Cover cache, with sizes and a total; computed asynchronously and cached; shows free space on the target drive. **Extensions** is the size of the installed `.jar` files in the engine's `extensions` folder — the app never stores them itself, but they are disk the user paid for and must be counted. Both caches are **engine-owned**, so their size is measured from the engine's cache folder and not from YomuVerse bookkeeping (FR-DATA-05). The engine's disabled CEF runtime (SYS-13) must not appear as YomuVerse data | P0 |
| FR-DATA-05 | **Clear** buttons for page cache and cover cache. The engine owns both caches and exposes **`clearCachedImages(input: { cachedPages, cachedThumbnails, downloadedThumbnails })`**, which the app MUST call — YomuVerse never deletes engine cache files directly. Sizes come from measuring the engine's cache folder. **A cache size limit with LRU eviction is demoted to P2**: Stage 1a found no engine setting for it, so app-side eviction would fight the engine rather than bound it | P1 |
| FR-DATA-06 | **Backup**: "Create backup" produces one `.zip` containing the engine's backup, `yomuverse.db`, and `settings.json`. **Downloads and caches are excluded** and the UI says so. **`data-location.json` is deliberately NOT included** — it is machine-local state (see FR-DATA-07) | P1 |
| FR-DATA-07 | **Restore** from a backup file with a confirmation dialog and a pre-restore automatic backup. On restore, `data-location.json` MUST be **regenerated from the location the user chooses for the restored data**, not copied from the archive — a restored backup must be able to land on a different machine and a different path | P1 |
| FR-DATA-08 | Auto-backup: Off / Daily / Weekly, keep last N (default 5), backup folder selectable (default under Data folder) | P1 |
| FR-DATA-09 | Backup history list with date, size, Restore and Delete | P1 |
| FR-DATA-13 | **Scheduled backups keep the last three.** The automatic daily/weekly backup (FR-DATA-08) retains the last **3** copies regardless of the manual-history setting, and Data and storage shows the date of the newest one and when the next is due | P2 |
| FR-DATA-10 | "Clean up orphaned files" tool removes files no longer referenced (dry-run summary first) | P2 |
| FR-DATA-11 | Database schema migrations run on startup using a `schema_version` table; a failed migration aborts startup with a clear message and keeps a pre-migration copy | P0 |
| FR-DATA-12 | Uninstalling MUST NOT delete the Data or Downloads folders by default (`deleteAppDataOnUninstall: false`) | P0 |
| FR-DATA-14 | **One-click full backup (2026-12-04).** A single **Create backup** action produces one `.zip` with the engine backup, `yomuverse.db` (library progress rows, favourites, bookmarks, reader prefs, **history `events` / `reading_time`**), and `settings.json`. Scope and exclusions are stated on the button's confirm sheet before writing (downloads/caches out by default; optional include-downloads with a **size estimate first**). Restores through FR-DATA-07. **Confirm sheet built 2026-12-10 (`8c0fe37`);** include-downloads still pending a streaming archive writer | P1 |
| FR-DATA-15 | **Import from Mihon / Tachiyomi (2026-12-04).** Restore also accepts a Mihon/Tachiyomi backup file (`.tachibk` or the engine's own backup format — **VERIFY** the exact container against a real file before build). Maps: library titles (by source + url when present), categories, chapter read state, and history where the format carries them. Shows a **pre-import preview** (counts mapped / unmatched / skipped) before writing; unmatched titles are listed, never silently dropped. After import, offers to install missing sources (FR-EXT) for rows whose extension is absent (FR-LIB-11 badge applies). Does not overwrite `data-location.json`. **Built 2026-12-10 (`1ec515c`):** container verified as gzipped protobuf; a local read-only parser summarizes titles, categories and source ids, the engine performs the restore, and the preview is confirmed in a dialog. End-to-end import still needs a human click through the native file dialog | P1 |
| FR-DATA-16 | **Storage manager (2026-12-04).** Data and storage gains: size **per manga** in Downloads (top consumers first, sort by size); **clear cache** already in FR-DATA-05; **delete downloads for read chapters** (one title or all, ConfirmDialog — permanent per FR-UI-06); total selected size shown before confirm. Extends FR-DATA-04 without replacing the category totals. **Built 2026-12-10 (`ed88c13`):** per-title sizes via `mangaDownloadSizes`, selectable list, delete-read-chapters with a confirm sheet naming count, titles and size | P1 |

### 4.14 Settings (FR-SET)
Settings has its own inner menu (not part of the sidebar): Appearance, Reader, Keyboard shortcuts, Downloads, Content, Advanced.

| ID | Requirement | Pri |
|---|---|---|
| FR-SET-01 | **Appearance**: theme (Dark default, Light, System), accent color, font size (80 to 130%), sidebar style (default/compact) | P1 |
| FR-SET-02 | **Reader**: default mode, direction, fit, background, preload count, auto-scroll defaults (speed, pause on blur, end-of-chapter behaviour, page-turn interval) | P0 |
| FR-SET-03 | **Keyboard shortcuts**: table of actions with **rebindable** keys (click, press new key, conflict detection, "Reset to defaults"); defaults per section 9 | P1 |
| FR-SET-04 | **Downloads**: concurrency, auto-download, keep files, compression, location shortcut to Data and storage | P1 |
| FR-SET-05 | **Content**: Show 18+ content, blur 18+ covers, Incognito default | P0 |
| FR-SET-06 | **Advanced**: engine status (FR-ENG-01), debug mode, GPU acceleration toggle (restart required), **embedded engine browser (KCEF) — off by default, opt-in, restart required (SYS-13)**, update channel (Stable), "Re-run setup", "Reset to defaults", "Clear app data" (danger zone with typed confirmation) | P1 |
| FR-SET-07 | Settings search box | P2 |
| FR-SET-08 | **Whole-app UI scale.** A UI scale (80–150 %) that enlarges the shell and every screen through rem sizing, **not** Chromium page zoom — D-54 pins page zoom at 1× so the native caption strip stays aligned. Distinct from FR-SET-01's font size | P2 |
| FR-SET-09 | **Reduce motion.** One switch that disables non-essential motion: reader shimmer/pulse, scrubber fades and zoom easing, page transitions. Honours the OS preference by default and overrides it only when set | P2 |
| FR-SET-10 | **AMOLED black (2026-12-04).** Appearance gains **AMOLED black**: pure `#000000` surfaces where the theme already paints background (reader background option, app chrome surfaces that are pure dark). Off by default; mutually exclusive with Light/System in the sense that choosing Light clears it. Does not change accent (FR-SET-01 already ships accent colour). **Built 2026-12-10 (`c3f4aad`):** `amoled` theme value applied at runtime via `data-theme` on `<html>`; light/system remain stored values that paint the dark palette until the light-theme refactor | P1 |
| FR-SET-11 | **Data saver (2026-12-04).** A Downloads / network toggle: prefer lower-quality page images where the source supports it (**VERIFY** — same caveat as FR-RDR-32), skip cover preloads on metered connections, and cap concurrent downloads to 1 while on. Default off. Not a reader-upgrade feature; reader image filters stay out of scope | P1 |

### 4.15 18+ content (FR-NSFW)

| ID | Requirement | Pri |
|---|---|---|
| FR-NSFW-01 | Adult content is **off by default**. The engine exposes a three-state `ContentWarning` per source and per extension — **`SAFE` / `MIXED` / `NSFW`** (not a binary flag). While adult content is off: `NSFW` extensions, sources, and manga are hidden everywhere. `SAFE` shows normally. `MIXED` shows **with a visible badge and a one-time notice**, because most real sources are `MIXED` and hiding them would gut the app | P0 |
| FR-NSFW-02 | Turning it on shows a dialog: "I confirm I am 18 or older" with Cancel and Confirm. The choice is stored locally. This is a self-declaration, not verification | P0 |
| FR-NSFW-03 | 18+ badges on **sources and extensions**, driven by the engine's `ContentWarning` field. **There is no per-manga 18+ badge in v1** — Stage 1a found the engine exposes no trustworthy per-title rating (`MangaType.age` is not usable), and inventing one would misrepresent the source. An **optional P2** best-effort heuristic may infer a hint from genre tags; when present it MUST be labelled as best-effort in the UI | P0 |
| FR-NSFW-04 | Optional **Blur 18+ covers** setting | P1 |
| FR-NSFW-05 | One-click **Hide 18+ content** re-locks everything and requires the confirmation dialog again to re-enable | P0 |
| FR-NSFW-06 | Community comments on 18+ titles hidden unless the viewer has confirmed (applies when Community goes live) | P2 |
| FR-NSFW-07 | Public/distributed builds MUST ship with adult content off and an empty repo list (section 8) | P0 |

### 4.16 System integration (FR-SYS)

| ID | Requirement | Pri |
|---|---|---|
| FR-SYS-01 | System tray icon with menu: Open, Check for updates (**wired in the Final Stage**), Pause downloads, Quit. Closing to tray is a setting | P1 |
| FR-SYS-02 | **Boss key** (Ctrl+Shift+H, global): hides the window to tray; pressing again restores | P1 |
| FR-SYS-03 | Windows notifications via Electron `Notification`, one aggregated notification per update check | P1 |
| FR-SYS-04 | Installer creates desktop and Start menu shortcuts named "YomuVerse" | P1 |
| FR-SYS-05 | Window size, position, and maximized state remembered | P1 |
| FR-SYS-06 | Native folder-picker dialogs for all folder choices | P0 |

### 4.17 Community demo (FR-COM) — feature flagged
`FEATURE_COMMUNITY` defaults to **false** in real builds and **true** in demo builds.

| ID | Requirement | Pri |
|---|---|---|
| FR-COM-01 | All community data access goes through a `CommunityApi` interface. v1 ships only a **mock implementation** with seeded demo data held in memory (resets on restart) | P1 |
| FR-COM-02 | UI on Manga details: Like button with count, comment composer, comment list with sorting (Top / Newest), replies, Report action, "Sign in to comment" signed-out state | P1 |
| FR-COM-03 | When the flag is off, none of this UI renders and no placeholder buttons appear | P1 |
| FR-COM-04 | When a real backend is added (Stage 9) only the `CommunityApi` implementation changes; screens stay as they are | P2 |
| FR-COM-05 | Real backend MUST include moderation basics: report, delete own/others' comments by admin, rate limits | P2 |
| FR-COM-06 | **Two thread levels, keyed by the app's own ids.** A title thread is keyed `sourceId:mangaId` and a chapter thread `sourceId:mangaId:chapterId`, using the same keys as reading history and progress. Titles are never matched by name: two sources can carry the same title, and a renamed title must not lose its thread | P2 |
| FR-COM-07 | **Spoilers are closed by default.** A body tagged as a spoiler renders as a labelled placeholder with a per-comment **Reveal**; there is no global "show all spoilers" switch that can be left on by accident. A chapter thread's first post is tagged as a spoiler automatically | P2 |
| FR-COM-08 | **Reading never requires an account.** A signed-out install can read every thread and gets a read-only device identity; posting, liking and reporting need sign-in. The signed-out state shows what is missing and how to sign in, never a disabled composer with no explanation | P2 |
| FR-COM-09 | **Replies are one level deep in v1.** Replying to a reply attaches to the top-level comment and names the person being answered; one like per identity per comment and likes are idempotent. Deleting a comment with replies leaves a "deleted" stub so the replies stay readable | P2 |
| FR-COM-10 | **Account deletion and export are real.** Deleting an account removes its comments, likes and reports within 30 days; a user can export their own posts. Reading history, library, progress and settings are never uploaded, so nothing else needs deleting | P2 |
| FR-COM-11 | **Community never blocks the offline app.** On Details and in the reader, a missing connection or a down backend shows one short "needs a connection" line, never an error screen; a failed post keeps the draft and offers Retry. Title and chapter content load regardless | P2 |

**Stage 9 is cut into three steps** (detailed in `STAGES.md`):

- **9a — Community UI on the mock.** Thread list, spoiler placeholder, composer, sorting, replies, report and the signed-out state, all against `CommunityApi` with seeded in-memory data. No network, no accounts, no schema.
- **9b — Discussions backend.** Title and chapter threads with read + write, anonymous device identity for reads, rate limits, a report queue, block/mute, and the `CommunityApi` client that replaces the mock. Requires the privacy policy first.
- **9c — Accounts, moderation and privacy.** Optional sign-in, account export and deletion, moderator tools, the published privacy policy and its retention windows.

### 4.18 About and app updates (FR-ABOUT)

| ID | Requirement | Pri |
|---|---|---|
| FR-ABOUT-01 | About screen: app version, engine version, runtime version, and the **`logo-full.png` full lockup** (a horizontal mark + wordmark asset). The **sidebar** lockup is a different thing and is composed in code from `logo-mark.png` plus styled text — see FR-NAV-02a | P1 |
| FR-NAV-02a | The sidebar wordmark MUST be rendered as a component (`<img src={logoMark}>` + styled text, "Yomu" in primary text colour and "Verse" in the accent colour), NOT as an image. It must stay crisp at any DPI and follow the theme. `logo-full.png` is used only on About and splash | P0 |
| FR-ABOUT-02 | Buttons: Check for updates (**wired in the Final Stage**), Open data folder, View logs, Copy diagnostics (versions, OS, paths, engine state, no personal data) | P1 |
| FR-ABOUT-03 | Credits and licenses: built on Suwayomi-Server (license notice included), inspired by Mihon, open-source libraries list generated at build time | P1 |
| FR-ABOUT-04 | Disclaimer text: "YomuVerse does not host or provide any manga content. Sources come from extensions you install yourself." | P1 |
| FR-ABOUT-05 | App auto-update via `electron-updater` (GitHub Releases): check on start and from About, download in background, prompt to restart. Scheduled in the **Final Stage: GitHub release and auto-updater**, executed **only when the owner says they are pushing to GitHub**. The full update UI is 05f–05s | P1 |
| FR-ABOUT-05a | The updater MUST be a no-op when `!app.isPackaged` — it MUST NOT run in `npm run dev`, where a stale release would replace the developer's working tree | P0 |
| FR-ABOUT-05b | Before calling `quitAndInstall()`, the app MUST **stop the engine and wait for the process to exit**, so no Java process is orphaned by a crash-and-replace mid-update | P0 |
| FR-ABOUT-05c | When an update would also change the **bundled engine version**, the app MUST take an engine-data backup first and tell the user. Engine upgrades can migrate or drop data (see SYS-12) | P1 |
| FR-ABOUT-05d | `nsis.differentialPackage=true` is enabled to cut download size (**VERIFY** the real installer and download sizes before relying on it; report both numbers) | P1 |
| FR-ABOUT-05e | **Release hosting is decided in the Final Stage: GitHub release and auto-updater**, not earlier. GitHub Releases is the current assumption. The choice MUST be recorded in `docs/engine-api-notes.md` when made | P1 |
| FR-ABOUT-05f | **Floating update icon.** A circular download-icon button — **56 px across (3.5rem), 26 px glyph, 3 px progress ring**, one size constant driving the circle, the ring, the drag clamp and the panel anchor — visible **only** while an update is available, app-wide, default bottom-right, **hidden inside the reader**. Draggable anywhere inside the window with **pointer capture**; it **stays exactly where it is dropped** (no nearest-edge snapping, no settle animation). The position is stored as **x/y fractions** of the window width and height so it keeps its relative place across resize and maximize, and is persisted locally; an old edge-based value migrates to the bottom-right default. It is only **clamped** to stay fully inside the visible window (about 8 px margin, clear of the window controls and the sidebar's clickable area) and re-clamped on resize. Movement under ~4 px is a **click** that opens the panel; more is a **drag** and never opens it. Works with mouse, touch and pen; reduced motion is respected. The panel stays anchored to the icon, opening on the side with more space and flipping rather than going off-screen. **Reset icon position** (Settings → Tray & updates) restores the default. Soft pulse until first opened, then static. "Later" dismisses it until the next launch. While a download runs the icon shows a small progress ring | P1 |
| FR-ABOUT-05g | **Sidebar signals.** A coloured dot on the sidebar **Settings** item and on the **Tray & updates** tab inside Settings, both using the app accent colour. The version line at the bottom of the sidebar changes from `v0.0.1` to `v0.0.1 · Update available` while an update exists | P1 |
| FR-ABOUT-05h | **Update panel.** Clicking the icon opens a popover anchored to it, **not a modal**: header "Update available" with current → new version, release date and size; release notes from the GitHub release body rendered as markdown in a scrollable region with a capped height; a state-driven primary button (Download → progress bar with percent → Restart to update); secondary actions **View on GitHub**, **Later**, **Skip this version**; an error state with a plain-language message and Retry. If chapters are downloading it warns "N downloads in progress, they'll resume after restart" before restarting. An update never touches the user data folder | P1 |
| FR-ABOUT-05i | **Settings placement.** **Tray & updates** gains the auto-check toggle, last-checked time, update channel and a mirrored **Restart to update** button. **Advanced** gains **only** a **Check for updates** button and last-checked time — **no app-restart button**, so **Restart engine** stays the only restart there and an engine restart is never confused with an app restart. The Advanced line saying update checks "arrive with the release channel" is removed once checks are wired | P1 |
| FR-ABOUT-05j | **One updater store.** A single store holds `idle`, `checking`, `available`, `downloading`, `ready`, `error` (and 05s's `offline`/`skipped`) plus progress, version, notes and skipped version. **UI reads only from this store** — the icon, dots, panel, card and Settings never call the updater API directly (FR-UI-01's one-state-source rule) | P0 |
| FR-ABOUT-05k | **Mock-first build order.** The whole update UI (icon, dots, panel, Settings controls, launch card, notifications) MAY be built **earlier** against a mock updater with a **dev-only switch** to flip between states. The Final Stage only connects `electron-updater` events to that store — **no UI rework** at that point. Real `electron-updater`, the GitHub repo, workflow and release steps stay locked in the Final Stage until the owner says they are pushing to GitHub | P1 |
| FR-ABOUT-05l | **Download policy.** Automatic check on launch once the app is idle, then every few hours; a check is a tiny `latest.yml` request. `autoDownload` is **OFF** by default and the user starts the download from the panel; **Tray & updates → "Download updates automatically"** (default off) may pre-download, but it MUST NOT do so while chapters are downloading. Install only on the user's terms: **Restart to update**, or at the next quit (`autoInstallOnAppQuit`) — the app MUST NEVER restart itself. Cancelling a download and starting it again is acceptable; there is no custom resume queue. A release flagged **critical** in its notes gets a stronger prompt but still never installs without a user-triggered restart | P0 |
| FR-ABOUT-05m | **Panel behaviour.** The panel is an overlay anchored to the icon, not a full-screen modal. It closes on a click outside, on Escape, or on clicking the icon again. Closing it **does not stop a download in progress**, and the icon keeps showing the progress ring | P1 |
| FR-ABOUT-05n | **Launch "What's new" card.** On launch, if a newer, non-skipped version exists, a small **centred card** appears after the splash once the app is idle on a main page (short delay): version, release notes, **Download / Later / Skip this version**, and X or Escape to close. It MUST NOT appear during the first-run wizard, during a tour, over the splash, inside the reader, or on top of another popup — an active tour defers it to the next launch. After restarting into a new version, "Updated to X, here's what changed" shows **once** | P1 |
| FR-ABOUT-05o | **Later and Skip.** **Later** leaves the icon in place; the launch card shows at most **twice per version**, then icon only. **Skip this version** stores `skippedVersion`: no launch card and no OS notification for that version, and the icon stays (**dimmed**) so a manual update is still possible. A newer release clears the skip and shows the card again; Settings offers **Reset skipped version** | P1 |
| FR-ABOUT-05p | **Update notifications.** Always: the icon and the sidebar dots. Additionally, **once per release**, a native OS notification ("YomuVerse X is available") — only while the app is minimised or in the tray, never while the user is active in the window, never repeated for the same version, and never for a skipped version | P2 |
| FR-ABOUT-05q | **Online gating.** Every update check, the launch card, the OS notification and the download button run only when the user is online — `navigator.onLine` with a real failed-request fallback, because the flag alone lies. **Offline is a normal state, not an error**: no error toast, no failed-check banner, no card, and the icon and dots simply do not appear; **Tray & updates** reads "You're offline. Updates will be checked when you're back online" with a disabled **Check for updates**. When connectivity returns, one silent check runs, debounced so a flickering connection cannot loop it. A download interrupted by going offline pauses with a calm **"Waiting for connection"** state and a Retry, with no error styling. The update check MUST NEVER block or delay app startup | P0 |
| FR-ABOUT-05r | **Tray & updates rows.** **Check for updates automatically** (on), **Download updates automatically** (off), **Show update prompts at launch** (on), **Reset skipped version**, last-checked time and update channel. These are the only update settings; the channel also appears in Advanced (FR-SET-06) | P1 |
| FR-ABOUT-05s | **Store fields for the above.** Beyond 05j: `offline`, `skipped`, `dismissedCount`, `lastNotifiedVersion`, `lastCardShownVersion` and its count. The dev-only switch (05k) MUST be able to simulate **offline, available, downloading, ready, error and skipped** | P1 |

**Final Stage constraints (recorded 2026-12-01, extended 2026-12-04, docs only):** updates work only from the installed NSIS build — not dev mode or a portable exe; the version must be strictly higher; releases must not be draft or pre-release; no code signing in v1 (SmartScreen warning accepted); the installer/updater must never touch the user data folder; the app never restarts itself (only the user's action or the next quit, FR-ABOUT-05l); the update check never blocks or delays startup and offline is a normal state, not an error (FR-ABOUT-05q). No GitHub repo, workflow file or release may be created until the owner says they are pushing to GitHub — until then, local git only.

### 4.19 Shared UI states (FR-UI)

| ID | Requirement | Pri |
|---|---|---|
| FR-UI-01 | Reusable components for loading (skeletons and a spinner state), empty states (illustration + action), error states (message + Retry), and confirm dialogs, used by every screen. **One shared three-state pattern for every engine/network call: loading (visible spinner or skeleton — never a blank pane), failure (a plain-English sentence plus a working Retry), or success. A silently empty fourth state is a defect.** Raw IPC/exception text never reaches the screen; the technical cause goes to `app.log` via `logError` (FR-ABOUT-02). Failures are distinguished: engine not ready, no internet, timeout, not found | P0 |
| FR-UI-02 | Destructive actions (delete downloads, clear data, remove from library, restore backup) require confirmation | P0 |
| FR-UI-03 | Toast notifications for non-blocking results (backup created, extension installed) | P0 |
| FR-UI-04 | **A screen's layout choice is a setting, not component state.** The Extensions list/grid choice, its sort order, the selected Extensions tab (Extensions / Repos) and Browse's selected source survive leaving the screen **and** restarting the app. They live in `settings.json` under `ui.viewPrefs`, keyed by a typed registry, and are never written to `localStorage`/`sessionStorage` (NFR-08). Transient input resets instead: a typed search, filter values, the page number and the "Show more" count. An unknown or out-of-range stored value falls back to its default without discarding the other keys. Rationale and the shallow-merge rule: D-61 | P1 |
| FR-UI-05 | **Designed empty states.** Library, Updates, Recent, Downloads, Categories and Statistics each render an intentional empty state through one shared `EmptyState` component — a short message, one action button, and (where art exists) the same decorative artwork pattern as the offline error state. Never a blank panel, never a raw "No data" line | P1 |
| FR-UI-06 | **Undo is the default for reversible actions.** Adding to the library, removing from the library, bulk marking and similar reversible actions confirm with a toast carrying **Undo**, not a modal dialog. A confirmation dialog is reserved for actions that lose data permanently (deleting downloads, clearing data, removing a source) | P1 |
| FR-UI-07 | **Shortcut cheat sheet on `?`.** One overlay generated from the shortcut registry (never a hand-written list), grouped by screen, opened by `?` outside a text field and closed by `?`/Esc. The Reader uses the same component for its own list. Unrebindable OS shortcuts are shown muted | P2 |
| FR-UI-08 | **Superseded by the two first-run tours (FR-UI-09, FR-RDR-50).** The earlier "two or three dismissible hints" idea is retired: onboarding has one source of truth, the live app tour and the live reader tour, with no separate per-hint flags. | P2 |
| FR-UI-09 | **App tour (first run, hybrid, live over the real UI).** Offered once after the setup wizard hands over to the shell, on whatever screen it lands on, as a non-blocking "Start tour / Skip" card — never a blocking overlay. **Seven content steps, every step individually skippable and Next-able, in the core order:** **(1) The rail** — clusters and Ctrl+B; Next. **(2) Your repos** — Extensions Repos tab beside the add form; repos from setup are already there, so this is a look-don't-touch stop. **(3) Install a source** — the Extensions tab with the first Install button as a second hole (works whichever tab was left selected); completes early when an extension really installs. **(4) Meet your sources** — Discover's Sources tab with the source picker and its open panel as extra holes; completes early when a source is picked. **(5) Pick a title** — first cover in the source's grid; completes early on arriving at the details page. **(6) Add a title to the library** — waits on the details page the user opens (never skips or blocks while it is closed) and completes early when the add lands. **(7) Download a chapter** — same page, a real chapter row; completes early when the download starts. Final card: three next steps and where to replay. The tour never performs an action itself — no auto-install, auto-repo, auto-library-add, auto-download or setting write — and a missing target on a screen the tour opened itself is skipped without an empty card; steps with a completion never deadline-skip because Next always works. **The overlay dims with one scrim at about 68 % black-navy and rounded cut-out holes (target rect + 8 px, target radius, plus any extra holes), has no blur anywhere, and blocks clicks with cells built from the empty space outside the holes — inside a hole the target receives real clicks, hover, focus and typing and renders exactly as with no tour. While an app dialog is open the tour yields (no dim, blockers or keys); a step waiting for its page likewise leaves the page clickable until its anchor mounts.** Skip, Done and closing the offer card all mark it seen; replay from About (`TourReplayCard`). Reader tour FR-RDR-50 stays deferred. | P2 |

### 4.20 Discover (FR-DSC)

Discover is **Browse's second tab** (`Discover | Sources`), not a sidebar item and not part of Library. Sources is the existing per-source screen and is untouched. Discover lists AniList's public catalogue and hands the actual reading to the user's own installed sources; it is **off until the user opts in** (D-67, D-68). No reading site is ever a data source, is ever named in the app, or appears in the demo.

| ID | Requirement | Pri |
|---|---|---|
| FR-DSC-01 | **The tab.** Browse gains a second tab, `Discover | Sources`, inside the existing Browse TopBar (no new sidebar item — Ctrl+1..6 and the app-tour copy depend on the current order; no Library placement). The last-used tab is remembered through `ui.viewPrefs` (one new registry key, D-61) and **Sources stays the default** until the user turns online discovery on. **Naming (D-75).** The visible tabs are **Catalogue | Sources**; `discover` remains the identifier in the URL parameter (`?tab=discover`), the route (`#/discover/<id>`), the preference key and every stored link. | P1 |
| FR-DSC-02 | **Opt-in before any network.** A one-time card on the Discover tab — "Discover uses AniList to list popular manga. Turn it on?" — plus a switch on the existing Settings → Content board (one board, not a new screen). **No AniList request of any kind happens before opt-in**; with discovery off the tab shows the card and nothing else. | P0 |
| FR-DSC-03 | **Main-process AniList.** All AniList requests run in the main process behind new IPC in the shape of the existing `discovery:*` channels; the renderer's CSP is never loosened (D-28/D-38 — `connect-src` stays `'self' + engineOrigin`). Covers are fetched and cached by main and reach the renderer as `data:` URLs through the existing cover cache. Results are cached for hours; never a request per keystroke. | P0 |
| FR-DSC-04 | **Honest labels.** Rows are labelled **Trending / Popular / Top rated** — never "Weekly"/"Monthly" or any period the data does not support. Every score is AniList's, shown "via AniList" with a visible **"Powered by AniList"** credit; the app never invents, re-scales or averages a rating. AniList's terms and rate limit (owner: roughly 90 requests/min) are read and recorded in this section before the real provider is built. | P0 |
| FR-DSC-05 | **Featured, genres and origins.** A featured cover carousel with a rating chip; a horizontally scrollable genre chip row with an arrow (All plus AniList genres, tags as a finer filter); and an origin chip row **All / Japan (manga) / Korea (manhwa) / China (manhua)** taken from AniList's country-of-origin field (verified before the real build; Western comics are not promised). | P1 |
| FR-DSC-06 | **Catalogue rows.** Trending now, Popular and Top rated sections over the AniList catalogue, each row a poster-card grid with loading skeleton, empty and failure states (FR-UI-01). | P1 |
| FR-DSC-07 | **Superseded by FR-DSC-20 — moved to Phase 2.** "Latest from your sources" is no longer a v1 row. | P2 |
| FR-DSC-08 | **Superseded by FR-DSC-19 — moved to Phase 2.** The source-checking "Where to read it" panel is no longer v1 behaviour; v1 hands off through the info panel and one prefilled search (FR-DSC-16/17). | P1 |
| FR-DSC-09 | **Confirmed manual matches are local and portable (Phase 2).** A "Search manually" match the user confirms is stored on device as `{ anilistId, sourceId, sourceMangaKey, confirmedAt }` — no personal data, no identifier, no analytics and no network call for it in this stage — in a shape that could later be contributed (contributing is LATER, D-67). | P2 |
| FR-DSC-10 | **Failures use the shared classifier.** AniList down, offline and timeout render through `describeFailure` with the shared artwork and a working Retry; the rest of the app is unaffected. Copy follows the no-machinery-words rule — no "engine", "GraphQL", "repo", "endpoint" on screen. A silently empty pane is a defect (FR-UI-01). | P0 |
| FR-DSC-11 | **18+ reuses the existing switch.** The Settings → Content 18+ switch (FR-NSFW-05) controls Discover: off means only non-adult titles are requested and adult titles never render; on means everything; borderline titles get a small badge like MIXED sources. The adult flag comes from AniList and applies **only** to Discover — D-17 and FR-NSFW-03 stay exactly as they are for engine data. | P0 |
| FR-DSC-12 | **Demo first, typed providers.** The UI is built against a typed `DiscoveryProvider` interface (search, featured, trending, popular, topRated, byGenre, byOrigin, genres) and a typed `SourceMatcher` interface for Phase 2, each with a fixture implementation used only by the demo, so swapping in the real provider changes no screen. The demo lives on the dev-only route `/dev/discover-fixture`, rendered inside the real Browse frame (same precedent as `/dev/components`), unreachable from production navigation and clearly labelled "Demo data"; it also carries a clearly labelled **"Preview of a later version"** variant of the info panel showing the Phase-2 source list. Nothing fake ever ships on a real route. | P1 |
| FR-DSC-13 | **Design.** Borrow the *pattern* from the owner's reference images — scrollable genre chips with an arrow, poster cards with a hover panel and one main button, a featured cover row with a rating chip, a "connect a source" pill — using only the app's own tokens; no other app's assets, colours or branding. **No banner artwork on Discover** (owner, 2026-11-06). | P2 |
| FR-DSC-14 | **Privacy.** With discovery on, search/browse terms and the user's IP reach AniList; no account, no reading history, no library contents and no identifier leave the device; there is no analytics call and no network call before opt-in. AniList read-only access is **not** our backend — Stage 9's gate (SRS sections + published privacy policy before any backend of ours) applies only to the LATER backend provider (D-67), not to direct read-only AniList calls. When the real provider ships, the local-only wording (README intro, SRS §1.2/§2.1, PRD local-first bullet, Settings copy, About) is updated in the same release. | P0 |
| FR-DSC-15 | **Sources of data.** AniList only for v1 (public, read-only GraphQL, no account). MangaDex is an optional LATER addition for a "latest updates" row, added only after its terms are read and recorded. **No reading site is ever a data source**, is named in the app, or appears in user-facing docs text or the demo. | P0 |
| FR-DSC-16 | **The title page.** Clicking a card opens a full title page at `#/discover/<anilistId>`, not an overlay: cover, title and alternate titles, rating "via AniList", format / status / origin, genres, synopsis with **Read more**, **Official links** from AniList's external-links field (the field is verified before the real build and the section is dropped if absent), and the **"Where to read it"** check (FR-DSC-19). Back returns to the Discover tab with its search text and filters intact, and the page survives a reload. No banner artwork (D-67). **Acceptance addenda (2026-11-15).** A title with no cover art draws its generated cover at hero emphasis (tone gradient plus a centred initial, D-78) rather than an empty slot; tags stop at eight with a `+N more` control that expands and reads **Show fewer** (D-76); Back returns to the page the title was opened from, with the title page only as the fallback. | P1 |
| FR-DSC-17 | **Find in my sources / Search manually.** The title page's primary action is the installed-source check (FR-DSC-19). The manual handoff stays behind **Search manually**: Browse → Sources in Search mode with the title prefilled, on the last-used source, with the source picker available. With no sources installed both show the no-sources onboarding state (FR-DSC-18). Installing or removing an extension refreshes anything that depends on sources. | P1 |
| FR-DSC-18 | **No preinstalled extensions.** The public build preinstalls no extensions and recommends no source sites; it ships the three default extension stores (`DEFAULT_SEED_REPOS`) so the catalogue is usable (owner request, 2026-12-20). With no extensions installed, Discover and "Find in my sources" show three plain steps — Extensions → Repos → Add repo → install — **with no site names**. A one-line note says some titles are licensed and absent from most sources. | P1 |
| FR-DSC-19 | **"Where to read it" — installed-source check (v1, promoted 2026-11-11).** The title page checks the **installed** sources with the AniList title plus alternate titles, results appearing source by source with a per-source timeout and a cache, and a small concurrency cap so one slow source never blocks the others or the page. States: **Checking** / **Found** — "Read on {source}" opens **that manga's** details page in that source (not the source's front page), "Continue Ch N" when progress exists (shared `readButtonState` + progress store, never recomputed), and an "In library" badge once Library exists / **Not found** (only after the source answered) / **Add a source to check more** (button to Extensions). It can only check **installed** sources: the extension catalogue lists extensions, not the titles inside them, so an uninstalled extension is never named as a result — it is reachable only through the opt-in **Check more sources** (FR-DSC-22). "Installed source" and "downloaded chapter" are different things and the panel never conflates them. **Search manually** stores the confirmed match locally (FR-DSC-09). **Row rule (2026-11-15).** The engine's own local library (`eu.kanade.tachiyomi.source.local`) answers "not in this source" for almost every catalogue title, so its row is printed only when it has a candidate; every other source keeps its row, so "Not in this source" still means something. Extensions' **Visit** reaches this panel's neighbours through `/browse?tab=sources`, never the remembered tab (D-77). | P1 |
| FR-DSC-20 | **Phase 2 — "Latest from your sources" (specced now, built later).** The installed sources' Latest lists mixed into one row, filled in **per source as each answers** — a slow source never blocks the row or the rest of the tab; results are cached; adult sources are excluded unless the 18+ switch is on. The genre/origin chips do **not** filter this row (source-side filters are unreliable). With no sources installed it shows the FR-DSC-18 onboarding state. | P2 |
| FR-DSC-21 | **Search box (added in the 2026-11-06 revision).** A search box over AniList titles: **debounced about 400 ms with a 3-character minimum**, so typing never makes a request per keystroke. A shorter term keeps the current rows on screen and the box says "Type at least 3 characters"; a longer one replaces the catalogue rows with results, and clearing it restores them. Search applies the same visible filters (origin, genre, 18+) and the same three states (skeleton while it runs, a plain "No matches" empty state, a failure with Retry). | P1 |
| FR-DSC-22 | **Phase 2b — "Check more sources" (opt-in; specced 2026-11-11, built after FR-DSC-19).** Uninstalled extensions are never listed as having or missing a title. The title page offers **Check more sources**, which opens the extension catalogue for the user to tick **at most 3** extensions. The app then, sequentially and only for this check: shows the same untrusted-code confirmation as adding a repo, installs each ticked extension, searches it for the title plus alternate titles, and shows Found / Not found per extension as each answers. It never installs silently or in the background, never installs anything the user did not tick, respects the 18+ switch, and ends with **Keep these** / **Remove them** (nothing is kept without a yes). Results are cached so a repeat check needs no install. It only ships if a measurement shows the engine frees a removed extension's memory before a restart; otherwise the feature stays at FR-DSC-19 and this row is dropped. | P2 |

---

## 5. Data requirements

### 5.1 Disk layout
```
<Data folder>/                    (default %APPDATA%\YomuVerse)
  yomuverse.db                    YomuVerse SQLite (extras)
  settings.json                   app settings
  suwayomi/                       engine data (library, extensions, config, local sources)
  cache/pages/  cache/covers/     LRU-managed caches
  backups/                        default backup location
  logs/                           rotating logs
<Downloads folder>/               (default under Data folder; user may point to another drive)
%APPDATA%\YomuVerse\data-location.json   { "dataDir": "<path>" }  (always in default userData)
```

### 5.2 Identity keys and routing

**Keys are database-internal. They are never placed in a URL.**

- `manga_key` = `<sourceId>:<mangaUrl>` (stable across engine reinstalls; engine numeric IDs are resolved at runtime and never persisted in our DB).
- `chapter_key` = `<manga_key>#<chapterUrl>`.
- All YomuVerse tables reference these keys so that a future sync layer can use them unchanged.

**Why:** `<sourceId>:<mangaUrl>#<chapterUrl>` expands to something like
`MangaDex:https://site/manga/1#https://site/ch/2`. That cannot be a route segment —
`#` is the fragment delimiter and collides with `HashRouter` (2.5), and `://` contains `/`,
which splits into extra path segments.

**Therefore:** routes carry the **engine's numeric IDs** — `/manga/:id`, `/read/:id` (§10).
YomuVerse resolves `manga_key` → engine ID at runtime, in one place, before navigating.
Resolution MUST go through the data layer; components never see a `manga_key` in a URL.

**Verified in Stage 1a (D-05 confirmed):** the engine's `MangaFilterInput` exposes **`sourceId`** and
**`url`** (plus `realUrl`), so `mangas(filter: { sourceId: { equalTo: … }, url: { equalTo: … } })`
resolves a `manga_key` to an engine numeric ID.
**The base64url route fallback previously described here is removed** — routes carry engine numeric
IDs and the resolution is done once, in the data layer. See `docs/engine-api-notes.md` V-11.

### 5.3 YomuVerse SQLite schema (v1)
```sql
CREATE TABLE schema_version (version INTEGER NOT NULL, applied_at INTEGER NOT NULL);

CREATE TABLE favourites (
  manga_key TEXT PRIMARY KEY,
  title     TEXT,
  added_at  INTEGER NOT NULL
);

CREATE TABLE bookmarks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  manga_key  TEXT NOT NULL,
  chapter_key TEXT NOT NULL,
  page_index INTEGER NOT NULL,
  note       TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_bookmarks_manga ON bookmarks(manga_key);

CREATE TABLE reader_prefs (
  manga_key        TEXT PRIMARY KEY,
  mode             TEXT,      -- 'webtoon' | 'horizontal' | 'paged'
  direction        TEXT,      -- 'ltr' | 'rtl'
  fit              TEXT,      -- 'width' | 'height' | 'original'
  zoom             REAL,
  autoscroll_speed INTEGER,   -- 1..10
  updated_at       INTEGER NOT NULL
);

CREATE TABLE events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ts          INTEGER NOT NULL,
  type        TEXT NOT NULL,  -- see 5.4
  manga_key   TEXT,
  chapter_key TEXT,
  page_index  INTEGER,
  payload     TEXT            -- small JSON, optional
);
CREATE INDEX idx_events_ts   ON events(ts);
CREATE INDEX idx_events_manga ON events(manga_key, ts);

CREATE TABLE reading_time (
  day       TEXT NOT NULL,    -- YYYY-MM-DD, local time
  manga_key TEXT NOT NULL,
  seconds   INTEGER NOT NULL,
  PRIMARY KEY (day, manga_key)
);
```

### 5.4 Event types
`chapter_opened`, `chapter_read`, `library_added`, `library_removed`, `favourited`, `unfavourited`, `download_completed`, `bookmark_added`. Page-level progress is **not** an event; it is stored by the engine and in reader state. Events are never written in Incognito.

### 5.5 `settings.json` (v1 keys)
```json
{
  "version": 1,
  "sidebarCollapsed": false,
  "theme": "dark",
  "accent": "blue",
  "fontScale": 1.0,
  "showAdultContent": false,
  "adultConfirmedAt": null,
  "blurAdultCovers": true,
  "incognito": false,
  "setupCompleted": false,
  "repos": [],
  "reader": {
    "mode": "webtoon", "direction": "ltr", "fit": "width", "background": "dark",
    "preloadPages": 3, "autoScrollSpeed": 4, "pauseOnBlur": true,
    "endOfChapter": "prompt", "pageTurnSeconds": 8
  },
  "updates": { "intervalHours": 12, "skipCompleted": true, "notify": true },
  "tray": { "startMinimized": false, "closeToTray": false, "launchAtLogin": false },
  "downloads": { "maxConcurrent": 2, "autoDownloadNext": false, "keepAfterRead": true, "compress": false },
  "storage": { "cacheLimitMb": 500, "autoBackup": "off", "keepBackups": 5, "backupDir": null },
  "shortcuts": {}
}
```

### 5.6 Data integrity
| ID | Requirement | Pri |
|---|---|---|
| DAT-01 | SQLite opened with WAL mode and foreign-key/pragma defaults set once in the data layer | P0 |
| DAT-02 | Every write to `events`/`reading_time` is skipped when Incognito is on | P1 |
| DAT-03 | `settings.json` writes are atomic (write temp file, then rename) and validated against a schema on load; invalid files fall back to defaults and are backed up | P0 |
| DAT-04 | No user data is sent anywhere. The only outbound traffic is to the user's sources/extension repos, GitHub Releases (app updates), and the loopback engine | P0 |

---

## 6. External interface requirements

### 6.1 User interface and design system
Visual style is defined by the mockup boards in `info/`; layout and component styling follow them, subject to section 11.

| Token | Value (confirm by sampling the logo) |
|---|---|
| Background | `#050B1F` |
| Surface | `#0B1533` |
| Accent blue | `#2EA8FF` |
| Accent purple | `#7C5CFF` |
| Text | `#FFFFFF` (secondary text at least 4.5:1 contrast on surfaces) |
| Radius | 12 px cards, 999 px chips/pills |
| Body text | at least 14 px, user-scalable 80 to 130% |
| Motion | Framer Motion for sidebar, dialogs, toasts; MUST respect `prefers-reduced-motion` |

Define tokens once as Tailwind v4 theme variables. Light theme is P1 and MUST reuse the same component structure.

### 6.2 Engine interface (Suwayomi GraphQL)
| ID | Requirement | Pri |
|---|---|---|
| INT-01 | A typed GraphQL client is generated from the running engine's schema (introspection) and committed; queries live in feature folders | P0 |
| INT-02 | Server-state caching and request de-duplication SHOULD use TanStack Query (or equivalent) so screens stay responsive while the engine is busy | P0 |
| INT-03 | Page images are loaded from the engine's image endpoints through `<img>` with lazy loading and decode hints; no base64 inlining | P0 |
| INT-04 | The implementing agent MUST produce `docs/engine-api-notes.md` listing the exact queries/mutations used and any **VERIFY** results (config keys for repos, root/data directory, downloads path, backup/restore, local source, NSFW flags, library update trigger and status) | P0 |

### 6.3 Operating-system interface
Tray, notifications, global shortcut, login item (`app.setLoginItemSettings`), native dialogs, file drag-and-drop, `shell.openPath` for folders. All behind the typed `window.api` bridge.

### 6.4 Installer
NSIS, per-user install by default with option to change directory, desktop and Start menu shortcuts, `deleteAppDataOnUninstall: false`, bundled JRE and engine as `extraResources`. Target installer size at most about 350 MB (trim the JRE with `jlink` if needed).

---

## 7. Non-functional requirements

| ID | Category | Requirement (targets measured on a CPU-only Windows 11 laptop) | Pri |
|---|---|---|---|
| NFR-01 | Performance | Window with UI visible within **3 s** of launch. **Engine-ready measured on the reference laptop with the agreed method** — wall clock from process spawn to the first successful *authenticated* GraphQL response — gives **15,133 / 15,564 / 15,057 ms** with one store configured and one extension installed (`docs/engine-api-notes.md` §3.1). The committed target is therefore **engine ready within 20 s**, with a **hard timeout of 60 s** after which the error screen (SYS-03) appears. Skeleton states MUST show in between. The margin is only ~5 s and boot cost scales with how much the engine must load, so re-measure if the engine version or extension count changes | P0 |
| NFR-01a | Performance | Scroll performance is **verified by a throwaway spike at the end of Stage 0** on the reference laptop, before reader code is written: 150 tall placeholder images, native scroll + rAF. The **pass bar MUST be fixed and written down before measuring**. If it fails, apply mitigation in this order: `content-visibility` → `decoding=async` → `createImageBitmap` resize → smaller decoded-image window | P0 |
| NFR-02 | Performance | Reader first page visible within 1.5 s after the source responds; scrolling and auto-scroll hold 60 fps on integrated graphics with 100+ page chapters | P0 |
| NFR-03 | Performance | Library of 500 titles scrolls smoothly (virtualized grid); chapter lists of 1,500 rows are virtualized | P1 |
| NFR-04 | Memory | Reader keeps decoded images within a window around the viewport; a long webtoon chapter MUST NOT grow memory unbounded | P0 |
| NFR-05 | Reliability | Engine crash or source failure never crashes the UI; every network error has a visible, recoverable state | P0 |
| NFR-06 | Reliability | Data-folder moves and restores are transactional (verify, then switch, then delete) | P0 |
| NFR-07 | Security | Renderer sandboxed, strict CSP, no remote code, IPC input validated, engine loopback-only, external links opened in the system browser | P0 |
| NFR-08 | Security | No secrets in the repo; `seed-repos.json` and any local config listed in `.gitignore` | P0 |
| NFR-09 | Privacy | No telemetry or analytics in v1. Any future analytics MUST be opt-in | P0 |
| NFR-10 | Usability | All primary actions reachable by keyboard; visible focus rings; text contrast at least 4.5:1; hit targets at least 32 px | P0 |
| NFR-11 | Usability | Works at 1100 x 700 up to 4K; sidebar adapts (FR-NAV-04) | P1 |
| NFR-12 | Compatibility | Windows 10 21H2+ and Windows 11, x64 | P0 |
| NFR-13 | Localization | English only in v1; all user-visible strings in one module so translation can be added | P2 |
| NFR-14 | Maintainability | TypeScript strict, no `any`, small files, feature-folder structure (below), lint and typecheck pass in CI | P0 |
| NFR-15 | Testability | Unit tests written **when the code is written, not at the end**: schema migrations land with Stage 1b, auto-scroll speed math lands with Stage 3, settings validation with Stage 1b, key→ID mapping with Stage 1b, folder-move logic with Stage 7. A test runner (Vitest) MUST be configured in Stage 0 so later stages can use it. Smoke test: app starts, engine becomes ready, authenticated GraphQL ping succeeds. **E2E level (Stage 7.5, D-62):** static gates are necessary and not sufficient — the built app MUST also be driven end-to-end (Playwright `_electron`, a throwaway Data folder, real bundled engine) from first launch through install → browse → read → relaunch, and that run is a required step before a release. Unit tests stay the first line; the E2E run covers wiring and real-engine facts a unit test cannot see | P0 |

Suggested source structure:
```
src/
  main/        db/ engine/ ipc/ services/ (tray, updater, backup, storage)
  preload/
  shared/      config.ts (APP_NAME, flags), types
  renderer/src/
    app/ components/ store/ lib/ (graphql client, shortcuts)
    features/  library/ updates/ recent/ browse/ details/ reader/
               downloads/ extensions/ categories/ stats/ storage/
               settings/ about/ setup/ community/
```

---

## 8. Legal, distribution, and configuration

### 8.1 Position
YomuVerse is a reader. It hosts no content and ships no extensions or content sources. Extensions are installed by the user from repos the user (or, in the owner's private build, the local seed file) supplies. Many third-party sources host unlicensed material; that is outside our control, so the public build stays clean.

### 8.2 Build variants
| Setting | Owner's private build | Public/distributed build |
|---|---|---|
| `seed-repos.json` | Optional local extras (git-ignored) | Optional local extras; three working stores are built in to both builds (`DEFAULT_SEED_REPOS`) |
| Adult content | Off until enabled and confirmed | Off, same behaviour |
| `FEATURE_COMMUNITY` | Off (on for demos) | Off until backend exists |
| Cover/demo art | Real covers appear only from the user's own sources | Placeholder art only in repo, screenshots, store listings |
| Branding | YomuVerse name and logo | Same. Mihon's name and logo MUST NOT be used |

### 8.3 Obligations
1. Preserve license and copyright notices for Suwayomi-Server and any bundled library; list them in About (FR-ABOUT-03). Confirm exact license obligations of the Suwayomi release being bundled before shipping.
2. Disclaimer in About and in the first-launch wizard.
3. 18+ gate is self-declared (FR-NSFW-02); do not describe it as age verification.
4. Check the "YomuVerse" name, domain, and GitHub repo availability before public release.
5. No real manga covers or pages in the repository, demo data, or public screenshots.

### 8.4 Configuration flags
| Flag | Where | Default |
|---|---|---|
| `APP_NAME` | `src/shared/config.ts` | `"YomuVerse"` |
| `FEATURE_COMMUNITY` | `src/shared/config.ts` / build env | `false` |
| `SEED_REPOS_FILE` | build-time path to `seed-repos.json` | unset (public) |
| `ADULT_DEFAULT` | config | `false` |

---

## 9. Keyboard shortcuts (defaults; all rebindable except Esc)

| Action | Default | Scope |
|---|---|---|
| Library / Browse / Updates / Recent / Downloads / Extensions | Ctrl+1 / 2 / 3 / 4 / 5 / 6 | Global |
| Settings | Ctrl+, | Global |
| Quick search | Ctrl+K | Global |
| Toggle sidebar | Ctrl+B | Global |
| Boss key (hide to tray, press again to restore) | Ctrl+Shift+H | System-wide |
| Start / pause auto-scroll | Space | Reader |
| Scroll, or change auto-scroll speed while active | Up / Down | Reader |
| Previous / next page (chapter in webtoon mode) | Left / Right | Reader |
| Previous / next chapter | `[` / `]` | Reader |
| Fullscreen | F, F11 | Reader |
| Focus mode (hide all UI) | H | Reader |
| Bookmark page | B | Reader |
| Go to chapter | Ctrl+G | Reader |
| Zoom in / out / reset to fit width | Ctrl+= / Ctrl+- / Ctrl+0 | Reader |
| Exit fullscreen or focus, then go back | Esc | Reader and dialogs |

---

## 10. Screen inventory

| Screen | Route | Mockup reference in `info/` | Notes |
|---|---|---|---|
| First launch wizard | `/setup` | Settings/First launch board | **Redo as full-screen** (no sidebar); add repos and 18+ steps |
| Library | `/library` | Library concept (first board) | **Redo**: no right panel, heart + unread badge, Favourites chip |
| Updates | `/updates` | none | Build from design system |
| Recent | `/recent` | none | Build from design system |
| Browse + search results | `/browse` | Browse/Search board | Per-source, remove ratings/trending |
| Manga details + chapters | `/manga/:id` | Details/Chapters board | `:id` is the **engine's numeric manga ID**, not a `manga_key` (5.2). Remove ratings/bios/related/share; add Community (flagged) |
| Reader | `/read/:id` | Reader boards | `:id` is the **engine's numeric chapter ID** (5.2). **Add auto-scroll bar and scrubber** |
| Downloads | `/downloads` | Download queue board | As drawn |
| Extensions | `/extensions` | none (Settings > Sources board is wrong) | New: repos, install, update, 18+ |
| Categories | `/categories` | Categories board | Seed with user shelves, not genres |
| Statistics | `/statistics` | Statistics board | As drawn |
| Data and storage | `/storage` | Data and storage board | Backups exclude downloads |
| Settings | `/settings/*` | Settings boards | Appearance, Reader, Shortcuts (rebindable), Downloads, Content, Advanced |
| About | `/about` | none | FR-ABOUT |
| Empty / loading / error / confirm | n/a | none | Shared components (FR-UI) |

---

## 11. Design overrides (apply to every mockup)

```
DESIGN OVERRIDES
- Mockups are visual style only. All data comes from Suwayomi-Server GraphQL; do not render fields it cannot supply.
- Navigation: flat, collapsible sidebar. No "More" page. No user/"Online" badge.
- Remove: ratings, rating counts, view counts, author bios, "More like this", trending/top-rated/new-release banners, share buttons, genre-as-category entries.
- Browse is per source: source picker, Popular/Latest tabs, search, source-provided filters only.
- Manga details: virtualized chapter list (no pagination), bulk select, source selector (later), 18+ badge, Community section behind FEATURE_COMMUNITY.
- Reader: add floating auto-scroll bar (play/pause, speed 1-10), page scrubber with page count, focus mode, bookmark. Sidebar hidden in reader.
- Settings > Sources is replaced by the Extensions screen (repos, install/update, language filter, 18+ toggle with confirmation).
- First launch is a full-screen wizard without sidebar.
- Backups exclude downloads. Categories are user shelves plus built-in Favourites.
- Shortcuts are rebindable.
- Use placeholder art in demo/dev data.
```

---

## 12. Acceptance criteria and MVP

### 12.1 MVP (all P0 requirements) is done when
1. A clean Windows 11 laptop runs `npm run dev` and the YomuVerse window opens with the flat, collapsible sidebar.
2. First-launch wizard completes, engine starts, preloaded repos appear.
3. An extension can be installed from the Extensions screen.
4. Browsing a source, searching, and opening a manga shows details and a virtualized chapter list.
5. A chapter opens in webtoon mode; Space starts auto-scroll, Up/Down change speed, wheel input pauses it, end of chapter prompts for the next.
6. Paged mode works in LTR and RTL; fullscreen and focus mode work; progress resumes after restart.
7. Manga can be added to the Library with categories; Favourites heart works; unread badges and Recent update correctly.
8. Data and Downloads folders can be chosen at setup. **Changing them afterwards without data loss is v1 (Stage 7, FR-DATA-02/03), not MVP.**
9. Adult content is hidden by default and the confirmation dialog gates it.
10. No `localStorage` use, no engine exposure beyond loopback, no crashes when the network drops.

### 12.2 Definition of done for any feature
Implements the cited requirement IDs, has loading/empty/error states, is keyboard operable, passes typecheck and lint, includes tests where NFR-15 lists them, matches the mockup style after section 11 overrides, and documents any **VERIFY** result in `docs/engine-api-notes.md`.

---

## 13. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Suwayomi API or config differs from assumptions | Rework of Stage 1 to 2 | Verify first (INT-04); isolate behind the data layer |
| Extensions break or disappear | Sources stop working | Extension update badge, multiple repos, local `.cbz` fallback |
| Cold start slow on CPU-only machines | Poor first impression | Skeleton UI, engine start in parallel, show progress |
| Installer size (JRE) | Large download | `jlink`-trimmed runtime, measure early |
| Unsigned exe triggers SmartScreen or antivirus warnings | Install friction | Document "More info, Run anyway"; consider code signing before public release |
| Data-folder move corrupts data | Data loss | Copy, verify, switch, keep old copy until user confirms; backup before move |
| Repos contain unlicensed or adult sources | Legal/safety exposure | Public build ships empty repos; adult gate; disclaimer |
| Port conflicts or leftover Java processes | Engine fails to start | Dynamic port, orphan cleanup on launch |
| Scope creep (Trending, accounts) | Delays MVP | Strictly P2; community behind a flag |

---

## 14. Open questions and assumptions

| # | Item | Working assumption |
|---|---|---|
| 1 | Reader priority | Webtoon-first, paged mode fully supported |
| 2 | Distribution | Personal use first; public build kept clean per section 8 |
| 3 | **VERIFY** list | **Answered.** All items recorded in `docs/engine-api-notes.md` (Stage 1a, completed 2026-10-14). Six corrections flowed back into this SRS — see that file §7 and §15 |
| 4 | Font | A single clean UI font (for example Inter), chosen in Stage 0 |
| 5 | Name and domain | "YomuVerse" availability not yet checked |
| 6 | Code signing | Not planned for v1 |
| 7 | Platforms | Windows only in v1; macOS/Linux later if wanted |
| 8 | Stage plan | To be re-cut from this SRS (P0 to P2 and requirement IDs) before OpenCode starts |

---

## 14.1 VERIFY list (authoritative)

Every item below is answered by running the real engine and recorded in `docs/engine-api-notes.md`.
**Stage 1a is complete (2026-10-14).** Six assumptions were wrong and were corrected into this SRS
— see `docs/engine-api-notes.md` §7. **V-10 was exercised and the SRS was wrong** (the engine needs a `.jar`, not a `.apk` — see FR-EXT-09). V-06 (local source) remains **"API exists, not exercised"** and gates Stage 5. The `fetchSourceManga` NPE was investigated and resolved: a stale source id, not an engine defect (D-22).

### Engine configuration
1. `server.ip` — confirm `127.0.0.1` binds and the port is unreachable from the network
2. `authMode=basic_auth` — confirm a random per-launch password works and what the engine does if unset
3. `server.webUIEnabled=false` — confirm it disables the bundled web UI without breaking the API
4. Config file name and location on disk (`server.conf`?)
5. Root / data directory option, and how it is passed at launch
6. Downloads path setting
7. Current minimum JRE version
8. `-Xmx` headroom for a 100+ page webtoon chapter read
9. Default port and default auth behaviour if we get the config wrong

### Extension stores (previously "repos")
10. Config/API key for adding an extension repo or store
11. **Which index formats the engine accepts** — `.min.json`, `.json`, `.pb` (FR-EXT-04a)
12. **Engine 2.3+ migration of repos → Extension Stores**, and whether entries are dropped on upgrade (SYS-12)
13. API for listing stores and their extensions
14. API for installing / updating / uninstalling an extension
15. ~~**API for installing an extension from a local `.apk`**~~ — **ANSWERED, and the assumption was wrong.** The API is `installExternalExtension(input: { extensionFile: Upload })` over a GraphQL multipart request, and it needs a **`.jar`, not a `.apk`** (an `.apk` throws `java.lang.VerifyError` in the extension's constructor). No REST install route exists, and the engine's parser substitutes files into **top-level** variables only. See FR-EXT-09 and `docs/engine-api-notes.md` §6.1
16. Package name exposed per extension, for de-duplication (FR-EXT-10)
17. Extension update-check trigger and status

### Content and metadata
18. **NSFW flags at source level and at manga level** (FR-NSFW-03) — and whether the app may claim a per-manga rating
19. Source-provided filters, and Popular/Latest support (FR-BRW-02, FR-BRW-04)
20. Local source behaviour for `.cbz` / `.zip` / image folders (FR-DL-05)

### Library and data
21. Backup and restore API, and what the backup contains (FR-DATA-06)
22. Library update trigger and how to observe progress/status (FR-UPD-01)
23. Cache ownership — which layer caches pages and covers (2.2)
24. GraphQL paging for large chapter lists (1500 rows, FR-DET-04)

### Rendering and transport
25. **GraphQL filter for manga by `sourceId` + source-relative URL** — the key→ID resolution in §5.2
26. Image endpoints: are pages/covers proxied through the engine, or direct from the source host? This decides whether a strict CSP is possible (SYS-06, NFR-07)
27. Whether `Authorization` is honoured on image endpoints, and via header or cookie (SYS-02a)

---

## 15. Change log

| Version | Date | Notes |
|---|---|---|
| 0.1 | 2026-10-12 | First draft from planning conversation and mockup review |
| 0.2 | 2026-10-12 | Applied external design review: loopback auth + `webRequest` header injection (SYS-02/02a/02b); YomuVerse owns the repo list, reconciled into the engine each launch (SYS-11/12); app stops parsing index files (FR-EXT-04a); new FR-EXT-09 (local APK) and FR-EXT-10 (de-dupe); routes now carry engine numeric IDs, keys stay in the DB (§5.2, §10); FR-DATA-03 moved to P1/Stage 7; `data-location.json` excluded from backup and regenerated on restore; About uses `logo-full.png` while the sidebar wordmark is a component (FR-ABOUT-01, FR-NAV-02a); updater lifecycle and safety rules (FR-ABOUT-05a..05e); engine-ready time is measured, not assumed (NFR-01); Stage 0 scroll spike with a pre-set pass bar (NFR-01a); tests move earlier (NFR-15) |
| 0.3 | 2026-10-14 | **Applied Stage 1a engine spike results** (`docs/engine-api-notes.md`, engine v2.4.2366). GraphQL is at `/api/graphql`, not `/api/v1/graphql` (§6.2). **SYS-02** rewritten: `BASIC_AUTH` uppercase enum, safe-at-rest `server.conf` rewrite before each launch, real credentials via `-D` only, post-start 401 + loopback self-test that kills the engine on failure. **SYS-04** now requires killing the whole Java process tree via `taskkill /T`. **SYS-13** (new): KCEF off by default, opt-in in FR-SET-06, FR-DATA-04 updated. **FR-BRW-01 / FR-EXT-01**: group by extension, language filter defaults to English, virtualized 1,433-row extension list. **FR-NSFW-01**: three states `SAFE`/`MIXED`/`NSFW`; **FR-NSFW-03**: per-manga badge removed, P2 best-effort genre heuristic instead. **FR-DATA-05**: clear via the engine's `clearCachedImages` mutation, LRU limit demoted to P1/P2. **NFR-01**: measured 11.4/10.3/11.7 s, target 20 s with a 60 s hard timeout. **D-05 confirmed by V-11** — `manga_key`→ID resolves via the `sourceId`+`url` filter; base64url fallback removed (§5.2) |
| 0.4 | 2026-10-14 | **fetchSourceManga NPE investigation.** Root cause was **ours, not the engine's**: `SourceMutation.kt:264` is `GetSource.getSourceOrNull(sourceId)!!`, and the id belonged to an extension that was no longer installed (the store list had been wiped by an earlier cold-start run). Source ids are deterministic and survive a DB reset, which is what made the stale id so hard to see. **FR-EXT-11 (new)**: browse must re-resolve ids from the live `sources` list and must never surface that NPE raw. **FR-EXT-09 rewritten**: the engine loads extensions on the JVM, so the uploaded file must be a **`.jar`, not a `.apk`** (an `.apk` fails with `java.lang.VerifyError`); there is no REST install route, and the multipart parser only substitutes files into **top-level** variables. **FR-EXT-10** count corrected to 1,430. Also recorded: chapter pages are served as engine-relative `/api/v1/**` paths, so **images are proxied through loopback and a strict CSP is viable**. **No engine version pin required** |
| 0.5 | 2026-10-14 | **Plan v0.5, from the engine investigation.** **FR-EXT-09 demoted P1 → P2** and rewritten `.jar`-only (an `.apk` dies with `java.lang.VerifyError`). **FR-BRW-08 (new)**: source-availability guard — confirm a `sourceId` is in the engine's loaded list before any call that takes one, and map a missing source or a bare NPE to **"Source unavailable — install the extension"** with a link to Extensions, never a crash. **FR-LIB-11 (new)**: library items whose extension is uninstalled get a **"Missing extension"** badge, offer a route to Extensions, and keep their progress data. **SYS-14 (new)**: the engine is **pinned to v2.4.2366 with SHA256 `af9feb20…7bfd`**, verified before launch, upgrades deliberate only. **SYS-06a (new)**: CSP is exact — `img-src` and `connect-src` limited to `'self'` and `http://127.0.0.1:<port>`, with main injecting the dynamic port, because the engine proxies pages and covers. **SYS-09**: on every unexpected engine exit, log the exit code and the last 50 engine log lines. **FR-UPD-07**: closing to tray keeps the engine running so scheduled checks and downloads continue |
| 0.6 | 2026-10-16 | **Reader additions, owner-approved wording, docs only — nothing implemented.** **FR-RDR-07 (new, P1)**: horizontal scroll mode (fit height, side-by-side, LTR/RTL with mirrored scrubber, wheel deltaY maps to horizontal, warn or default to vertical for webtoon strips). **FR-RDR-10 amended**: floating bar also holds a Vertical/Horizontal/Paged toggle and an LTR/RTL toggle; settings adjust live; bar pinnable. **FR-RDR-11 amended**: speed 1..10 maps exponentially between configurable MIN (default 30 px/s) and MAX (default 400 px/s); presets Normal 400 / Fast 800 / Turbo 1200; constants in one config file. **FR-RDR-18 amended**: `useAutoScroll` is axis-aware (`{ axis: 'y' \| 'x', reverse: boolean }`) with unit tests for both axes. **FR-RDR-33 (new, P1)**: mode/direction switch mid-chapter preserves position. **FR-RDR-34 (new, P1)**: stall-aware auto-scroll with a "waiting for page" indicator. **FR-RDR-06 split**: 06a (P1) page brightness overlay 20–100% + warm night tint, gear-panel sliders, rebindable shortcuts; 06b (P2) invert + brighten-above-100% pending a perf measurement. `reader_prefs.mode` allows `'webtoon' \| 'horizontal' \| 'paged'`. Chapter navigation confirmed as already planned (no rows changed) |
| 0.7 | 2026-10-23 | **Stage 7 sidebar/window requirements, docs only — nothing implemented.** **FR-NAV-10 (new, P1)**: resizable sidebar via an edge drag handle, 64 px minimum, ~400–480 px cap and never more than ~35–40 % of window width, persisted in `settings.json`, double-click resets to 264 px. **FR-NAV-11 (new, P1)**: narrow-window overlay mode — floating sidebar over a blurred/dimmed backdrop, closed by backdrop click or Esc, threshold coordinated with FR-NAV-04 (and the built shell's 1000 px auto-collapse, D-42). **FR-NAV-12 (new, P1)**: lower the minimum window size for half-screen use at 100 %/150 % scaling, verified across the full layout first; below it the sidebar must be overlay mode. The three are one combined design and scheduled together in Stage 7 |
| 0.8 | 2026-11-05 | **Continuous chapters planned after submission (FR-RDR-51, D-66) — docs only, no code.** v1 is unchanged: **FR-RDR-15** now states the built behaviour plainly — the manual "Next: Ch N" card with a button and `[` / `]`, **no 5 s countdown and no "Continue automatically" setting**, and the reader never switches chapters by itself. **FR-RDR-51 (new, P2)** moves auto-advance to a single post-submission behaviour: chapter N+1 joins the same reading surface behind a labelled divider (strip keeps scrolling, paged turns into N+1 page 1), the label/counter/scrubber stay on the chapter in view, the decoded-image window stays bounded to that chapter, each chapter is marked read at its own last page and N+1 gets its own resume record, order comes from `chapterTargets` (FR-RDR-49), a failed N+1 shows the Retry divider, and a global **Continuous chapters: On / Off** drawer toggle (default On when it ships) restores the card. It reuses the existing page fetch and next-chapter preload; no new dependency and no v1 build step. The SRS change log had no rows between 0.7 and this one even though FR-RDR-35…50 were added on 2026-11-03/04 — recorded here as a gap, not backfilled |
| 0.9 | 2026-11-06 | **Stage 9 cut into 9a/9b/9c; FR-COM-06…11 added — docs only, no code.** **FR-COM-06** threads keyed `sourceId:mangaId[:chapterId]`, never by title text. **FR-COM-07** spoilers closed by default with a per-comment Reveal; a chapter thread's first post is auto-tagged; no global reveal switch. **FR-COM-08** reading never needs an account — signed-out installs read every thread with a read-only device identity and the signed-out state says what is missing. **FR-COM-09** one-level replies, idempotent likes, deleted-comment stubs that keep replies readable. **FR-COM-10** account deletion removes comments/likes/reports within 30 days plus self-service export; reading history is never uploaded. **FR-COM-11** community never blocks the offline app — one short "needs a connection" line, a failed post keeps its draft with Retry. Stage 9 is cut into **9a** community UI on the mock, **9b** discussions backend behind the same `CommunityApi` (privacy policy first) and **9c** optional accounts, moderation and published policy; reading sync, Trending and analytics stay out of the cut |
| 0.10 | 2026-11-06 | **Discover specified — FR-DSC-01..15, new section 4.20 — docs only, no code.** Browse's second tab (`Discover | Sources`, Sources default, D-61 memory), opt-in card + Settings→Content switch with **no AniList request before opt-in**, main-process requests with the renderer CSP untouched, honest Trending/Popular/Top rated labels + "via AniList"/"Powered by AniList" credit, featured carousel + genre chips, "Latest from your sources" per-source progressive fill, "Where to read it" panel states (Checking/Found/Continue Ch N via shared readButtonState/Not in your sources yet/Search manually), local portable match record `{ anilistId, sourceId, sourceMangaKey, confirmedAt }`, 18+ reusing FR-NSFW-05 (AniList flag Discover-only; D-17/FR-NSFW-03 untouched), failures through the shared classifier with no machinery words, typed `DiscoveryProvider` + fixture demo on `/dev/discover-fixture`. Privacy note fixes the wording sweep (README, SRS §1.2/§2.1, PRD, Settings, About) for when the real provider ships; Stage 9's backend gate applies only to the LATER backend provider, not to direct read-only AniList calls (D-67) |
| 0.11 | 2026-11-06 | **Discover v1 scope revised — FR-DSC-16..20, D-68 — docs only, no code.** Card click is the **info panel** (cover, title + alternate titles, rating "via AniList", format/status/origin, genres, synopsis with Read more, Official links from AniList's external-links field, one button **"Find in my sources"** → Browse → Sources Search prefilled on the last-used source with the picker available; no automatic cross-source search in v1). **Phase 2** (specced, not built) is FR-DSC-19 "Where to read it" (Checking / Found with Read on {source} + Continue Ch N via `readButtonState` + In library / Not found / Add a source to check more; installed sources only; installed source ≠ downloaded chapter) and FR-DSC-20 "Latest from your sources"; FR-DSC-07/08 are marked superseded. Adds the debounced search (400 ms, min 3 chars), origin chips (All/Japan/Korea/China from country-of-origin), tags as finer filter, and the no-preinstalled-sources onboarding (three plain steps, no site names, licensed note; public build preinstalls nothing) |
| 0.12 | 2026-11-06 | **Startup splash and background engine specified — FR-NAV-14 and SYS-15 expanded, D-69 — docs only, no code.** *Splash:* shown only while the window is open and the engine is **not yet running** — a cold start or a Task-Manager reopen; never after the first-run setup (the wizard starts the engine and gates Continue on `ready`), never when the window reopens with the engine already running (SYS-15), never on an in-app engine crash (the existing restarting/failure screens own it). Dark CSS-gradient glow, pulsing `logo-mark`; on ready the pulse stops, "YomuVerse" slides out and the whole lockup glides into the sidebar header while the shell fades in; collapsed sidebar lands mark-only. Minimum ~1 s, "This is taking longer than usual" at ~20 s (NFR-01), the 60 s hard timeout and failure screen still apply, reduced motion is a plain fade, `SURFACE_HEX` over the 64 px caption strip (reconcile with the current `#050B1F` window background), `YOMUVERSE_E2E=1` skips it. Built in Stage 7 **before** the two first-run tours. *Background engine (SYS-15):* **first Stage 8 item, built last before packaging** — the app's main process in the tray plus the engine it manages, **not** a Windows service; Quit stops the whole engine tree (D-14), window close only hides; the "Keep running in the background when the window is closed" setting's **default is an OPEN QUESTION** (recommendation ON, one-time first-close tray note, clear Quit); launch at startup stays OFF (FR-UPD-07); installer/updater/uninstaller stop the tray app and engine and wait for exit; a second launch raises the hidden window (D-58); reopening attaches to the live engine on the same PID with no splash; no idle-timeout kill; Stage 7.5's suite does a real Quit and asserts no engine process remains |
| 0.13 | 2026-11-06 | **FR-DSC-21 added — the Discover search box had no row — docs only, no code.** The behaviour was already in Stage 4.5 and the ROADMAP prompt but missing from §4.20; recorded now: debounced ~400 ms, 3-character minimum, no request per keystroke, a short term keeps the rows and says "Type at least 3 characters", search applies the origin/genre/18+ filters and the same three states with a "No matches" empty state |
| 0.14 | 2026-11-08 | **Sidebar order changed: Browse moved directly under Library; Ctrl+1..6 renumbered — code + docs.** FR-NAV-01 is now **Library (Ctrl+1), Browse (Ctrl+2), Updates (Ctrl+3), Recent (Ctrl+4)** / Downloads (Ctrl+5), Extensions (Ctrl+6), Categories, Statistics, Data and storage / Settings (Ctrl+,), About. Downloads and Extensions keep their numbers; routes, icons, badges, labels and active styling are unchanged. The order and shortcuts live in one place (`src/renderer/src/lib/nav.ts`, `shortcuts.ts`); the sidebar, tooltips, aria labels, key handler and menu all read them. FR-UI-09's Part 2 tour copy and the shortcut table follow the new order. D-70 |
| 0.15 | 2026-11-11 | **Discover source checking promoted to v1 — FR-DSC-16/17/19 revised, FR-DSC-22 added, D-72 — docs only, no code.** Clicking a card now opens a full title page, not an overlay; the installed-source check ("Where to read it") ships with v1 instead of Phase 2, and a found source opens that manga's details page directly ("Continue Ch N" from saved progress). Uninstalled extensions are still never named as a result: "Check more sources" (FR-DSC-22, Phase 2b) is the opt-in way to install up to 3, search, then keep or remove them, and it is dropped if the engine does not release the memory on removal. The prefilled search handoff stays as "Search manually". |
| 0.153 | 2026-12-01 | **Auto-updater moved to a locked Final Stage — docs only, no code.** Owner order: GitHub release and auto-updater are the final stage, after the splash, tours, tray engine and everything else, and start only when the owner says they are pushing to GitHub. Stage 8 in STAGES/ROADMAP no longer delivers or gates an updater; a new **Final Stage: GitHub release and auto-updater** section records tasks a–h in order (public releases repo through MCP with the separate-repo question, `electron-updater` + publish block, main-process module, preload bridge, UI, tag workflow, README release procedure, install test), the constraints (installed NSIS only, strictly higher version, no draft/pre-release, no v1 signing, user data untouched) and a locked-until-instruction status. SRS FR-ABOUT-02/05/05e, FR-SYS-01 and the packaging table now point to the Final Stage. No repo, workflow file or updater code created. |
| 0.154 | 2026-12-03 | **Hybrid two tours + splash long-wait 30 s — FR-UI-09 / FR-RDR-50 / FR-NAV-14 revised, D-65 amended — docs only for the tours; splash code already shipped.** Owner-approved hybrid app tour replaces the old Extensions-then-sidebar two-part plan: five content steps, every step individually skippable — (1) clustered sidebar+shortcuts (Next); (2) add an extension repo (advances only on a real repo add, or Skip); (3) Discover (Next); (4) add a title to the library (real add, or Skip); (5) download a chapter (real download start, or Skip) — ending "Go to Browse / Done". The tour never performs an action itself. Reader tour stays first `loadState === 'ready'`, ≤5 steps (4 paged), every step skippable. FR-UI-08 remains superseded. Splash "This is taking longer than usual" moved 20 s → **30 s** (owner choice; 60 s failure screen unchanged); FR-NAV-14 status line 0/8/30 s and perf budget window follow. STAGES acceptance boxes updated for hybrid action-advance rules. |
| 0.155 | 2026-12-04 | **Update behaviour specified for the locked Final Stage (FR-ABOUT-05f–05s) — docs only, no code.** Owner follow-up extending FR-ABOUT-05 beyond 05e. New rows: **05f** floating update icon (only while an update waits, app-wide bottom-right, hidden in the reader, draggable inside the window, clamped, snapped to the nearest edge, position persisted, soft pulse until first opened, progress ring while downloading); **05g** accent dot on the sidebar Settings item and the Tray & updates tab plus `v0.0.1 · Update available` in the version line; **05h** anchored update panel, not a modal (versions, date, size, markdown notes in a capped scroll region, stateful primary button, View on GitHub / Later / Skip, error with Retry, downloads-in-progress warning, user data never touched); **05i** Settings placement (Tray & updates controls, Advanced limited to Check for updates and last checked so Restart engine stays the only restart there); **05j** one updater store every surface reads; **05k** mock-first build and dev state switch, with only the event wiring left for the Final Stage; **05l** download policy (idle check then every few hours, `autoDownload` off, automatic download never while chapters download, install only on a user action or next quit, never self-restart, critical releases louder but still user-triggered); **05m** panel close behaviour and download that survives closing it; **05n** launch "What's new" card with its exclusion list, tour deferral and the once-only post-update card; **05o** Later capped at two shows per version, Skip storing `skippedVersion` with a dimmed icon and a newer release clearing it; **05p** native OS notification once per release, only when minimised or in the tray; **05q** online gating with `navigator.onLine` plus a failed-request fallback, a quiet offline state, a debounced re-check and a paused "Waiting for connection" download, never blocking startup; **05r** the Tray & updates rows; **05s** the additional store fields and what the dev switch can simulate. FR-ABOUT-05 now points at 05f–05s, and the Final Stage constraints paragraph records the no-self-restart, no-startup-blocking and offline-is-not-an-error rules. |
| 0.156 | 2026-12-04 | **Priority A1–A5, library polish and QoL specified — docs only, no code.** Document version 0.8. New/changed rows: FR-BRW-06 promoted P2→P1 + **FR-BRW-10** (global search entry points; **Ctrl+K stays the palette**); **FR-DET-12** (migrate source with progress + chapter-mapping preview); FR-LIB-08 extended as the app's private mode + **FR-LIB-16** (sort/filter completeness, adds latest chapter); **FR-DATA-14** (one-click full backup), **FR-DATA-15** (Mihon/Tachiyomi import, VERIFY container), **FR-DATA-16** (storage manager); **FR-DL-08** (local source folder), **FR-DL-09** (smart downloads); **FR-CMD-04** (palette action set); **FR-SET-10** (AMOLED black), **FR-SET-11** (data saver). Accent already ships as FR-SET-01. Stage slots: A4/A5/library/palette→4; A2/A3/data-saver→5; A1/AMOLED/storage→7. Tours, splash and the GitHub Final Stage stay last. Tour anchors only for backup, global search and the palette. Reader upgrades (double-page, crop borders, preload next, color filters, tap zones, reading-goal timer, per-manga reader settings) live only in `info/BACKLOG.md` under “Reader upgrades (unscheduled)” — no IDs here, no stage slot |
| 0.157 | 2026-12-05 | **FR-ABOUT-05f revised: the floating update icon stays where dropped — docs only, no code yet.** Owner report: the icon magnet-snapped to the window edges on drop. The row now says: no nearest-edge snapping and no settle animation; the position is x/y fractions of the window size (relative place kept across resize/maximize) persisted locally, with an old edge-based value migrating to bottom-right; clamping only, about 8 px margin, clear of the window controls and the sidebar's clickable area, re-clamped on resize; under ~4 px of movement is a click that opens the panel, more is a drag that never opens it; pointer events with pointer capture for mouse/touch/pen; reduced motion respected; the panel stays anchored to the icon, opens on the side with more space and flips instead of going off-screen; and Settings → Tray & updates gains **Reset icon position**. Fixture must show x/y fractions and a **Move icon to center** test button. STAGES item 1 and its acceptance box updated to match |
| 0.158 | 2026-12-09 | **Reader tour deferred by the owner (FR-RDR-50) — behaviour change, no reader feature removed.** The reader tour is not offered: nothing starts it, so opening a chapter never interrupts reading. The 5-step list (`READER_TOUR_STEPS`) and the reader `data-tour` anchors (`reader-back-title`, `reader-fit-zoom`, `reader-scrubber-host`, `reader-gear`, `reader-bar`) stay in the code, and re-enabling it is mounting `ReaderTourHost` back into `Reader` with its idle gate and the `continueReading` suppression. Verified in the built app: opening a chapter shows no tour for 8 s after the chapter is ready, and the app tour is unaffected. |
