# YomuVerse — Stage Tracker

| | |
|---|---|
| **Purpose** | Track what is built, what passed, and what went wrong |
| **Source of build order** | `info/ROADMAP.md` |
| **Contract** | `info/YomuVerse-SRS.md` |
| **Version** | 0.9 |
| **Date** | 2026-10-23 |

Build **one stage at a time**. A stage is done only when every "Done when" box is ticked *and* the agent has reported the requirement IDs covered, deviations, and VERIFY findings.

Tick a box only on **evidence**: a command output, a screenshot, a number. Paste the evidence under the stage's Report. Not "it should work".

---

## Status board

| Stage | Name | MVP? | Status | Blocked by |
|---|---|---|---|---|
| Pre | Housekeeping + **engine spike (Step A)** | ✅ | ✅ Done (real manga art still in boards) | none |
| 0 | Foundation + scroll-performance spike | ✅ | ✅ Done — shell verified in dev and in the built app (2026-10-16); tagged `stage-0-done` (tag re-pointed 2026-10-19 to `eefc6bc` (annotated object `b0043a1`) — D-50). The **spike is the Stage 3 entry gate**, not a Stage 0 item (D-34) | Pre |
| 1a | Engine: sidecar, loopback, auth, repo reconcile | ✅ | ✅ Done — the engine is wired and verified in the built app (2026-10-20): the restart error screen, the repo reconcile and the single-instance lock all landed with runtime evidence (`docs/evidence/engine/`) | Pre (spike answers), Stage 0 |
| 1b | Storage: SQLite, settings, data-location pointer, GraphQL client, logging | ✅ | ✅ Done — settings + pointer + SQLite + log writer + the typed GraphQL client and loopback image auth all landed; the uninstall-retention setting is deferred to packaging (Stage 8, no installer yet) | 1a |
| 1c | First-launch wizard + folder choice | ✅ | ✅ Done — five-step resumable wizard, folder checks, engine progress, repo selection, 18+ choice, Storage screen (2026-10-22). Install-first-extension moved to Stage 2 | 1b |
| 2 | Discovery | ✅ | ✅ Done (2026-11-02) — discovery screens built and measured; the community demo, the 1,500-row measurement and the repo warning are closed. One criterion (stored `manga_key` → id) needs Stage 4's first written key and is carried there | 1c |
| 3 | Reader | ✅ | ⬜ Not started | Stage 2, **Stage 3 entry gate** (spike) passed |
| 4 | Library | ✅ | ⬜ Not started | Stage 3 |
| — | **MVP complete** | | | after Stage 4 |
| 5 | Offline | v1 | ⬜ Not started | Stage 4 |
| 6 | Updates | v1 | ⬜ Not started | Stage 4 |
| 7 | Polish, backup/restore, data-folder move | v1 | ⬜ Not started | Stage 4 |
| 8 | Ship | v1 | ⬜ Not started | 5, 6, 7 |
| 9 | Backend | Later | 🔒 Not specced | New SRS sections + privacy policy |

**Status key:** ⬜ Not started · 🟡 In progress · ✅ Done · ⛔ Blocked

---

## Pre-work (gates everything)

### Housekeeping
- [ ] Rename `Info\` to `info\` (case-sensitive on GitHub). Do this before `git init` — **done** (`85099dc`)
- [x] `git init` + `.gitignore` including `seed-repos.json` — **done**, verified untracked
- [x] SRS edits applied from the review decisions (see Decision log below) — **done**, v0.2 applied; v0.3 now adds D-13…D-20
- [x] Mockup images renamed to meaningful names; `info/README.md` points at SRS, PRD, ROADMAP, STAGES — **done** (`board-*.png`, `ref-*.png`)
- [ ] Real manga art kept out of the repo (placeholders only). **Blocks Stage 8** — boards still contain real covers

### Engine spike (Stage 1a, Step A: do this BEFORE Stage 0 code)
Run the current Suwayomi-Server standalone and answer every VERIFY item in `docs/engine-api-notes.md`. If any answer contradicts the SRS, stop and update the SRS and ROADMAP first.

**Result: complete.** All 13 VERIFY items answered in `docs/engine-api-notes.md`. Six SRS corrections applied (v0.3).

- [x] Engine runs from a bundled or downloaded JRE; JRE minimum recorded — **JRE 21+, ran on 21.0.9** (`aboutServer.platformInfo.jvm`)
- [x] `server.ip=127.0.0.1` honored; `server.authMode=basic_auth` works; unauthenticated GraphQL request returns 401 — **enum is `BASIC_AUTH`**; 401 confirmed
- [x] `server.webUIEnabled=false` stops WebUI serving/download — confirmed, WebUI paths 404
- [x] Repo/store configuration key identified; behavior across engine upgrade understood — **`server.extensionStores`** + `addExtensionStore`; drop-on-upgrade could not be reproduced (no real 2.3→2.4 upgrade available)
- [x] Index formats recorded — **`index.pb` and `index.json`/`repo.json` both accepted** (200s in boot log)
- [x] Data/root directory option and `server.downloadsPath` confirmed — `server.rootDir`; downloadsPath empty by default
- [x] Backup/restore API, local source behavior, NSFW flags, library-update trigger/status, cache ownership, install-extension-from-file API confirmed — see V-05…V-10
- [x] GraphQL can look up a manga by `sourceId` + `url` — **V-11 confirmed**, D-05 holds
- [x] Cold-start time measured on the reference laptop — **15,133 / 15,564 / 15,057 ms** (spawn → first authenticated GraphQL 200, stores configured, extension installed); NFR-01 retargeted to 20 s with a 60 s hard timeout

---

## Stage 0: Foundation + scroll-performance spike

**Goal:** An empty but real app (shell, tokens, plumbing), plus proof that the reader's performance claim is realistic.

**SRS IDs:** FR-NAV-01, 02, 03, 05, 06, 07, 08; FR-UI-01, 02, 03; FR-SYS-06; SYS-07; SYS-10 (structure only); NFR-14; NFR-08; SRS 6.1; SRS 8.4; SRS 7 folders

**Status:** 🟡 In progress — the window is verified in dev and in the built app; the scroll spike is being re-run against the pre-registered pass bar

### Done when
- [x] `npm run dev` opens a window titled YomuVerse with the logo and flat sidebar — **verified 2026-10-16** in dev *and* in the built app over CDP: `document.title === "YomuVerse"`, `#root` has 2 children, 11 nav links, sidebar text reads `YomuVerse Library Ctrl+1 Updates Ctrl+2 …`. Screenshots `docs/evidence/dev-sidebar-expanded.png`, `dev-sidebar-collapsed.png`, `built-sidebar-expanded.png`
- [x] Sidebar collapses/expands via button and Ctrl+B, remembers state after restart, shows tooltips when collapsed — **verified 2026-10-16**: clicking the toggle button flipped `aria-pressed` `false → true → false`; Ctrl+B did the same; collapsed state exposes 11 `title` tooltips (`"Library (Ctrl+1)"`, `"Settings (Ctrl,+)"`, …) and hides the labels; the version footer drops from `v0.0.1` to `v0`. State persisted to `%APPDATA%\yomuverse\settings.json` and the **built** app reopened in the persisted collapsed state
- [x] Every sidebar route renders a placeholder inside the shared layout — **17** `path=` routes in `src/renderer/src/app/AppRoutes.tsx` (19 `<Route>`, two of them the layout/redirect wrappers), all inside `AppLayout`; `/read/:id` hides the sidebar (FR-NAV-06)
- [x] Shared components demonstrated on a hidden `/dev/components` route — `src/renderer/src/features/dev/DevComponents.tsx` shows Skeleton, EmptyState, ErrorState+Retry, ConfirmDialog, Toast and the timeout pattern
- [x] `npm run build`, typecheck, and lint pass — build: main 4.86 kB / preload 0.78 kB / renderer 1.11 MB; `tsc` clean on both projects; `eslint` clean; `vitest` 14 tests passing (includes the 7 CSP guarantees in `src/main/csp.test.ts`)
- **Scroll-spike gate → moved to Stage 3 (D-34).** The spike gates Stage 3 entry, not the Stage 0 tag — see "Stage 3 entry gate" under Stage 3 below.

### Measurements (required evidence)
- Reference laptop / display / refresh rate: **Windows 11 Home, Intel Core i5-8365U (4C/8T, 1.60 GHz), Intel UHD Graphics 620 (integrated, no discrete GPU), 15.8 GB RAM, single display 1920x1080 @ 60 Hz.** Chosen deliberately as a worst realistic case: integrated graphics is exactly where 150 decoded page bitmaps will hurt. **Measured 2026-10-16: this display is running at 150% scaling** — the physical panel is 1920x1080 but the logical viewport is 1280x720 (`devicePixelRatio` 1.5), so the pre-registered bar's "100% scaling" does not hold and results taken now are the stricter case.
- **Pass bar — PRE-REGISTERED 2026-10-16, committed BEFORE any measurement below was taken** (commit `docs: pre-register the scroll-spike pass bar`). It applies at the **reference speed of 200 px/s**. The 400 px/s and 800 px/s rows are headroom/stress checks and do **not** gate the pass.
  Protocol: 150 placeholder pages at 720x1040 px in the scroll container, measured in the **built** app on the reference laptop at its real display scaling (**150%** — a pass here implies a pass at 100%, so 100% is covered and 150% is the stricter case); one 2 s warm-up pass, then 3 measured passes of 12 s per (mode, speed); rAF auto-scroller driven by delta time. Before each speed the harness must verify that rAF ticks at or above the display refresh rate; if it does not, **abort and report** rather than record a throttled run. The frame count must land near 720 — anything far below that means the window was rAF-throttled and the run is void. Each run must also record whether the laptop was on **AC or battery** and the active **Windows power mode**. **A FAIL at 150% is not final**: it must be re-run at 100% before any change to the reader plan.
  Pass requires **all three, on the baseline (mode A) at 200 px/s**:
  1. **>= 55 fps sustained**.
  2. **p95 frame time <= 20 ms and < 2% of frames above 20 ms**.
  3. **Flat memory**: used JS heap grows < 10% between pass 1 and pass 3.
  Also recorded but not gating: p50, p99, long frames (> 50 ms), and the display refresh rate. If the baseline fails at 200 px/s, mitigations are applied in the documented order and the smallest sufficient mitigation is the outcome.
  **Amendment 2026-10-16, still BEFORE any measurement:** the bar above was pre-registered assuming 100% display scaling. The reference laptop turned out to be running at 150% (1920x1080 physical, 1280x720 logical, `devicePixelRatio` 1.5), so the scaling clause and the pre-run rAF verification / AC-vs-battery recording were added *before* the first number was taken. No threshold was changed.
- **⚠ SUPERSEDED — do not cite these numbers.** The results below were taken at an unrecorded 120 px/s, and this block's provenance could not be confirmed as pre-registered, so they are kept only for reference and are replaced by the pre-registered run. Frame-time result (p95, % frames over 20 ms): **PASS. Baseline (mode 1) across 3 passes of 12 s: fps 59.5 / 60.1 / 60.1, p95 16.8 ms, mean 16.7-16.8 ms, frames over 20 ms 0.6% / 0% / 0%, frames captured 712 / 720 / 720.** 720 frames is exactly 12 s at 60 Hz, which also proves the tab was not being rAF-throttled. Full table for all four modes:

  | Mode | Pass | fps | p95 ms | mean ms | % >20 ms | frames | JS heap MB |
  |---|---|---|---|---|---|---|---|
  | 1 · Baseline (plain `<img>`, native scroll) | 1 | **59.5** | 16.8 | 16.8 | **0.6** | 712 | 6.4 |
  | 1 · Baseline | 2 | **60.1** | 16.8 | 16.7 | **0.0** | 720 | 6.2 |
  | 1 · Baseline | 3 | **60.1** | 16.8 | 16.7 | **0.0** | 720 | 6.6 |
  | 2 · `content-visibility:auto` + `decoding="async"` | 1 | 60.1 | 16.8 | 16.7 | 0.0 | 720 | 6.2 |
  | 2 · same | 2 | **42.4** | 33.5 | 23.6 | **29.1** | 426 | 6.5 |
  | 2 · same | 3 | **26.7** | 33.5 | 37.5 | **100** | 212 | 6.6 |
  | 3 · `createImageBitmap` resize to display width | 1 | 53.4 | 33.3 | 18.7 | 12.2 | 639 | 6.5 |
  | 3 · same | 2 | 60.0 | 16.8 | 16.7 | 0.1 | 719 | 6.7 |
  | 3 · same | 3 | 55.2 | 16.8 | 18.1 | 1.0 | 500 | 6.3 |
  | 4 · decoded-image window (±4 pages) | 1 | **4.0** | 250 | 250 | **100** | 11 | 5.6 |
  | 4 · same | 2 | 28.1 | 250 | 35.6 | 9.6 | 115 | 5.7 |
  | 4 · same | 3 | 53.8 | 16.8 | 18.6 | 0.8 | 480 | 6.1 |

  **Two mitigations actively made it worse.** Mode 2 *degrades on every pass* (720 → 426 → 212 frames), so `content-visibility` on tall pages is a regression for this workload, not an optimisation. Mode 4 pass 1 collapses to 4 fps because the window creates and destroys `<img>` elements every frame — per-frame DOM churn costs far more than the decode it saves. **Stage 3 must not reach for either.**
- Memory after 150 images: **JS heap 5.6-6.7 MB, flat** - baseline 6.4 → 6.2 → 6.6 MB, a 3% swing against a 10% budget, so criterion 3 passes. **Honest limit:** the 150 pages are SVG data-URL placeholders, so this measures the compositor and scroll path, *not* real image decode cost. Real chapters are JPEG/PNG and their decoded bitmaps plus GPU textures are **still unmeasured - that stays a Stage 3 risk and must be re-measured with real pages before NFR-02 is called proven.**
- Mitigations used: **None. The baseline passed outright**, so per the roadmap order no mitigation was applied to the reader path. Modes 2, 3 and 4 were measured for comparison only, and are recorded above so nobody re-discovers the two regressions the hard way.

### Report
- **Requirement IDs covered:** FR-NAV-01 (3 groups + dividers + version at bottom, no "More", no user badge), 02 (240/64 px, tooltip with name + shortcut when collapsed), **02a** (wordmark composed in code from `logo-mark.png` + styled text, not an image), 03 (toggle button + Ctrl+B, persisted), 05 (badge slots on Updates/Downloads, visible when collapsed), 06 (`/read/:id` hides the sidebar), 07 (all SRS §10 routes), 08 (no account badge); FR-UI-01/02/03; FR-SYS-06; SYS-07; SYS-10 (folder skeleton, `SettingsRepo` boundary); SYS-13/14 groundwork; SYS-06a (CSP shaped, port injected in Stage 1b); NFR-14; NFR-08; SRS 6.1 tokens; SRS 7 folders; SRS 8.4 flags; NFR-15 (Vitest wired).
- **Deviations from SRS:**
  - **`logo-full.png` does not exist in `info/`**, so it could not be copied. FR-ABOUT-01 still needs it; About and splash are Stage 7. Not a Stage 0 blocker.
  - `settings.json` **closed in Stage 1b**: it now has atomic write-then-rename, per-key validation and a corrupt-file backup (`src/main/data/{settings,dataLocation}.ts`, commits `4cfd441`/`e124a21`), and the `data-location.json` pointer is in place. The default location is still Electron's `userData` — *choosing* a different Data folder is the Stage 1c wizard, and the folder **move** is Stage 7 (FR-DATA-03).
  - **CSP (re-checked 2026-10-19).** A build serves `style-src 'self'` **plus** `style-src-attr 'unsafe-inline'`: inline style *elements* are refused, inline style *attributes* are allowed because Framer Motion writes `style="..."` on every animated element — recorded debt, not an oversight (D-38). The four violations that prompted it were one injected `<style>` block carrying `@keyframes shimmer` in `Skeleton.tsx`, since replaced by a Tailwind token; the built app now logs **zero** violations on a real load, with a negative control proving the capture can see a refusal (`docs/evidence/csp/20261019-114701/`). Dev additionally allows inline style elements for the Vite Fast Refresh preamble (D-32). Re-check in Stage 8.
  - Scroll-spike harness now lives in the app at `/dev/scroll-spike`, driven by the one-command runner `npm run spike` (`scripts/spike-runner.mjs`) — this supersedes both the old git-ignored `spike/scroll-spike.html` page **and** the earlier hand-run `scripts/cdp.mjs` flow (cdp.mjs keeps only `spike-status`, a read-only readout).
- **VERIFY results:** none this stage; all 13 items closed in Stage 1a.
- **Resolved 2026-10-16 — the window had never been seen running.** Electron's binary had failed to download during `npm install`, and that hid three defects which build, typecheck and lint cannot catch. Once it launched: (1) the preload was emitted as ESM and a **sandboxed** renderer silently refuses that, so `window.api` did not exist at all; (2) a duplicate `__dirname` in main was a fatal startup `SyntaxError`; (3) the window still stayed blank because **our own CSP** blocked Vite's inline Fast Refresh preamble, so `window.$RefreshReg$` was never set and every JSX module threw *"can't detect preamble"* — proven by CDP `Page.setBypassCSP` (bypassed → 2 root children; restored → blank). See D-30…D-33.
- **Stage 3 entry gate (not a Stage 0 blocker) — the scroll spike.** The two early scripted runs that exited at ~t=120 s were **not crashes** — **D-35** resolved them as the window being closed from the outside, and the cause was the harness's own intrusive topmost / focus-forcing / restore watchdog (0 electron procs, port 9334 dead, no crash message, after the window had been minimized repeatedly). The harness was rebuilt **non-intrusive** (no topmost, no focus forcing, never restores a minimized window; spike-only Chromium flags gated on `YOMU_SPIKE=1`) and now has honest AC detection, per-cell JSON and a per-run `summary.md`. The pre-run rAF gate measured **60.2 Hz** against the 60 Hz panel. One owner run is recorded under "Stage 3 entry gate" below, but it is **NON-VALID (battery, pre-fix runner)**; **the gate is now discharged** (valid AC run 2026-10-19: mode A @ 200 px/s — 59.5 fps, p95 17 ms, 0.5 % of frames over 20 ms, heap flat; see the gate section below) The earlier table above is marked SUPERSEDED.
- The `/dev/components` defect found during this verification was fixed and committed separately (`fix(stage0): restart the TimeoutBoundary demo on every load attempt`).

---

## Stage 1a: Engine

**Goal:** The bundled engine runs safely and survives problems.

**SRS IDs:** SYS-01..06, SYS-08, SYS-09; FR-ENG-02, 03; INT-04; repo reconcile (decision D-02)

**Status:** Done — the engine is wired and verified in the built app (2026-10-20). The restart error screen, the repo reconcile and the single-instance lock all landed with runtime evidence.

### Done when
- [x] Engine starts on app launch, passes a health check, and status shows in the UI — `[engine] ready … selfTest=passed version=v2.4.2366` in the built app, shown in the sidebar badge
- [x] Engine is bound to `127.0.0.1` only on a dynamic port — measured `127.0.0.1:58685`, no other address
- [x] An unauthenticated request is rejected (401); the app's requests succeed with the per-launch credentials
- [x] Engine's own web UI is disabled — `webUIEnabled`, `kcefEnabled`, `systemTrayEnabled` and `initialOpenInBrowserEnabled` are all `false` on disk
- [x] Killing the engine triggers automatic restart; after 3 failures an error screen with Retry and View logs appears — proven by **four** forced kills of the socket owner: `restarting` → new port three times, then `failed` with `reason=engine exited (code 1)`; the gate is a full-screen `role="alert"` panel with the exit code, the restart count, **Retry**, **View logs** and **Open log folder**, and **0** autonomous retries before any interaction; `Retry` recovered to ready in **8.4 s** (`docs/evidence/engine/20261020-122913-failure/`)
- [x] No orphan Java process after quitting, or after a forced kill and relaunch — clean quit and crash-then-quit leave no `java.exe` and no listener
- [x] Repo list is stored in `settings.json`; deleting repos from the engine and relaunching restores them — the real jar deletes the store, the reconcile adds it back, and the second run is a no-op; the built app reports `repos: 2 configured, 1 added, 0 present, 1 failed` on the first launch and `0 added, 1 present` on the next (`docs/evidence/engine/20261020-130922-reconcile/`, `…/20261020-131736-single-instance/`)
- [x] JVM `-Xmx` cap set and documented — `ENGINE_MAX_HEAP_MB = 1024`; heap test in `docs/engine-api-notes.md` §3.5
- [x] Second app launch focuses the existing window (single instance) — the duplicate exits inside 25 s with **no** engine line and no CDP target, and the first instance logs `second-instance: focused the existing window (focused=true visible=true)`; one electron main process, one engine, one listener (`docs/evidence/engine/20261020-131736-single-instance/`)
- [x] `docs/engine-api-notes.md` covers every VERIFY item — V-01…V-13 are all answered; **V-06** (local source) is a **Stage 5** item and **V-13** (the LICENSE file of the bundled release) is **Stage 8**, as this tracker scopes them; §9.8 now lists the operations the app actually exercises

### Report
- Requirement IDs covered: SYS-01, SYS-02, SYS-03, SYS-04, SYS-08, SYS-09, SYS-11, SYS-12, SYS-14, D-02, D-14, D-15, D-19, D-26, D-27
- Deviations from SRS: none in scope; the reader's auto-scroll remains held (D-53) and no Browse/Extensions/Reader UI was touched
- Wiring report (2026-10-20): pinned + verified bundle (`scripts/fetch-engine.mjs`, 174.5 MB, gitignored, SHA256 `af9feb20…`), safe-at-rest config, self-test (401 + loopback, fails closed), spawn, runtime, generated 363-type schema, lifecycle in `index.ts`, status over IPC + sidebar badge
- Commits: `5924fc6` (bundle fetch/pin), `faaa3c5` (config/spawn/self-test/runtime), `ab1922e` (generated schema), `ccc9881` + `6d44679` + `0b1f0be` (defects the runtime proof caught), `775776d` (status over IPC), `cffc993` (lifecycle), `d6652fd` + `7b26c5e` (failure gate, log ring, Retry / View logs), `1fb195a` (single-instance lock), `43122c2` (repo reconcile), `3489886` (the operations the app exercises)
- Evidence: `docs/evidence/engine/20261020-075129/`, `…/20261020-122913-failure/`, `…/20261020-130922-reconcile/`, `…/20261020-131736-single-instance/`; handoff `docs/handoff-stage-1a.md`
- Measured: cold start **12.4 s** fresh / **11.1 s** warm (the earlier "~60 s" was a PowerShell poller bug, not engine startup); integration test 15.5–16.5 s, **19.5 s** with the reconcile steps; `Retry` recovery **8.4 s**; the store index fetch **12.4 s** on the reference connection (so `addExtensionStore` carries its own 120 s budget); **182 unit tests** + 1 skipped integration test
- Deliberately out of scope: extension downloads/installs, and any Browse/Extensions/Reader UI work

---

## Stage 1b: Storage

**Goal:** Data has a safe, migratable home and a typed way to reach the engine.

**SRS IDs:** INT-01..03; DAT-01, 03, 04; FR-DATA-11, 12; SRS 5 (schema, settings, data-location pointer)

**Status:** ✅ Done (2026-10-22) — settings, the Data-folder pointer, SQLite, the rotating log writer, the typed GraphQL client and loopback image auth are built, tested and exercised live. The only unchecked item is the installer's `deleteAppDataOnUninstall: false`: there is no installer yet, so it moves to Stage 8 with packaging.

**Progress (commits, all local):**
- `4cfd441` + `e124a21` — **settings + Data-folder pointer done.** `Settings` moved to `@shared/settings` (one contract for main/preload/renderer); `src/main/data/{settings,dataLocation,service}.ts`; `settings:get`/`settings:set` now run through the validated atomic store instead of the Stage 0 stub. Verified live in the **built** app over CDP: the old 2-key `settings.json` stub was healed into the full 17-key v1 schema on disk, `settingsSet({theme,fontScale})` returned and persisted, then reverted. 18 tests.
- `778b6fa` — **engine sidecar policy done** (`src/main/engine/{sidecar,killTree}.ts`): port pick → spawn → readiness poll with the 60 s hard timeout (D-19) → `ready`; auto-restart on death; `failed` after 3 restarts; stop kills the **whole tree** (`taskkill /T /F`, D-14/SYS-04). The mechanism half (spawning the bundled JRE+jar, `server.conf` safe-at-rest, `-D` credentials) waits for the engine bundle. 8 tests.
- `0947f6a` — **rotating log writer** for the Data folder (max 5 x 2 MB).
- `daeb259` — **SQLite done** (`src/main/db/{index,migrations}.ts`): `yomuverse.db` opens in WAL mode in the resolved Data folder and migrates before any window appears; SRS 5.3 schema verbatim; each step transactional with a `VACUUM INTO` pre-migration copy kept on failure (FR-DATA-11). Verified live in the **built** app (`[main] sqlite ready ... schema v1`, all six tables) and re-read from outside the app by `scripts/storage-proof.mjs`: WAL, schema v1, three indexes, SQLite 3.53.4. 15 tests; 58 total.
- `69d6445` — **typed GraphQL client** (`src/main/engine/client.ts`): `POST http://127.0.0.1:<port>/api/graphql`, port injected, one retry on transport failure only (D-52), stale-source mapping scoped to the two operations that can hit it, engine-relative page paths resolved against the loopback origin. 26 tests against a stubbed fetch.
- **Loopback image auth** — the main process injects the engine Basic credentials only for `http://127.0.0.1:<engine-port>` via `onBeforeSendHeaders`, so covers and page images load without weakening the renderer CSP.
- The engine bundle now exists outside the repo (`scripts/fetch-engine.mjs`); the 1c drill started it live at **v2.4.2366** with `selfTest=passed` and drove real GraphQL store writes through it.

### Done when
- [x] SQLite opens in WAL mode; migrations run on startup from `schema_version`; migration unit tests pass — `daeb259`, tested (`db/migrations.test.ts`, 15 cases incl. upgrade, idempotence and rollback-keeps-copy) and verified live in the built app
- [x] `settings.json` writes are atomic; a corrupt file falls back to defaults and is backed up — `4cfd441`/`e124a21`, tested (`dataLocation.test.ts`) and verified on disk in the built app
- [x] `data-location.json` in default `userData` points to the Data folder and is honored on launch — `4cfd441`/`e124a21`, tested (`service.test.ts`: pointer followed, write lands in the custom folder)
- [x] Typed GraphQL client generated from the engine schema and committed; TanStack Query in place — `src/main/engine/client.ts` with 26 tests; operations exercised live during the 1c drill (store reconcile, sources)
- [x] Images load from the engine with auth injected only for the loopback origin (`onBeforeSendHeaders`) — implemented in the main session; the renderer never sees the engine password
- [x] Rotating logs written (max 5 x 2 MB) to the Data folder — `0947f6a`
- [ ] Uninstall config keeps user data (`deleteAppDataOnUninstall: false`) verified on a test install — **deferred to Stage 8**: no installer exists yet, so this cannot be verified honestly

### Report
- Requirement IDs covered: INT-01..03; DAT-01, 03, 04; FR-DATA-11, 12; SRS 5
- Deviations from SRS: the installer-retention item is deferred to Stage 8 because packaging is a Stage 8 deliverable. No other deviations.
- VERIFY results: `[main] sqlite ready ... schema v1 tables=[bookmarks,events,favourites,reader_prefs,reading_time,schema_version]` in the built app; `scripts/storage-proof.mjs` re-read WAL + schema + indexes from outside the app; engine `v2.4.2366` reached `selfTest=passed` and accepted five live `addExtensionStore` writes during the 1c drill. Full suite at close: **208 passed + 1 skipped**.

---

## Stage 1c: First-launch wizard + folder choice

**Goal:** A new user can set up and land in the app.

**SRS IDs:** FR-SETUP-01..07; FR-DATA-01, 02 (change location for new downloads), 04 (basic disk usage)

**Status:** ✅ Done (2026-10-22) — five-step full-screen wizard, live folder checks for both folders, engine progress with retry/logs, repo checkboxes with tips, 18+ choice and a Ready step. Install-first-extension was moved to Stage 2 by owner decision because the engine's extension list is the Stage 2 surface.

**Progress (2026-10-23):** the repos step now **groups the preloaded list** instead of showing it in file order — the confirmed stores first, pre-ticked and locked (removing one belongs to Extensions → Repos, not the wizard), then the three `(unverified)` stores under a divider with working checkboxes, with any typed URL toggleable at the end. The `(unverified)` chip now stays on the URL line instead of wrapping under it. Ordering lives in `orderRepos()` so it does not depend on the owner's gitignored `seed-repos.json`. Verified live on the built app at step 3: rows 0–2 `checked + disabled`, rows 3–5 toggle `6 of 6` → `5 of 6` and back, chips inline (`094ea19`, `docs/evidence/setup-repos-grouped.png`).

### Done when
- [x] Full-screen wizard (no sidebar): welcome, folders (with free-space and write checks), engine start with progress, repos, 18+ choice, install-first-extension — **install-first-extension moved to Stage 2** (see deviations); the other five screens are live and captured
- [x] Wizard is resumable if closed mid-way — `setupStep` is saved on every step change and the wizard resumes at `setupStep - 1`; `SetupWizard.tsx:91,110`. Verified live by relaunching with `setupStep: 3` and landing on the Repos step
- [x] Preloaded repos appear when `seed-repos.json` exists; the list is empty with an Add repo field when it does not — `setupSeedRepos()` supplies the seeds; an explicit saved list replaces them. The six live repos, tips and `(unverified)` chips were captured in `step-3-repos.png`
- [x] Data and Downloads folders can be chosen at setup; Downloads folder can be changed later for new downloads — both have Change/Reset controls with write + free-space checks; `chooseDownloadsFolder` persists only `downloadsDir`, and existing files stay put
- [x] Data and storage screen shows both folders and basic disk usage — `screen-storage.png` shows Data folder, Downloads folder, Library data and Downloads sizes
- [x] The Data-folder **move** is NOT built here (deferred to Stage 7) — the wizard only records the pointer; no copy/move code exists

### Report
- Requirement IDs covered: FR-SETUP-01..07; FR-DATA-01, 02, 04
- Deviations from SRS: **install-first-extension moved to Stage 2** — the wizard ends at Ready and hands the user to the app; the extension list and its install action are built on `/extensions` instead. This keeps the wizard short and avoids a second engine-coupled screen at setup.
- VERIFY results: five-step drill on the built app (`scripts/setup-drill.mjs`) with OS-level captures in `docs/evidence/setup/20261022-110938-caption-repos/`; `settings.repos` held exactly the five selected URLs; engine log `[engine] repos (setup): 5 configured, 5 added, 0 present, 0 failed` while the deselected cursed repo stayed out; engine ready at `v2.4.2366`, `selfTest=passed`. Caption/header measured equal on every screen (`#0B1533` at y=2..61). Full suite: **208 passed + 1 skipped**.

---

## Stage 2: Discovery

**Goal:** From a fresh install to an open manga page with chapters, safely.

**SRS IDs:** FR-EXT-01..08; FR-NSFW-01..05, 07; FR-BRW-01..05, 07; FR-DET-01..06, 08, 09; FR-COM-01..03; FR-NAV-07. **FR-EXT-09 (local extension install) is NOT this stage** — D-23 made it `.jar`-only and demoted it to **P2, Stage 8** (an `.apk` fails with `java.lang.VerifyError`; see V-10/D-21)

**Status:** ✅ Done (2026-11-02) — extension-store management, the catalogue, Browse, manga details and the flagged community demo are live and measured in the built app. One exit criterion — resolving a stored `manga_key` to an engine id — has no key to resolve until Stage 4 writes the first one, and is carried there.

### Progress
- The extension IPC/schema contract is in place: inventory from `extensions`, install/update/uninstall through `updateExtension`, and repo add/remove with the untrusted-code warning. Local `.jar` install stays out (Stage 8).
- The Extensions screen now has **Extensions (default) | Repos** tabs with live counts, a list/grid catalogue with sort, filter, 60-row paging and lazy icons. Adding a repo runs the engine's `fetchExtensions` sweep, so the catalogue fills without a restart; a repo that is not indexed says so instead of reading a bare 0.
- All engine/network calls on Extensions, Browse, Details and the setup wizard use one loading/error/retry pattern; technical causes go to `app.log`.

**Progress 2026-11-02 — the Stage 2 UI queue is closed.** Everything below was built, measured in the **built** app (never the dev server), and committed separately:
- **Resilience.** An extension uninstalled or replaced under a screen no longer surfaces as "the engine didn't understand that request": removed sources are classified (`isRemovedSourceMessage`), every source-scoped query is invalidated from one place, Browse falls back to the installed list with a plain-English notice, and Details offers *Choose another source* / *Open Extensions* instead of a dead end.
- **Update indicators.** One `Badge` component (count and dot variants, `notify` tone on its own token) drives a sidebar pill, a dot with a tooltip, and the Extensions tab's "N updates" filter. The count only includes extensions the adult-content setting lets the user see; there are no timers — the count follows the same invalidation as the catalogue.
- **Visit a source.** An extension's Visit button opens Browse on one of its sources; a multi-source extension asks which one first, and the choice is written to `browseSource` before navigating, so Browse never flashes the previous source.
- **Browse filters** are a responsive grid of the source's declared controls, staged until Filter is submitted (Reset restores, the badge counts only controls that differ from the source's default, and typing a search does not refetch).
- **Browse paging (FR-BRW-03) both ways.** Pages is the default; Auto appends as the list nears its end, renders through `@tanstack/react-virtual` (pinned 3.14.25) so a long list keeps only the visible rows in the DOM, and offers its own Load more / Retry / end-of-list footer plus a Back to top control after 400 px.
- **Details** has a metadata block (Status, Updated, Source, Genres), a source name that opens the source's own website in the system browser (plain text when the extension declares no usable home page) beside a Browse button that returns to Browse on that source, a remembered chapter sort toggle, and a missing-chapter notice. Updated is the newest chapter's upload date because the engine exposes no last-update field. Chapter rows outside the viewport skip layout and paint (`content-visibility`), which is what keeps a very long list scrolling.
- **Measured:** 347-chapter list scrolls 22,974 px with 11 rows visible; Auto paging grew to ~158 titles while keeping 10 rows in the DOM; staged filters refetched exactly once; the sort toggle persisted `detailsChapterSort`. Full suite **305 passed, 1 skipped** (36 files + 1 skipped), `typecheck` clean, `lint` clean apart from the pre-existing `details/CoverGlow.tsx:50` setState-in-effect error, production build green.
- **Known limitation:** Asura's declared filters produce identical POPULAR/LATEST/SEARCH lists even when every `FilterChangeInput` field is populated; SEARCH is the only path that applies anything (`docs/engine-api-notes.md` §5.5). Recorded as a source-side limitation, not a plumbing defect. The missing-chapter notice could not be shown live — 91 Asura titles were sampled and none has a numbering hole, so it is covered by unit tests only.

**Progress 2026-11-02 (later) — the two dangling references.**
- **Settings → Content.** The Details 18+ gate told a locked title to turn "Show adult content" on *in Setup or Settings*, and `/settings/*` was still a Stage 7 placeholder, so the sentence led nowhere. Settings now owns the one switch (FR-NSFW-05/07): turning it on asks for confirmation once and records the date, turning it off is one click with no dialog. Measured in the built app: off → dialog → confirm wrote `showAdultContent: true` + `adultConfirmedAt`, the Extensions catalogue's "885 extensions hidden" notice disappeared, and turning it off brought it back with the confirmation date still on record. `d782d27`.
- **Adding a repo warns first (FR-EXT-02).** `Add repo` used to fetch the index immediately. It now validates the URL, then names the host in a confirmation that says what an extension can actually reach; Cancel fetches nothing (16 repos before and after), and an `http://` URL still fails in the form before any dialog opens. `2584988`.

### Closed on 2026-11-02
- **Community section behind `FEATURE_COMMUNITY`** — the block is live on Details (`feat(community)`), reading and writing only through `CommunityApi` over the in-memory demo. Driven in a throwaway build with the flag on: title like 42 → 43, Top reorders 30/12/1 against Newest, comment like 1 → 2, a reply nests and closes its composer, Report becomes a disabled "Reported", sign-in swaps in the composer and a post clears the draft. With the committed flag off the bundle contains no block at all and the screen shows zero community nodes. Evidence: `docs/evidence/stage-2-community/20261102/`.
- **A 1,500-row chapter list** — the fixture has no such title (95 Asura titles sampled, longest 367), so the real row markup was cloned to 1,500 inside the real list in the built app: 120,848 px, 16.5 ms median frame across 20 full-height jumps — identical to the 347-row baseline — and 3.2 ms to force layout of every row. React reconciliation of 1,500 chapter objects is **not** covered by that run; the first source with 1,500 real chapters should close it. Evidence: `docs/evidence/stage-2-chapters-1500/20261102/`.

### Carried to Stage 4
- **`manga_key` → id resolution** — routes already carry numeric engine ids, but nothing stores a `manga_key` yet: the `favourites` / `bookmarks` / `reader_prefs` tables are only written from Stage 4 onwards. The engine lookup by `sourceId` + `url` is confirmed (V-11), so the stage that writes the first key is the stage that can prove the route.

### Done when
- [x] From a clean install, the user can install an extension from the preloaded list with one tap
- [x] Adding a repo validates HTTPS only, hands the URL to the engine, and shows the engine's result (our app does not parse index files)
- [x] **Adding a repo populates the catalogue without restarting the engine** — `addRepo()` runs the engine's `fetchExtensions` sweep before returning; the inventory is never left at a misleading 0
- [x] Adding a repo shows an untrusted-code warning (the local `.jar` install warning belongs to Stage 8, FR-EXT-09 — D-23) — the host is named before anything is fetched (`2584988`)
- [x] **No screen shows a silent-empty state on engine/network failure** — every engine or network call renders loading (spinner/skeleton), then a plain-English failure with Retry, or success; the raw cause goes to `app.log`
- [x] Adult extensions, sources, and titles are invisible until the confirmation dialog is accepted; re-lock hides them again — verified with 885 hidden extensions and the Settings switch (`d782d27`)
- [x] A source can be browsed (Popular, Latest), searched, and filtered; failures show Retry
- [x] A manga page shows description, genres, status, and a chapter list that scrolls smoothly with 1,500 rows — description/genres/status done; the 1,500-row case was measured on the real row markup in the built app (120,848 px, 16.5 ms median, same as 347). React reconciliation of 1,500 chapter objects was not measured — no fixture title has that many
- [ ] Routes use numeric engine IDs (`/manga/:id`); opening from a stored `manga_key` resolves it to an ID — numeric ids are in place; nothing stores a `manga_key` until Stage 4, so the resolution path has no caller yet (carried to Stage 4, V-11)
- [x] With `FEATURE_COMMUNITY=true` the Community section renders with demo data; with it false nothing appears — both builds captured (`feat(community)`, `docs/evidence/stage-2-community/20261102/`)

### Report
- Requirement IDs covered:
- Deviations from SRS:
- VERIFY results:

---

## Stage 3: Reader

**Goal:** The signature feature.

**SRS IDs:** FR-RDR-01, 02, 04, 05, 06a, 07 (P1, after the checks pass), 10..16 (10/11/18 amended), 17..22, 23..26, 28, 29, 31, 33, 34 (P1); FR-SET-02; NFR-02, NFR-04; shortcut registry (SRS 9)

**Status:** 🟡 In progress — the **reader screen is live at `/read/:id`**: vertical webtoon reading over fixture pages with the FR-RDR-23 decoded-image window wired and measured. **Auto-scroll is ON HOLD by owner decision 2026-10-19 (D-53)** — manual reading ships first; the tested engine modules stay committed and unwired, and wiring them later is additive. The shell zoom defect that broke the title bar is fixed under **D-54**. Next in Stage 3: fit modes + reader zoom (FR-RDR-04).

**Progress (2026-10-19):**
- `src/shared/reader/speed.ts` — FR-RDR-11: the exponential 1..10 curve (30 → 400 px/s), the Normal/Fast/Turbo presets, and Up/Down stepping (FR-RDR-13). Tested.
- `src/shared/reader/autoScroll.ts` — FR-RDR-12/18: rAF delta-time distance, sub-pixel preserved, a stalled frame clamped to 100 ms, `reverse` for RTL, and the axis → scroll-property map. Tested.
- `src/shared/reader/pageWindow.ts` — FR-RDR-23 (D-49): the decoded-image window — `visible` / `keep` / `preload` / `release`, preload 1..6, one page kept behind, safe in the gaps between paged-mode pages. Tested.
- `src/shared/reader/autoScrollState.ts` — FR-RDR-14/34: the pause lifecycle as a set of independent causes (wheel / drag / key / blur / stalled / end). Clearing one cause never resumes while another holds; Space clears them all; a missing page pauses and resumes **by itself** when it arrives. Tested. **Committed but unwired — see D-53.**
- `src/renderer/src/features/reader/{fixtures,Reader}.tsx` — **the reader screen.** Vertical column, 24 fixture pages as **byte-unique JPEG blobs** (one decoded bitmap each, so the window policy is doing real work), positions computed from offsets instead of measured per page, and `planPageWindow` deciding which pages hold an `<img>`. Opens at the top; Esc leaves; pages are labelled "Fixture pages" on screen because real chapter data needs the engine bundle (Stage 2). Measured in the built app: 32,121 px tall, mounted **1–4** at the top (5 once the viewport also touches page 2), **4–9** at 6,000 px, **23–24** at the end, counter `1 / 24` → `24 / 24`, zero console messages, CSP unchanged, and fresh launch / reload / away-and-back all open at `scrollTop` 0 (`docs/evidence/reader/20261019-133228/`).
- `src/shared/reader/fit.ts` — FR-RDR-04: fit width / height / original and the 50–200 % zoom, plus the scroll anchor (`page` + `fraction`) that keeps the reader on the same spot when the layout changes. Wired in the reader with `Ctrl+= / - / 0` and `Ctrl+wheel`.
- `src/main/index.ts` + `src/renderer/src/main.tsx` — **D-54**: the shell is pinned at 1× so the native caption buttons stay on the 64 px header (see the decision for the measured failure). Reader zoom will live over the page images, not on the shell.
- **Next:** paged and horizontal mode (FR-RDR-02/07, direction LTR/RTL, position preserved across a mode switch per FR-RDR-33), then progress/resume (FR-RDR-24/25) once the Stage 2 page schema exists. Pinch zoom needs a page-level gesture handler because the shell pins visual zoom (D-54). **Auto-scroll stays held (D-53).**

**Progress (2026-11-03) — the reader reads real chapters, and position survives.**
- **Real chapter pages** (FR-RDR-23) now come from the engine: `FETCH_CHAPTER_PAGES` → main service → IPC → preload → `readerChapterPages`, with the fixtures left as the no-chapter / browser-preview fallback. First live chapter: `#/read/1?chapter=1` (Overgeared, chapter 0 “Prologue”, 19 pages), page URLs `http://127.0.0.1:<port>/api/v1/manga/1/chapter/1/page/0?format=image`, natural 1238x800 laid out at 1280x827, later pages 720x5242, whole chapter 57,493 px tall, counter `1 / 19` → `3 / 19` while scrolling. The id (`· id 1`) is gone from the subtitle.
- **Fit and zoom persist** (FR-RDR-04/36) through the existing settings store: choosing Height and 150 % writes `reader.fit: "height"` and `reader.zoom: 1.5`; after a full app restart the reader reopened at 150 % on the same page. Invalid stored values fall back per field.
- **Resume** (FR-RDR-24/25): reading to page 2 and leaving makes Details read **“Continue Ch 0”** with the row meta **“Chapter 0 · Page 2 / 19”**, and reopening lands on page 2 **after** the images have laid out. Reaching the last page marks the chapter finished and clears the resume.
- **Details Read button** (FR-DET-03, FR-RDR-49 pending the full rule set): four states Read / Continue Ch N / Continue Ch N+1 / Read again, read rows dimmed, in-progress row shows its page; progress is re-read when Details becomes visible again.
- **Evidence:** `docs/evidence/stage-3-reader/20261103/` — `details-continue-ch0.png`, `details-chapter-progress.png`, captured in the built app with `scripts/window-shot.ps1 -ForceForeground`.

**Planned — reader controls (owner request 2026-10-26, not started).** The owner asked for four reading directions and a gear that opens a settings sidebar, plus prev/next page icons. Written down here so it is scheduled, not improvised later:

- **Settings drawer.** Gear at the right of the reader top bar opens a panel over the page (scrim behind, Esc or click-outside closes, focus trapped, `aria-modal`, labelled). One control per concept: fit mode and zoom stay in the top bar and are **not** duplicated in the drawer.
- **View mode** as a radio group, not buttons: *Left to right* (comic), *Right to left* (manga), *Vertical strip*, *Vertical strip with gaps*. Switching must keep the reading position (FR-RDR-33) — the fit module already has the page+fraction anchor for exactly this.
- **Prev / next** arrows either side of the `1 / 24` counter, disabled at the ends, doing what the arrow keys already do. They are labelled by **action**, never by side: in RTL the left arrow is *next*. In strip modes they scroll one viewport instead of flipping a page.
- **Autoplay — timed page turn (paged modes only).** **REMOVED from v1 and deferred to the LATER list (owner decision, 2026-11-03).** The timed flip is recorded there and no longer appears in v1's build order, drawer or persistence map. Continuous vertical scrolling is the separate **Auto-scroll** item (P) below, not this bullet.
- **Strip modes get no flip timer** — a page jump every N seconds is unusable in a continuous strip. Continuous Auto-scroll is the separate item **P** (vertical strips only) below; it reuses the held FR-RDR-10..15 curve and module, and is not the paged Autoplay that was removed from v1.
- **Persistence:** mode, direction and the auto-scroll speed are user preferences (settings store, applied to every chapter; global, same as D.). The timed page-turn interval is gone with the removed Autoplay and is not persisted anywhere.
- **Keyboard:** the reader already binds arrows, `f`/`w` and `Ctrl+= / - / 0`, so any shortcut for the drawer has to be checked against that keymap first; shipping it click-only is acceptable for v1.

**Acceptance for the controls (all unchecked — nothing is built yet):**
- [ ] A gear opens the reader settings drawer; Esc and click-outside close it; focus is trapped and returns to the gear
- [ ] Four view modes switch without losing the position; direction changes arrows, key bindings and page order together
- [ ] Prev/next icons flank the page counter, disable at the ends, and follow the reading direction
- [ ] Autoplay — the old timed page turn — is **deferred to the LATER list** and covered by item **P** below; this box is kept only so the reversal is visible and is now a check that nothing of it ships in v1
- [ ] The old paged-mode-only Autoplay does not appear anywhere in v1 — not in the drawer, not in the build order, not in persistence — see item **P** (Auto-scroll, vertical strips only) for what replaces it
- [ ] View mode, direction and **auto-scroll speed** survive a restart and apply to the next chapter (the removed page-turn interval has nothing to restore)

**Reader controls — the full plan (extended docs-only pass, still nothing built).** The six controls above are the first step of this plan, not all of it. Items A–I are before submission; J–N are "SOON" in Stage 3 after the four build steps; the LATER list is after submission. Requirement IDs added in this pass are listed with each item and defined in `info/YomuVerse-SRS.md`.

- **A. Per-title view mode memory (FR-RDR-35).** The view mode is remembered **per manga**, keyed by `manga_key` in `reader_prefs` (which already has a `mode` column — SRS 5.3), not in `ui.viewPrefs`. A title with nothing saved uses the global default (or the smart default in G). The drawer shows **"Saved for this title"** with a **"Reset to default"** action. Fit and zoom stay global for v1. This is the first real write to `reader_prefs`, so the `manga_key` → engine id resolution carried to Stage 4 (**V-11**) is a hard dependency: until it lands, per-title memory can only be stored, not followed across a reinstall.
- **B. Reader settings persistence (FR-RDR-36).** Fit mode (Width / Height / 1:1), zoom %, view mode, direction, **auto-scroll speed**, brightness, controls behaviour and the scrubber setting all persist through the **existing settings store** (the same mechanism as D-61 / `ui.viewPrefs`; never `localStorage`). The timed page-turn interval is **not** persisted: that Autoplay is deferred (P/LATER). Written whole (D-61's shallow-merge rule), **debounced for zoom**; invalid or missing stored values fall back to their defaults individually. They load when the Reader mounts, so leaving and re-entering — or restarting — keeps them. Global, not per-manga, for v1.
- **C. Resume reading and the Details Read button (FR-RDR-24/25, FR-DET-03).** Per-chapter progress `{ sourceId, mangaId, chapterId, pageIndex, totalPages, updatedAt }` is saved on page change (debounced), on leaving the reader (back, Esc, unmount) and on window close. Reopening a chapter restores `pageIndex` **after the images have laid out**, not before. Reaching the last page marks the chapter read and clears the resume position. The Details Read button reads: **"Read"** (no history, opens the first chapter) / **"Continue Ch N"** (in progress, opens at the saved page) / **"Continue Ch N+1"** (last chapter finished and a next one exists, page 1) / **"Read again"** (all read, chapter 1). Chapter rows: read chapters dimmed, the in-progress one shows **"Page 7 / 19"** as small muted text. Show the chapter number as the source gives it ("Ch 0", "Ch 12.5"), never an internal id. Details re-reads progress when it becomes visible again, so the button updates immediately after backing out of the Reader.

  **Read-button rules (owner wording 2026-11-03 — added to C; nothing built):**
  1. **Order:** "first" and "next" are decided by **chapter-number order**, never by the Oldest/Newest display toggle.
  2. **Numbering:** Ch 0 and decimals (12.5) are supported and shown as the source gives them. A chapter with no number labels the button with its own title ("Continue <title>"). Never show an internal id.
  3. **Gaps:** if the next sequential chapter is missing, continue with the next higher chapter that exists. "Read again" only when **every listed chapter is read** — a gap is not "all read".
  4. **Missing target:** if the saved chapter no longer exists, fall back to the nearest remaining chapter; if its source or extension is gone, show the existing source-removed screen instead of a dead button.
  5. **Incognito:** no progress is read or written, and the button shows "Read".
  6. **Keying:** progress is keyed by **source + manga**; the same title on another source starts at "Read".
  7. **Most recent wins:** the button follows the **most recently opened** chapter. Opening an older chapter marks that chapter read separately and does not rewind "last read" past newer progress unless that chapter really was the latest opened.
  8. **New chapters:** when new chapters arrive after "Read again", the button becomes "Continue Ch N+1".
  9. **One shared pure function,** `readButtonState(chapters, progress, incognito)`, supplies the label and target for Details, the Library continue row and Recent.
- **D. Controls visibility — top bar and scrubber share one state per surface (FR-RDR-37).** Top bar control: **Top bar: Always visible / Auto-hide** (default **Always visible in a normal window**, global). Auto-hide hides the bar's controls after ~2 s without mouse movement and immediately when scrolling starts; it shows on the mouse nearing the top/bottom edge, on a click in the middle of the page (click toggles, as Mihon does), or on a shortcut that needs the controls. **Stopping scrolling does not bring them back.** They stay visible while the drawer is open, while dragging the scrubber, or while the pointer is over a control. Hiding never changes layout: everything floats over the pages. **Entering fullscreen or focus mode (F / H) applies Auto-hide for that session**, even when the saved setting is Always visible, and **restores the saved setting on exit**. **Constraint (D-43, D-54, D-56):** Windows draws the native caption buttons in a 64 px strip; in a normal window that strip stays painted and only the bar's controls hide. The whole bar can hide only in fullscreen / focus mode (F / H), where there are no native buttons. This step is therefore **last** in the build order and needs fullscreen/focus mode to exist first; verify with `scripts/window-shot.ps1` per the standing top-bar checklist.
- **E. Page scrubber (FR-RDR-38).** A bottom-edge overlay slider (`position: fixed`, no layout impact). 3 px idle; ~8 px with a handle when the pointer is within ~24 px of the bottom edge or while dragging; fades after ~2 s idle. A drag shows an "N / total" bubble; click jumps; Left/Right step one page when focused; `role="slider"` with `aria-valuenow` / `aria-valuemax`. Fills right-to-left in RTL. It maps to **page index + fraction through the existing offsets and `fit.ts` anchor**, never raw `scrollTop`; paged modes snap to whole pages. During a drag, scroll position updates per rAF but `planPageWindow` runs only when the drag pauses or ends (per-frame image creation/release is the failure mode D-49 and the spike measured). A drag counts as interaction for auto-scroll. Drawer control: **Page scrubber: Off / Auto-hide / Always visible** (default Auto-hide, global); Off removes it and its listeners.
- **F. Smaller reader behaviours.** **Brightness (FR-RDR-06a):** dim overlay over the pages only (not the bar or drawer), 30–100 %, persisted. **Keep screen awake (FR-RDR-39):** an Electron `powerSaveBlocker` started on reader mount and stopped on unmount, through one IPC channel (renderer stays sandboxed); default on. **Preload pages ahead (FR-RDR-23):** stepper 1–6, default 3. **Next-chapter preload (FR-RDR-23):** start fetching the next chapter's first pages when the reader is on the last 3 pages; always on, no toggle. **End-of-chapter card (FR-RDR-15):** "Next: Ch N" with a button and the existing `]` shortcut; never switch chapters automatically. **Resize anchoring (FR-RDR-40):** reuse the `fit.ts` page+fraction anchor on window resize, not only on fit/zoom changes. **Per-image failure (FR-RDR-31):** a small "Retry this page" tile in place; the rest of the chapter stays usable — already a Stage 3 Done-when item, linked here. **Crop/trim white borders:** post-submission, drawer toggle; recorded as **deferred** and deliberately not scheduled in Stage 3.
- **G. Smart default mode from genres (FR-RDR-41, step 1).** A title with no saved mode (A) defaults to **Vertical strip** when its genres include Manhwa, Manhua or Webtoon, and **Paged right-to-left** otherwise. Best-effort heuristic and labelled as such. The user's saved choice always wins, and **"Reset to default" returns to this smart default**, not a fixed mode. The global default applies only when the genres are unknown.
- **H. Click zones, paged modes only (FR-RDR-42, step 1).** Clicking the left or right third of the page turns it; the middle third toggles controls (this is the middle-click toggle in D). Zones are flipped in RTL and labelled by **action**, never by side. Drawer toggle **Click zones: On / Off**, default On, persisted globally. Not active in strip modes, where a middle click only toggles controls. Must not fire while dragging a pan (J) or the scrubber.
- **I. Max page width (FR-RDR-43, step 1).** A drawer slider (40–100 % of the window width, default 100 %) that caps the page column, centred, with the dark background either side. It applies on top of fit mode: Fit Width means "fit to `min(window, max width)`". Persisted globally. Reading position is preserved through the existing `fit.ts` page+fraction anchor when it changes. Lives in the Drawer's **Display** group.
- **O. Loading states (FR-RDR-48, build step 2).** **Chapter open:** the top bar shows the real chapter name; the centre shows the logo mark with a soft pulse and **"Opening chapter…"**, and only after **~300 ms** (a fast open must not flash it). After **~15 s** it switches to **"This is taking longer than usual"** + Retry, using the existing `TimeoutBoundary` pattern. A hard failure uses the existing chapter-not-found artwork screen. The subtitle never shows ids or "Loading". **Per page:** a placeholder tile at the expected page size (the first loaded page's ratio, else the default portrait ratio) with a faint shimmer and the page number; the image fades in over **~150 ms**; a failed page becomes the "Retry this page" tile. Height is reserved up front and the reading position is preserved through the `fit.ts` page+fraction anchor when real dimensions arrive, so there is **no layout jump**. **Next-chapter preload** has no animation; the "Next: Ch N" card shows a spinner only if it is clicked before its pages are ready. **Constraints:** shimmer is CSS only and uses the existing `Skeleton` Tailwind token — no injected `<style>` (D-38) and no per-frame element creation or removal (D-49). Reduced motion makes the shimmer and pulse static once that setting exists (FR-SET-09).
- **P. Auto-scroll — vertical strip and vertical strip with gaps only (FR-RDR-10..15, 34; build step 2.5).** This is the **continuous px/s auto-scroll currently held by D-53**, not a new behaviour: same modules, same curve, same requirement IDs — **no new FR numbers**. The UI name is **"Auto-scroll"**, never "Autoplay". **Space** starts and pauses; **Up/Down** change the speed; the drawer shows a **1–10 speed slider only in the two strip modes** and hides it elsewhere. It **pauses on wheel, drag, key input and window blur**, and Space resumes; if the next page is not loaded it pauses and resumes by itself when the page arrives (FR-RDR-34). It **stops at the end of the chapter and shows the "Next: Ch N" card**, and never switches chapters automatically. Starting auto-scroll **hides the top bar** (only in fullscreen/focus mode, per D) **and the scrubber**; pointer movement near an edge brings them back **without stopping the scroll**, and a scrubber drag pauses it. **Switching to a paged mode stops auto-scroll and removes the control.** The speed slider is **capped at the Fast preset (800 px/s)**; Turbo 1200 stays locked out until it is measured on the reference laptop. Uses the existing `speed.ts`, `autoScroll.ts`, `pageWindow.ts` and `autoScrollState.ts` modules and the FR-RDR-23 decoded-image window (D-49). Speed persists **globally** in the settings store (FR-RDR-36).

**SOON — Stage 3, after build step 4 (specified now, each with an acceptance box below):**
- **J. Drag-to-pan and double-click zoom (FR-RDR-44).** When zoomed past fit, dragging moves the page; double-click toggles between fit and 200 %, which is now the maximum zoom.
- **K. Page bookmark — `B`, already approved (FR-RDR-27).** Stored in the `bookmarks` table, tick marks on the scrubber at bookmarked pages, click a tick to jump. Depends on `manga_key` resolution carried to Stage 4 (**V-11**); the ticks cannot be addressed by engine id alone.
- **L. Colour filters (FR-RDR-46).** Grayscale, invert and a warm night tint, next to brightness. CSS filters on the page layer only, never the bar or drawer; persisted globally.
- **M. Right-click menu on a page (FR-RDR-47).** Save page as image, copy image, open chapter in the browser. The save path goes through main/IPC; the renderer stays sandboxed.
- **N. Shortcut cheat sheet on `?` (FR-UI-07).** One overlay listing every reader key, generated from the shortcut registry so it cannot drift from the real bindings. `?` is not bound in SRS 9 today, so no conflict; the same component serves the app-wide overlay in Stage 7.

**LATER (after submission):** **the timed page-turn "Autoplay"** (paged modes only, with its interval) — removed from v1 by owner decision 2026-11-03 and replaced there by Auto-scroll (P); double-page spreads in paged mode on wide windows, with wide pages shown solo (FR-RDR-03, already P2); crop borders (already deferred above); a reduce-motion setting that disables the scrubber fade and zoom animation (FR-SET-09); reading-time events feeding statistics (Stage 4; FR-RDR-24, FR-STAT-04/05).

**SKIPPED (recorded so nobody re-proposes them):** automatic chapter switching; a separate reader settings page (the drawer is enough); per-manga fit/zoom (mode per title only).

**Build order (intended sequence — do not reorder silently):**
1. Drawer shell, four view modes, per-title mode memory, settings persistence, prev/next arrows, page scrubber — plus **G/H/I** (smart default, click zones, max page width) alongside the view-mode work.
2. Retry-page tile, **loading states (O)**, "Next: Ch N" card, next-chapter preload, resume + Details "Continue Ch N" button.
2.5. **Auto-scroll (P)** — after the retry tile, next card, next-chapter preload and resume; before brightness and keep-awake. It is gated on D-53's own re-entry condition, which is not yet met (see the D-53 paragraph).
3. Brightness, keep awake, preload stepper, resize anchoring.
4. Controls auto-hide — only after fullscreen/focus mode exists (D).

**Autoplay restated:** the timed page turn is **removed from v1 and deferred to LATER** (owner decision, 2026-11-03). What ships is **Auto-scroll (P)**: continuous px/s scrolling in the two vertical strip modes only, using the FR-RDR-10..15 and 34 behaviour held by D-53. D-53's hold is lifted for this item **once its re-entry condition is met**, not now.

**Drawer layout:**
```
View:        four-mode radio group + "Saved for this title / Reset to default"
Vertical modes only: Auto-scroll speed (1–10, capped at Fast 800 px/s for now)
Display:     Brightness, Top bar (Always visible / Auto-hide),
             Page scrubber (Off / Auto-hide / Always visible),
             Max page width, Click zones, Keep screen awake
Loading:     Preload pages ahead
SOON items:  Colour filter next to Brightness
```
Fit and zoom stay in the top bar and are not duplicated in the drawer.

**Acceptance for the added controls (all unchecked — nothing is built):**
- [ ] A. Open a title in Vertical strip, change it to Paged RTL, close the app and reopen: the drawer says "Saved for this title" and the title opens in Paged RTL; a second title still uses the default; "Reset to default" returns the first title to its smart default
- [ ] B. Change fit to Height and zoom to 125 %, leave the Reader, reopen a different chapter and restart the app: both are still Height / 125 %; a hand-edited invalid value falls back to Width / 100 % without losing the other setting
- [ ] C. Read to page 7 of a 19-page chapter, leave, reopen: the reader lands on page 7 after layout; Details reads "Continue Ch N"; reaching the last page marks it read, clears the resume, and Details moves to "Continue Ch N+1" (or "Read again"); a read row is dimmed and the in-progress row shows "Page 7 / 19"
- [ ] C1. `readButtonState` unit tests: with the list sorted Newest the target is still the lowest chapter number, and "next" still means the next higher number (order never follows the toggle)
- [ ] C2. Unit tests: Ch 0 is targetable and shown as "Ch 0"; 12.5 is shown as "Ch 12.5"; a chapter with `chapterNumber: null` labels "Continue <its title>"; no label ever contains an id
- [ ] C3. Unit tests: with chapters 1, 2, 5 read through 2, the target is 5; "Read again" appears only when 1, 2 and 5 are all read — clearing 2 alone brings back "Continue Ch 2"
- [ ] C4. Unit test: a saved chapter id absent from the list falls back to the nearest remaining number; a removed source returns the source-removed state, and no button is rendered in that state
- [ ] C5. Unit test: with incognito on, `readButtonState` returns "Read" and ignores a populated progress record; the Reader writes nothing
- [ ] C6. Unit test: identical manga id under a different source id has no progress and reads "Read"; the original source still resumes
- [ ] C7. Unit test: progress on Ch 9 then opening Ch 3 leaves the button at "Continue Ch 9" (Ch 3 is marked read on its own row); opening Ch 10 moves the button to Ch 10
- [ ] C8. Unit test: after "Read again" on the last chapter, appending a new chapter turns the label into "Continue Ch N+1" with page 1
- [ ] C9. Details, the Library continue row and Recent all call the one `readButtonState` function — no screen recomputes the label — and give the same label for the same state
- [ ] D. Top bar: the saved default is Always visible, so a normal window keeps the bar's controls; choosing Auto-hide hides them after ~2 s idle and at the start of a scroll, stopping does not bring them back, a middle click and a top/bottom edge hover do; entering fullscreen or focus mode (F / H) applies Auto-hide for that session and exiting restores the saved setting; the scrubber follows its own setting; in a normal window the native caption strip and 64 px header stay painted at every state
- [ ] E. The scrubber is 3 px idle and ~8 px with a handle near the bottom edge; dragging shows "N / total", a click jumps, Left/Right step one page, the fill is right-to-left in RTL; a long drag stays smooth because `planPageWindow` runs only on pause/end; Off removes it and its listeners
- [ ] F. Brightness dims the pages but not the bar or drawer and survives a restart; the screen stays awake while the reader is open and the blocker stops on unmount; the preload stepper shows 1–6 with 3 selected; reaching the last 3 pages requests the next chapter; the "Next: Ch N" card and `]` work and never switch automatically; resizing the window keeps the same page and fraction; a failed page shows its own Retry tile while the rest of the chapter stays readable
- [ ] G. A title tagged Manhwa/Manhua/Webtoon with no saved mode opens in Vertical strip; a title with other genres opens in Paged RTL; genres unknown falls back to the global default; the drawer labels the heuristic
- [ ] H. In Paged LTR the left third goes back and the right third forward; in RTL that flips; the middle third toggles controls; with Click zones Off the thirds do nothing; the zones never fire during a scrubber drag or a pan
- [ ] I. Max page width at 60 % centres the page column with background either side and Fit Width fits the cap, not the window; changing it keeps the page and fraction; it survives a restart
- [ ] J. Zoomed past fit, dragging pans the page; double-click toggles fit ↔ 200 % without losing position
- [ ] K. `B` bookmarks the page, a tick appears on the scrubber, and clicking it jumps to that page; the bookmark survives restart (after V-11 lands, it survives a reinstall)
- [ ] L. Each colour filter changes only the page layer, never the bar or drawer, and survives a restart
- [ ] M. Right-click offers save / copy / open in browser; save writes a real image through main and the renderer stays sandboxed; cancel leaves no file
- [ ] N. `?` opens the cheat sheet, every listed key matches the real binding, Esc closes it, and focus returns to the page
- [ ] O. A fast chapter open shows no "Opening chapter…" flash; a slowed open shows the pulsing logo after ~300 ms, then "This is taking longer than usual" + Retry by ~15 s, and a bad chapter shows the chapter-not-found artwork; a throttled page shows its placeholder at the reserved size and the scroll position does not move when the image loads; a failed page shows the Retry tile while the rest of the chapter stays readable; no injected style element appears (D-38) and the DOM node count stays flat while scrolling (D-49)
- [ ] P. Auto-scroll holds 60 fps on a 100+ page real chapter at the Fast preset; the same distance is covered per second at 60 Hz and 144 Hz; wheel, drag, key input and window blur pause it and Space resumes; an unloaded next page pauses it and it resumes by itself when the page arrives; it stops at the end and shows the "Next: Ch N" card without switching; Space/Up/Down work and the drawer's speed slider appears only in the two strip modes; starting it hides the bar (in fullscreen/focus) and scrubber, edge movement restores them without stopping the scroll, and a scrubber drag pauses; the control is absent in LTR and RTL paged modes and switching to one stops it

**On hold (D-53, owner decision 2026-10-19):** auto-scroll — FR-RDR-10, 11, 12, 13, 14, 15 and 34 — plus the Turbo 1200 preset. The modules are committed, tested and unwired; this is a held slice **of Stage 3**, not a move to another stage. Turbo 1200 stays unmeasured: at 0.6 s per screen it is not a reading speed, and it was never part of the gate.

**D-53 re-entry (owner decision 2026-11-03):** the hold is **lifted for item P (Auto-scroll) only**, and **effective once its own re-entry condition is met** — manual reading accepted on a real chapter, and the window policy measured across a 100+ page chapter. It is **not marked lifted yet**. The rest of the held slice (Turbo 1200) stays held.

### Stage 3 entry gate (D-34, protocol amended by owner order D-35)

The scroll spike gates Stage 3 entry, not the Stage 0 tag. The bar was pre-registered and committed **before** any number was taken; the full bar lives under Stage 0 "Measurements" above. Thresholds never changed; the protocol below replaces 3×12 s passes with owner-ordered 45 s single-pass cells.

- [x] **Scroll spike, raster placeholders:** ~10 distinct JPEG encodings (1000x1500 manga page, 800x4000 webtoon strip, noise + line content for realistic file sizes), each of the 150 pages its own byte-unique blob URL (uniqueness via bytes appended after the JPEG EOI marker, which decoders ignore) so decode cost and memory are real. 150 pages at 720x1040 display size in `/dev/scroll-spike`, built app launched with `YOMU_SPIKE=1`, reference laptop at its real 150% scaling (a pass implies a pass at 100%).
- [x] **Owner-run, non-intrusive:** the owner picks a mode + speed and presses Start; an on-screen banner shows while running and Esc aborts cleanly keeping the partial cell. The harness never forces focus, topmost, or restoration (D-35). A cell during which the window was hidden is marked INVALID, never counted.
- [x] **Modes, A/B/D first and C last, one mode per app launch:** A baseline, B content-visibility + decoding async, D bounded decoded-image window (FR-RDR-23), C createImageBitmap resize to display size with the window bounded. A crash loses only one cell.
- [x] **Cells:** one ~45 s pass per cell at 200 px/s for all modes first; 400, 800 and 1200 px/s only for a mode that passed the speed below it (the UI enforces this). `1200` is the FR-RDR-11 Turbo preset: headroom, never part of the gate, and run on its own with `npm run spike -- --turbo`.
- [x] **Gates per cell:** in-page rAF gate (≥ 55 Hz on the 60 Hz panel) or the cell refuses to start; laptop on **AC + Best performance + screen/sleep never** — a battery run is marked non-valid and no conclusions are drawn from it; AC/battery + power mode recorded with the results.
- [x] **Diagnosis:** render-process-gone reason/exit code logged from main; JS heap logged every second (first-third vs last-third for the < 10% growth check). If mode C still dies after ~15 min of work, record it untestable and move on.
- [x] **Pass bar (baseline, mode A, 200 px/s):** ≥ 55 fps sustained; p95 ≤ 20 ms with < 2% of frames above 20 ms; JS heap growth < 10%. A FAIL at 150% is not final — re-run at 100% before changing the reader plan.

### Scroll-spike results — the gate run

**Run `docs/evidence/spike/20261019-110827/` — VALID.** Owner-run in the built app (`YOMU_SPIKE=1`), one ~45 s cell per app launch, non-intrusive harness. Display **1920 x 1080 @ 60 Hz** (Intel UHD 620), `devicePixelRatio` 1.5 (**150 % scaling**), viewport 1280x720. Power: **AC, owner-confirmed "Best performance" + screen/sleep never (typed YES)** — the harness could not read the Windows power mode, so the AC claim is owner-attested rather than machine-read; recorded as such on purpose. **0 hidden frames in all ten cells**, no `render-process-gone` in any cell, JS heap growth **0 %** in all ten cells.

| mode | speed | fps | p95 | %>20ms | heap Δ | verdict |
| --- | --- | --- | --- | --- | --- | --- |
| 1 · A baseline (`<img>`, native scroll) | 200 | 59.5 | 17 ms | 0.5 | 0 % | **PASS** |
| 2 · B content-visibility + `decoding="async"` | 200 | 59.3 | 17 ms | 0.4 | 0 % | **PASS** |
| **4 · D bounded decoded-image window (FR-RDR-23)** | **200** | **59.8** | **17.1 ms** | **0.3** | **0 %** | **PASS** |
| 3 · C createImageBitmap resize + window | 200 | 4 | 250 ms | 100 | 0 % | **FAIL** |
| 1 · A | 400 | 58.3 | 17 ms | 0.4 | 0 % | PASS |
| 2 · B | 400 | 55.2 | 17.1 ms | 0.7 | 0 % | PASS |
| **4 · D** | **400** | **59.3** | **17.1 ms** | **0.5** | **0 %** | **PASS** |
| 1 · A | 800 | 24.1 | 250 ms | 11.1 | 0 % | **FAIL** |
| 2 · B | 800 | 38.9 | 17.3 ms | 4.4 | 0 % | **FAIL** |
| **4 · D** | **800** | **59.6** | **17.1 ms** | **0.4** | **0 %** | **PASS** |

**Verdict (`p95` is the 95th-percentile frame time; the bar is ≥ 55 fps, p95 ≤ 20 ms with < 2 % of frames over 20 ms, heap growth < 10 %):**

- **Gate cell = mode A (`<img>`, native scroll) @ 200 px/s: PASS** — 59.5 fps, p95 17 ms, 0.5 % of frames over 20 ms, heap flat. The pre-registered bar is met, so the **Stage 3 entry gate is discharged** and the reader plan (NFR-02) is validated.
- **Mode 4 (bounded decoded-image window, FR-RDR-23) is the only mode that passes at all three speeds** (200 / 400 / 800 px/s) and is therefore **the recommended implementation for the reader** — it holds ~59.5 fps and p95 ~17 ms at every speed tested, with the same flat heap.
- **Mode 3 (createImageBitmap resize + window) failed catastrophically at 200 px/s** — 4 fps, p95 250 ms, 100 % of frames over 20 ms, only 44 frames in 45 s. It was **correctly skipped for 400 and 800** by the pre-registered escalation rule (only modes that pass at 200 escalate). This approach is rejected for the reader.
- **Modes 1 and 2 pass up to 400 px/s but fail at 800 px/s** (24.1 fps / p95 250 ms and 38.9 fps). 800 is **not** an academic stress number: FR-RDR-11 ships max-speed presets **Normal 400 / Fast 800 / Turbo 1200**, so A and B cannot back the Fast preset.
- **Open follow-up (small):** FR-RDR-11 also ships **Turbo 1200 px/s**, which was **not measured**. Mode 4 is the only candidate worth testing there (it is the only mode with headroom left at 800). `npm run spike -- --turbo` now runs exactly that one **non-gating** cell (mode 4 @ 1200, same AC preflight, same rAF gate, same summary); one run on AC closes it. The wiring is already verified: a 3 s in-app cell accepted the speed and recorded `mode 4 / 1200 / 60 fps / 181 frames`.

### Recorded runs
- **2026-10-19 `docs/evidence/spike/20261019-110827/` — VALID (gate run).** AC + Best performance (owner-typed YES), 1920x1080 @ 60 Hz, 150 % scaling, valid run: YES. Ten cells, table above. **Mode A @ 200 px/s PASS → the Stage 3 entry gate is discharged.**
- **2026-10-19 — two earlier attempts produced no cells.** `docs/evidence/spike/20261019-105116/` and `.../20261019-110431/` are empty (aborted by the owner before any cell ran); they hold no data and **no conclusions are drawn from them**. The first attempt left the built app running (4 `electron.exe` processes, started 10:50:34) — they predate the gate run and did **not** affect it (each valid cell bound its own CDP port and recorded 0 hidden frames; the stray instance held no measured window).
- **2026-10-16 `docs/evidence/spike/20261016-175032/` — NON-VALID (battery, pre-fix runner).** Owner ran full ~45 s cells on battery (`--allow-battery`, owner-typed YES for Best performance + screen/sleep never, unverified by the harness). Mode A cell INVALID — no cell JSON was produced, cause undiagnosed. B/C/D completed: B 59.4 fps / p95 16.9 ms / 0.2% >20 ms, D 60.0 fps / p95 17.0 ms / 0.1%, C 60.0 fps / p95 16.9 ms / 0.0%; heap growth 0% in all three; 0 hidden frames. Per the pre-registered rule a battery run proves nothing: **no conclusions drawn, the gate stays open.** A valid AC + Best-performance run with the fixed runner (`693e403`) is still required — **it landed 2026-10-19; see the VALID entry above.**

### Done when
- [ ] A chapter opens in webtoon mode; Space starts auto-scroll; Up/Down change speed; wheel input pauses; Space resumes; end of chapter prompts for the next
- [ ] Auto-scroll holds 60 fps on a 100+ page chapter, and moves at the same speed on 60 Hz and 144 Hz displays
- [ ] Memory stays bounded across a long chapter
- [ ] Paged mode works in LTR and RTL; fullscreen and focus mode work; Esc behaves as specified
- [x] Closing and reopening resumes at the saved position — verified in the built app 2026-11-03: page 2 of 19 restored after layout on reopen, and fit Height + 150 % zoom survived a full restart (`docs/evidence/stage-3-reader/20261103/`)
- [ ] One failed page shows a placeholder with Retry, not a broken chapter
- [x] Unit tests for the auto-scroll speed curve and delta-time accumulation pass, for both axes — `src/shared/reader/speed.ts` + `autoScroll.ts` (17 tests): the 1..10 curve is exponential between 30 and 400 px/s and the presets move only the top end; 60 Hz and 144 Hz walk the same distance; sub-pixel steps survive; a stalled frame is clamped to 100 ms instead of teleporting; `reverse` mirrors and each axis maps to its own scroll property
- [ ] Horizontal mode (P1, after the checks above pass): mode/direction switch preserves position; horizontal auto-scroll holds its frame budget on a measured Stage 3 run

### Measurements (required evidence)
- Reference laptop / display:
- fps in a 100+ page webtoon chapter:
- Same speed at 60 Hz vs 144 Hz:
- Memory growth over a long chapter:

### Report
- Requirement IDs covered:
- Deviations from SRS:
- VERIFY results:

---

## Stage 4: Library

**Goal:** Keep what you read. **Completes the MVP.**

**SRS IDs:** FR-LIB-01..10; FR-CMD-01, 02; FR-RDR-27, 30; DAT-02; SRS 5.4 events; FR-DET-03

**Status:** ⬜ Not started

### Planned additions (docs-only, 2026-10-26 — nothing built)

- [ ] **Shared empty states (FR-UI-05).** Library, Recent and Categories (plus Updates in Stage 6, Downloads in Stage 5 and Statistics in Stage 7) show a short message and one action — "Browse manga", "Add a category" — through the single `EmptyState` component already on `/dev/components`; no per-screen variants. Where artwork exists it follows the offline screen's pattern.
- [ ] **Continue reading row (FR-LIB-12).** The last 3–5 titles as cards with a "Continue Ch N" button, driven by the Stage 3 per-chapter progress (FR-RDR-24/25).
- [ ] **"In library" badge on Browse cards (FR-BRW-09).** One lookup by `manga_key` per card; no extra call per render.
- [ ] **Add to library from Details (FR-DET-10).** A heart/button with a category picker and a toast with **Undo**.
- [ ] **Undo-toast rule (FR-UI-06).** Reversible and bulk actions (remove from library, mark all read) use an Undo toast instead of a confirmation dialog; only permanent data loss (delete downloads, clear data) keeps a dialog.
- [ ] **Chapter list tools on Details (FR-DET-11).** Filter (All / Unread / Downloaded), jump to a chapter number, "Mark previous as read" in the row's context menu, read chapters dimmed. The `content-visibility` virtualisation stays and the 347 / 1,500-row measurements are re-taken afterwards.
- [ ] **Library controls (FR-LIB-13).** Grid-size slider, sort (title, last read, unread count, date added), filters (unread, completed, downloaded) and an unread badge on each card.
- [ ] **Categories (FR-LIB-14).** Drag-to-reorder tabs and a count per tab.
- [ ] **Ctrl+K actions (FR-CMD-03).** The palette also runs actions ("Open Settings", "Toggle sidebar"), not only navigation.
- [ ] **Reading-time events (FR-RDR-24, FR-STAT-04/05).** The reader writes `events` and `reading_time` so Stage 7 statistics have real data; incognito writes nothing — already a Stage 4 Done-when item, linked here.

### Done when
- [ ] Adding a manga puts it in the Library under a chosen category; unread badge matches the engine's unread count
- [ ] Heart toggles Favourites and the Favourites chip filters correctly
- [ ] Closing and reopening the app keeps library, categories, progress, and Recent
- [ ] Incognito reading leaves no new rows in `events` or `reading_time` and no Recent entry
- [ ] Ctrl+K finds library titles, screens, and actions with keyboard only
- [ ] The whole MVP checklist below passes

### Report
- Requirement IDs covered:
- Deviations from SRS:
- VERIFY results:

---

## 🏁 MVP checkpoint (SRS 12.1, revised)

All ten items must pass before Stage 5.

- [ ] 1. Clean laptop runs `npm run dev`, window opens with flat collapsible sidebar
- [ ] 2. First-launch wizard completes, engine starts, preloaded repos appear
- [ ] 3. An extension can be installed from the Extensions screen
- [ ] 4. Browse, search, open a manga, details + virtualized chapter list
- [ ] 5. Chapter in webtoon mode; Space auto-scrolls; Up/Down speed; wheel pauses; end prompts next
- [ ] 6. Paged LTR + RTL; fullscreen and focus mode; progress resumes after restart
- [ ] 7. Library with categories; Favourites heart; unread badges; Recent updates
- [ ] 8. Data and Downloads folders chosen at setup; Downloads folder changeable later for new downloads *(Data-folder move is v1, Stage 7)*
- [ ] 9. Adult content hidden by default, confirmation dialog gates it
- [ ] 10. No `localStorage`; engine bound to loopback **and requires auth**; no crashes when the network drops

**Then: use the app for real reading for a few days. Write down what annoys you. Feed it into Stage 5.**

---

## Stage 5: Offline

**Goal:** Read without internet, keep disk use under control.

**SRS IDs:** FR-DL-01..05, 07; FR-DATA-05; FR-SET-04; FR-LIB-03 (Downloaded-only wiring)

**Status:** ⬜ Not started

### Planned additions (docs-only, 2026-10-26 — nothing built)

- [ ] **Downloads empty state (FR-UI-05).** The shared `EmptyState` with one "Browse manga" action when there is nothing downloaded; same component as the other screens.

### Done when
- [ ] A chapter downloaded with Wi-Fi on opens and reads with Wi-Fi off
- [ ] Pause, reorder, retry, and clear work on a queue of five chapters
- [ ] Dropping a `.cbz` onto the window opens it in the reader
- [ ] Cache stays under the limit; Clear empties it
- [ ] Low disk space shows a clear error instead of failing silently

### Report
- Requirement IDs covered:
- Deviations from SRS:
- VERIFY results (local source behavior):

---

## Stage 6: Updates

**Goal:** The app tells you when something is new, even from the tray.

**SRS IDs:** FR-UPD-01..08; FR-SYS-01, 02, 03; FR-EXT-06; FR-NAV-05 (live badges)

**Status:** ⬜ Not started

### Carried in from Stage 2 (owner order, 2026-11-02 — do not build before this stage)
- [ ] **Extensions while offline** — with the network down, the Extensions tab must show the installed/cached list instead of a failure, filter to installed only, and reload the catalogue by itself once the connection returns. Today a failed catalogue fetch renders the error state, which is the right Stage 2 answer but the wrong offline one; the retry-on-reconnect belongs with the update checks and tray work here.

### Planned additions (docs-only, 2026-10-26 — nothing built)

- [ ] **Updates grouped by day (FR-UPD-09).** Today / Yesterday / Earlier groups, each with a "Mark all as read" action; the reversible-action Undo-toast rule (FR-UI-06) applies instead of a confirmation dialog.

### Done when
- [ ] With the interval set to a short test value, a new chapter appears in Updates and triggers one notification
- [ ] Clicking the notification opens that chapter
- [ ] Closing to tray keeps checks running; the tray menu works; the boss key hides and restores the window
- [ ] Launch-at-startup and start-minimized work after a Windows restart
- [ ] Completed manga are skipped when the setting is on

### Report
- Requirement IDs covered:
- Deviations from SRS:
- VERIFY results (library update trigger and status):

---

## Stage 7: Polish, backup/restore, data-folder move

**Goal:** Statistics, backups, themes, rebindable shortcuts, About, and safe folder moves.

**SRS IDs:** FR-STAT-01..05; FR-DATA-03 (**moved here, now P1**), FR-DATA-06..09; FR-SET-01, 03, 04, 06; FR-ABOUT-01..04; FR-NAV-04, 09, **10, 11, 12**; FR-SYS-05; FR-ENG-01; NFR-03, 10, 11

**Status:** ⬜ Not started

### Planned additions (docs-only, 2026-10-26 — nothing built)

- [ ] **Window memory (FR-NAV-13).** Save and restore window size, position and maximized state, validated against the current work area — never restore off-screen (D-36).
- [ ] **UI scale and reduce-motion (FR-SET-08, FR-SET-09).** A whole-app scale implemented without page zoom (D-54), and a reduce-motion setting that disables the reader's scrubber fade and zoom animation and makes loading shimmer/pulse static. Accent colour stays with FR-SET-01.
- [ ] **Statistics with personality (FR-STAT-06).** Reading streak, a 12-week heatmap, top genres and total time read, derived from `events`/`reading_time` — requires the Stage 4 events write (FR-RDR-24, FR-STAT-04/05).
- [ ] **App-wide `?` shortcut overlay (FR-UI-07).** The same registry-generated component as the reader cheat sheet (Stage 3 item N), with app scope.
- [ ] **Automatic backups (FR-DATA-08).** Weekly, keep the last 3, with the last-backup date shown on Data and storage.
- [ ] **First-run tips (FR-UI-08).** Two or three dismissible hints, no full tour.
- [ ] **Splash screen (FR-NAV-14).** Logo with a progress line while the engine starts (~12 s cold start, D-19); the shell appears as today when the engine is ready.
- [ ] **Shared empty state for Statistics (FR-UI-05).** Same component as the other screens, not a Statistics-only variant.

### Done when
- [ ] Data-folder move: stop engine, copy, verify, switch, restart; a simulated failure rolls back cleanly and keeps the old location
- [ ] A backup created on one machine restores library, categories, progress, favourites, and settings on another, with downloads absent and clearly stated as excluded
- [ ] Backup does **not** contain `data-location.json`; restore regenerates it for the chosen Data folder
- [ ] A failed restore leaves the previous state intact
- [ ] Every default shortcut can be rebound and conflicts are caught
- [ ] Light theme renders every screen correctly
- [ ] Statistics numbers match the underlying events for a hand-checked sample
- [ ] All screens pass a keyboard-only walkthrough
- [ ] **FR-NAV-10/11/12 together:** the sidebar drags between 64 px and its cap, the width survives a restart, and double-click resets it; a narrow (or resized-narrow) window switches the sidebar to overlay mode with a blurred backdrop, closed by backdrop click and Esc; the lowered minimum window size is chosen only after testing every built screen at 100 % and 150 % scaling, and overlay mode is guaranteed below it


### Polish session — OPEN items (not worked this session)

Deferred follow-ups, each its own commit when taken up:

1. **CLOSED 2026-10-19 — CSP inline styles:** the four `style-src` violations in the built app were one injected `<style>` block carrying `@keyframes shimmer` in `Skeleton.tsx` (now a Tailwind token); the `style-src-attr 'unsafe-inline'` experiment was run and the errors are gone — zero violations on a real load, and a negative control proves the capture can see a refusal. Evidence `docs/evidence/csp/20261019-114701/`, decision D-38. `'unsafe-inline'` is kept for style **attributes** only, as recorded debt; re-check in Stage 8.
2. **CLOSED 2026-10-19 — CSP engine port:** `buildCsp` takes `engineOrigin` as an argument and no port literal lives outside `src/shared/config.ts` (`ENGINE_DEV_PORT`, the Stage 1b placeholder) and the tests. Added `csp.test.ts` guards: a different origin must change the policy (so it is a parameter, not pasted text), the origin appears **only** in `connect-src` and `img-src`, and exactly twice in a build.
3. **App name:** set `productName`/app name to "YomuVerse" so userData resolves to `%APPDATA%\YomuVerse`; migrate or delete the old lowercase folder (it holds only a test `settings.json`) — owner confirmed: **delete, no migration**.
4. Sidebar proportions/arrangement vs the mockup. **Sizing and narrow-window behaviour are now specified as FR-NAV-10 (resizable width), FR-NAV-11 (overlay below a threshold) and FR-NAV-12 (lowered minimum window size) — one combined job, see "Done when" above; do not build any of the three alone.**
5. Window must respect the taskbar/usable area.
6. Dark thin scrollbar.

Items 1, 3, 5 and 6 are closed by D-36…D-38 and the 0.10 change row; item 2 is closed here (0.14); item 4 is answered by the captured screenshots in `docs/evidence/polish/`.

### Session 2 — OPEN items

1. **The window's caption buttons could not be confirmed to render.** `titleBarStyle: 'hidden'` + `titleBarOverlay` is configured (D-43) and the numbers agree — a real-window capture shows the strip is `#0B1533`, identical to the header, at every sampled row — but **no caption glyphs appear in either capture path**: the non-intrusive `PrintWindow` does not composite DWM non-client content, and a foreground screen copy of the settled window showed **0** non-background pixels across the whole top-right caption region. Either the overlay is not active or neither capture path can show it. **Needs a human look at the real window**; do not record this as verified.
2. **A 7px black band sits above the header.** The foreground screen copy shows `#000000` for y=0…6 and `#0B1533` from y=7 down — the window rect includes the invisible DWM resize border, which paints black instead of the surface colour. If a person can see that band, it is exactly the "slightly different shade" strip that prompted the request. Likely fix: colour the non-client area (`backgroundColor` / `setBackgroundColor`) or drop the border, after confirming it is visible to the user.
3. **`scripts/window-shot.ps1` cannot prove the caption controls** (see 1). Keep it for the colour/height measurement, which it does prove.
4. **Firefox scrollbar fallback** carried over from D-37.
5. **`logo-full.png`** still outstanding (tracked since 0.4).
6. **`stage-0-done` stays where it is** until the docs cleanup pass (audit items **A2-A4**, **B1-B4**) and the owner's visual confirmation on items 1 and 2 above both land. See D-48; do not move the tag on an agent's judgement.

### Report
- Requirement IDs covered:
- Deviations from SRS:
- VERIFY results:

---

## Stage 7.5: Automated end-to-end verification (before Ship)

**Goal:** Prove the **built** app works the way a person uses it — first launch, setup, add a repo, install an extension, browse, read, close, reopen — automatically and repeatably, so a release never depends on someone remembering to click through everything.

**Why this is its own stage, not polish:** three times in this project every static gate passed while the real app was broken — the blank window from an ESM preload (0.6), the extension catalogue stuck at 0 after adding a repo (Stage 2), and the Extensions grid resetting on navigation (FR-UI-04). Typecheck, lint and 235 unit tests cannot see a missing preload bridge, an unmounted screen, or a live engine answering 0 rows. The Stage 4 MVP checkpoint is the right checklist; this stage makes it executable. **D-62** records the decision.

**SRS IDs:** NFR-15 (**extended with the E2E level**); FR-SETUP-01..07; FR-EXT-01, 04, 05; FR-BRW-01; FR-DET-01; FR-RDR smoke; FR-UI-01, 04; SYS-09; NFR-05

**Status:** ⬜ Not started

**Tool:** Playwright's first-party Electron driver (`_electron.launch`), against the **built** app. It gives real Chromium, real IPC, a trace, video and screenshots on failure, and one exit code. The existing `scripts/cdp.mjs` stays the manual debugging path; it is not the regression gate.

**Prerequisite — isolation, first task, no exceptions:** a suite that writes into the real profile is unsafe to run. `resolveDataDir` gains a test-only `YOMUVERSE_DATA_DIR` override (checked before `data-location.json`) plus `YOMUVERSE_E2E=1` to disable the single-instance lock, tray and updater. Each run starts from an empty temp folder and deletes it on success; on failure the folder and trace are kept.

### Done when
- [ ] `npm run e2e` builds the app and runs the suite against a temp Data folder; the exit code is the verdict, and a failure saves a Playwright trace plus a screenshot
- [ ] The run starts from a genuinely empty profile: no `settings.json`, no engine database, no extensions
- [ ] **First run:** the five wizard steps complete (folders, engine ready, repos, 18+, ready) and the shell opens on Library
- [ ] **Catalogue:** adding a repo fills the catalogue **without an engine restart** — the exact Stage 2 defect, now a regression test
- [ ] **Install:** installing one extension succeeds, the jar exists under `<temp>/engine/extensions`, and the row reads Installed
- [ ] **Browse:** choose a source, see rows, open a manga, see its chapters
- [ ] **Reader smoke:** `/read/:id` opens, scrolling advances the page counter, Esc returns to the details screen
- [ ] **Persistence (FR-UI-04):** switch Extensions to grid + Z–A, visit Data and storage, return — still grid + Z–A; **quit and relaunch the same temp profile** — still grid + Z–A; the same for Browse's selected source
- [ ] **18+ gate:** with adult off the catalogue hides NSFW rows and shows the hidden-count notice; enabling it reveals them
- [ ] **Failure state:** with the engine stopped, the affected screen shows the translated sentence and a working Retry — never a raw IPC string, never a silent empty pane
- [ ] **On disk:** `settings.json` contains `ui.viewPrefs`; installed extensions are still listed after a relaunch
- [ ] **Determinism:** two consecutive clean runs both pass, and a deliberately broken build (one IPC handler removed) fails with a message that names the screen and the action
- [ ] **Wiring:** the suite is a required step before publishing a release, and Stage 8's release gate references it

### Non-goals
- Replacing unit tests — this level only covers wiring and real-engine behaviour that unit tests cannot see.
- Pixel-diffing every screen on every run; a small, stable set of key-screen screenshots is enough.

**Entry gate:** the engine bundle is present (`npm run engine:fetch`), because every flow needs a real engine.

### Report
- Requirement IDs covered:
- Deviations from SRS:
- Flows automated / still manual:

---

## Stage 8: Ship

**Goal:** A clean installer anyone can run, with a safe public variant.

**SRS IDs:** SRS 6.4; FR-SYS-04; FR-ABOUT-05; SYS-08, **SYS-15**; NFR-12, NFR-15; SRS 8.2; SRS 12.1

**Status:** ⬜ Not started

### Done when
- [ ] The installer works on a clean Windows 11 machine with no Java or other prerequisites
- [ ] Uninstalling leaves the Data and Downloads folders intact
- [ ] An update published to GitHub Releases is detected, downloaded, and installed
- [ ] Before install, the app stops the engine and waits for it to exit; no locked-file error during update
- [ ] The updater is disabled when `!app.isPackaged`; a failed update check never crashes the app
- [ ] `nsis.differentialPackage` setting verified; actual update download size recorded (do not assume savings)
- [ ] Unsigned-installer update tested and the SmartScreen behavior documented
- [ ] Engine data is backed up before an engine version bump; extension list verified after the bump
- [ ] `dist:public` contains no seed repos and no real manga art; adult content off, empty repo list
- [ ] About lists licenses (including Suwayomi's) with a source link; the exact license obligations were checked
- [ ] **SYS-15: the engine outlives the window** — close the window with X, Alt+F4 and the taskbar close in turn: the engine process stays alive on the **same PID** and keeps listening. Reopen the app: it reconnects to that PID with **no "Starting the engine…" wait**. Quit from the tray: the engine process exits. (Docs-only for now — scheduled here by owner order 2026-10-24; do not add an idle-timeout kill.)
- [ ] The full MVP checkpoint passes on the installed build

### Release gate (revised)
- [ ] Every stage's Done-when checks (0 to 8, **including 7.5**) are ticked with evidence
- [ ] `npm run e2e` passes against the release build, and its trace/screenshots are attached to the release notes (Stage 7.5)
- [ ] MVP checkpoint passes on a clean Windows 11 laptop
- [ ] Installer works with no prerequisites
- [ ] Public-build variant built and checked
- [ ] About includes required licenses and disclaimer

### Report
- Requirement IDs covered:
- Deviations from SRS:
- VERIFY results:

---

## Stage 9: Backend 🔒

**Goal:** Optional online features without breaking local-first.

**Status:** Not started, and **not yet specified.**

Before starting: write the new SRS sections and a privacy policy (opt-in analytics, what is stored, how to delete it), then re-cut this stage into smaller ones. Do not begin from the current outline.

---

## VERIFY tracker

| # | Item | Status | Answer (from `docs/engine-api-notes.md`) |
|---|---|---|---|
| V-01 | Repo / Extension Store config key and upgrade behavior | ✅ Answered | `server.extensionStores`; `addExtensionStore(indexUrl:)` / `removeExtensionStore(indexUrl:)`; `isLegacy` exists. Drop-on-upgrade **not reproducible** without a real 2.3→2.4 upgrade |
| V-02 | Index formats accepted (`.min.json`, `.json`, `.pb`) | ✅ Answered | **`index.pb` and `index.json`/`repo.json` accepted** (both 200 at boot). **`.min.json` is a deprecation stub, not an index** — it answers 200 with 765 bytes of placeholder entries, the engine accepts the mutation and then never lists the store (measured 2026-10-20 — D-59) |
| V-03 | Data/root directory option; `server.downloadsPath` | ✅ Answered | `server.rootDir` = whole data root; `downloadsPath` separate, empty by default; `localSourcePath` and `backupPath` also exist |
| V-04 | Auth mode and loopback binding behavior | ✅ Answered | Enum `NONE`/`BASIC_AUTH`/`SIMPLE_LOGIN`/`UI_LOGIN`, default **`NONE`**; `ip=127.0.0.1` → single loopback listener; unauthenticated → **401**. **SRS correction: `BASIC_AUTH` uppercase** |
| V-05 | Backup/restore API | ✅ Answered | `createBackup`, `restoreBackup(backup: Upload)`, `validateBackup`, `restoreStatus(id)`; `PartialBackupFlagsInput` maps onto FR-DATA-06 |
| V-06 | Local source (`.cbz`, folders) | ⚠️ **API exists, not exercised** | `Local source` present as a source row with **id `"0"`**; `server.localSourcePath` exists. `fetchSourceManga` on `source: "0"` returns **OK, 0 results** — the source is live and queryable. Registering a dropped `.cbz` still **untested — Stage 5 blocker** |
| V-07 | NSFW flags at source and manga level | ✅ Answered | **Three-state enum `SAFE`/`MIXED`/`NSFW`** on source and extension. MangaDex(en) is `MIXED`. Manga-level unusable — `MangaType.age` returned a **timestamp** (`1791973793`), not a rating → per-manga badge removed. Observed `{SAFE:1, MIXED:61, NSFW:0}` |
| V-08 | Library-update trigger and status | ✅ Answered | `updateLibrary` + `settings.globalUpdateInterval`; `libraryUpdateStatus.jobsInfo` + per-manga `MangaJobStatus` |
| V-09 | Cache ownership (pages, covers) | ✅ Answered | **Engine owns both** — `clearCachedImages(cachedPages, cachedThumbnails, downloadedThumbnails)`. **No engine cache-size setting found** → LRU demoted |
| V-10 | Install extension from local `.apk` API | ✅ **Answered — SRS was wrong** | `installExternalExtension(extensionFile: Upload)` works via GraphQL multipart, **but needs a `.jar`, not a `.apk`** — an `.apk` dies with `java.lang.VerifyError`. `jarUrl` installed MangaDex in **1.1 s**. No REST route exists. Engine substitutes files into **top-level variables only**, so the `Upload` must be hoisted out of the input object. **FR-EXT-09 rewritten** |
| V-11 | Manga lookup by `sourceId` + `url` | ✅ Answered — **D-05 validated** | `MangaFilterInput.sourceId` + `.url` (and `realUrl`). **Base64url fallback removed** |
| V-12 | JRE minimum, default port, cold-start time | ✅ Answered | JRE **21+** (ran 21.0.9); default port **4567**, bind **0.0.0.0**, default auth **NONE** (insecure by default). **Cold start by the agreed method (spawn → first authenticated GraphQL 200): 15,133 / 15,564 / 15,057 ms** with a store configured and an extension installed. An earlier ~11 s figure was timed to a log line with nothing loaded and is **not** the user-visible number |
| V-13 | Engine license obligations (MPL) for bundling | ⚠️ **Read from source, re-check LICENSE in Stage 8** | MPL-2.0; bundling requires preserving notices and disclosing source. **Stage 8 must read the LICENSE shipped in the exact bundled release** |

---

## Decision log

| ID | Decision | Affects |
|---|---|---|
| D-01 | Engine binds `127.0.0.1`, `authMode=basic_auth` with random per-launch password, web UI disabled; image requests get auth via `onBeforeSendHeaders` (loopback only) | SYS-02, Stage 1a/1b |
| D-02 | Repo list lives in `settings.json` and is reconciled into the engine on every launch | FR-EXT, Stage 1a |
| D-03 | Our app does not parse repo indexes; HTTPS check, then the engine validates | FR-EXT-04 |
| D-04 | Add FR-EXT-09: install from local `.apk` (P1) with untrusted-code warning — **superseded by D-23: `.jar` only, P2, moved to Stage 8** | Stage 2 → Stage 8 |
| D-05 | Routes use numeric engine IDs; `manga_key` stays in the DB (base64url as fallback) | SRS 10, Stage 2/3 |
| D-06 | Data-folder move moves to Stage 7 (FR-DATA-03 now P1); Stage 1 split into 1a/1b/1c | SRS 4.13, ROADMAP |
| D-07 | `data-location.json` is NOT backed up; regenerated on restore | FR-DATA-06/07 |
| D-08 | Sidebar wordmark is a React component; About/splash use `logo-full.png` | FR-ABOUT-01 |
| D-09 | Updater stops the engine before install; engine data backed up before engine bumps; hosting decided in Stage 8 | FR-ABOUT-05 |
| D-10 | Scroll-performance spike at end of Stage 0, real laptop, pass bar set first | Stage 0/3 |
| D-11 | Unit tests move earlier: migrations in 1b, auto-scroll math in Stage 3 | NFR-15 |
| D-12 | PRD positioning corrected (Moku and Tachidesk-JUI exist); release gate reworded to "each stage's Done-when + MVP checkpoint" | PRD 3, 12 |
| **D-13** | **KCEF off by default.** `server.kcefEnabled` defaults to `true` and costs a 268 MB download plus ~2.5 min of first boot for a WebView we never use. Disabled by default; opt-in toggle in Settings > Advanced | SYS-13 (new), FR-SET-06, FR-DATA-04, NFR-01 |
| **D-14** | **Kill the whole Java process tree on exit.** The engine spawns a launcher plus a CEF child. Terminate via `taskkill /PID <pid> /T /F` on quit and as an orphan-cleanup pass on the next launch | SYS-04 |
| **D-15** | **Safe-at-rest config + post-start self-test.** `server.conf` holds credentials in plaintext, so rewrite it with `127.0.0.1` / `BASIC_AUTH` / throwaway password before every launch, pass real credentials via `-D` only, then self-test: unauthenticated request must return 401 and the port must be loopback-only. Kill the engine and show an error if either fails | SYS-02, SYS-02a |
| **D-16** | **Group by extension, default to English.** One installed extension produced **62** per-language source rows; a flat list is unusable. Sources and extensions group by extension, language filter defaults to English, extension list is virtualized (1,433 rows) | FR-BRW-01, FR-EXT-01, FR-EXT-03 |
| **D-17** | **Three-state NSFW.** Engine exposes `SAFE`/`MIXED`/`NSFW`, not a binary flag. `NSFW` hidden until confirmed; `MIXED` shown with a badge and a one-time notice. Per-manga 18+ badge **removed** (no trustworthy engine data); optional P2 genre heuristic labelled best-effort | FR-NSFW-01, FR-NSFW-03, FR-NSFW-05 |
| **D-18** | **Engine owns its caches.** Clear via `clearCachedImages`, measure the engine's cache folder. No engine cache-size setting exists, so an app-side LRU limit is demoted to P2 | FR-DATA-05, FR-DATA-04 |
| **D-19** | **NFR-01 retargeted from measurement.** UI visible within 3 s; engine ready within **20 s** (measured 15,133 / 15,564 / 15,057 ms); **60 s hard timeout** then the error screen. Margin is ~5 s, and boot cost scales with engine load — re-measure on engine or extension-count change | NFR-01, SYS-03 |
| **D-20** | **D-05 validated, fallback deleted.** `MangaFilterInput.sourceId` + `.url` resolves `manga_key` → engine ID, so the base64url route fallback is removed | SRS 5.2, FR-DET routes |
| **D-21** | **Extension install takes a `.jar`, not a `.apk`.** Verified by experiment: an uploaded `.apk` fails with `java.lang.VerifyError` inside the extension constructor; the `jarUrl` artifact installs in 1.1 s. FR-EXT-09 rewritten. Also: the engine's multipart parser only substitutes files into **top-level** variables, so the `Upload` must be declared outside the input object | FR-EXT-09, Stage 2 |
| **D-22** | **Treat a bare NPE from `fetchSourceManga` as "stale source id".** Source ids are deterministic and survive a DB reset, so an uninstalled extension leaves a plausible-looking id that the engine rejects with `getSourceOrNull(id)!!` and no message. Browse must re-resolve ids from the live `sources` list. **No engine version pin needed** — the browse path itself is sound | FR-EXT-11 (new), FR-BRW-01, Stage 2 |
| **D-23** | **FR-EXT-09 demoted P1 → P2, and `.jar` only.** An `.apk` fails with `java.lang.VerifyError`; the engine loads extensions on the JVM. A well-known store already ships 1,430 extensions, so local-file install is a power-user convenience, not MVP | FR-EXT-09, Stage 8 |
| **D-24** | **Source-availability guard (FR-BRW-08).** Before any call taking a `sourceId`, confirm the source is in the engine's loaded list; map a missing source or the engine's NPE to "Source unavailable — install the extension" with a link to Extensions. Never a crash, never a raw NPE | FR-BRW-08 (new), FR-EXT-11 |
| **D-25** | **Missing-extension badge in the library (FR-LIB-11).** Library items whose source is uninstalled are badged and offer a route to Extensions; their progress data is retained and returns if the extension is reinstalled. The item is never silently dropped | FR-LIB-11 (new), Stage 4 |
| **D-26** | **Engine version is pinned and hash-verified (SYS-14).** Build config pins `v2.4.2366` + SHA256 `af9feb20…7bfd`; the launcher verifies before start and refuses on mismatch. Upgrades are deliberate: re-run Stage 1a VERIFY, update the notes, back up engine data | SYS-14 (new), SYS-11/12, Stage 8 |
| **D-27** | **Diagnostic context on engine death (SYS-09).** Every unexpected exit logs the process exit code and the last 50 engine log lines. A silent death was already observed once in Stage 1a and is currently undiagnosable | SYS-09, SYS-03 |
| **D-28** | **Exact CSP (SYS-06a).** Since the engine proxies pages and covers, `img-src` and `connect-src` are limited to `'self'` and `http://127.0.0.1:<port>` — no third-party image hosts. Main injects the dynamic port | SYS-06a (new), SYS-02a, NFR-07 |
| **D-29** | **Closing to tray keeps the engine running.** The tray exists so scheduled checks and downloads continue with the window hidden; only Quit terminates the engine | FR-UPD-07, FR-UPD-01, FR-DL-01 |
| **D-30** | **The preload must be emitted as CommonJS (`.cjs`).** `"type": "module"` made electron-vite emit `index.mjs`, but a **sandboxed** renderer cannot load an ESM preload (SYS-07 requires `sandbox: true`). `contextBridge` therefore never ran and `window.api` was silently absent — no error, just a missing API. Preload output is forced to `format: 'cjs'` / `entryFileNames: '[name].cjs'` and main points at `../preload/index.cjs` | SYS-07 |
| **D-31** | **Never declare `__dirname` in the main process.** electron-vite injects a CommonJS shim that already defines it for the ESM main bundle; a second declaration is a fatal `SyntaxError: Identifier '__dirname' has already been declared` at startup that kills the app before any window appears. Invisible to build/typecheck/lint — only a real launch catches it | SYS-07 |
| **D-32** | **The CSP must differ between dev and production — the blank window was ours, not Vite's.** `script-src 'self'` (SYS-06a) blocked the **inline** Fast Refresh preamble that Vite injects, so `window.$RefreshReg$` was never set and every JSX module threw *"can't detect preamble"*; `#root` stayed empty. Proven with CDP `Page.setBypassCSP`, no code change: bypassed → `#root` has 2 children and a working sidebar; restored → blank. Production keeps `script-src 'self'` (the built `index.html` contains no inline scripts); dev additionally allows `'unsafe-inline'` for scripts plus `http://localhost:*` / `ws://localhost:*`. `style-src` keeps `'unsafe-inline'` in **both**, because with `style-src 'self'` the *built* app logs four inline-style CSP violations. Selected by an explicit `isDev` flag (`src/main/csp.ts`), asserted by `src/main/csp.test.ts` | SYS-06a, NFR-07, SYS-07 |
| **D-33** | **`@vitejs/plugin-react` is pinned to exactly `5.2.0` — and the "6.1.2 Oxc rewrite" hypothesis is REFUTED.** The earlier theory (6.1.2 is an Oxc-based rewrite whose three optional peers — `oxc-transform-react`, `@rolldown/plugin-babel`, `babel-plugin-react-compiler` — were never installed, hence the preamble error) is **wrong**: downgrading to 5.2.0 did **not** fix the blank window; D-32's CSP change did. The exact pin is kept only because 5.2.0 declares `vite: ^8.0.0` support and needs no missing peers, making it the safe line. It is **not** load-bearing for the CSP bug. Do not move to 6.x without re-running the runtime check | SYS-07, toolchain |
| **D-34** | **The scroll spike gates Stage 3, NOT the Stage 0 tag.** The spike's numbers validate the reader plan (NFR-02), which belongs to Stage 3; nothing else in Stage 0 needs it. After the reader additions land and the shell re-check shows evidence for every shell item, the `stage-0-done` tag is created and the spike boxes live on as the "Stage 3 entry gate". Decided 2026-10-16 | NFR-02, process |
| **D-35** | **The two "~120 s deaths" were the owner closing the window, not crashes — and the harness caused it.** The scripted runner forced the window topmost/foreground and a watchdog re-restored it whenever it was minimized, covering the taskbar and stealing focus until the window was closed from the outside. There is NO evidence of a mode C leak or a renderer crash from those runs. The harness is redesigned non-intrusive: no focus/topmost/restore forcing anywhere, the owner starts each cell from a Start button with an on-screen banner, Esc aborts cleanly, hidden-window time marks the cell INVALID instead of fighting for focus. Spike-only Chromium flags (`YOMU_SPIKE=1`: backgroundThrottling off, disable-renderer-backgrounding, disable-backgrounding-occluded-windows, disable CalculateNativeWinOcclusion) never touch production. Protocol amended by owner order: raster byte-unique JPEG pages, one 45 s cell per mode (A/B/D then C, one mode per launch), 400/800 only for modes passing at 200, heap growth read first-third vs last-third. Decided 2026-10-16 | NFR-02, process |

| **D-36** | **The window is clamped to the display work area, never enlarged.** At 150% display scaling a 1366x768 laptop leaves a work area far smaller than Electron's logical-pixel default request, so the window would hang below the taskbar. `clampToWorkArea` only shrinks and only moves a window that would start off-screen. Deliberately **no** `alwaysOnTop` and **no** fullscreen: a reader must never cover the taskbar, and a topmost window steals focus — the exact failure that made the old spike runs look like crashes (D-35) | NFR-01, Stage 7 |
| **D-37** | **The scrollbar is styled, not left to Chromium's light default.** A thin `::-webkit-scrollbar` thumb tinted to `--color-border` with a `background-clip` ring, plus the Firefox-standard `scrollbar-width`/`scrollbar-color` pair. Revisit the Firefox fallback in Stage 8 | NFR-07 |
| **D-38** | **Tightened the CSP to `style-src 'self'` and paid for it.** That surfaced four inline-style violations in the **built** app, all from one injected `<style>` block carrying `@keyframes shimmer` in `Skeleton.tsx` — the shimmer now ships as a normal Tailwind/animation token. `style-src-attr 'unsafe-inline'` is deliberately kept, because Framer Motion and Skeleton props write inline style **attributes**; that relaxation is known debt, not an oversight. Dev keeps `style-src 'self' 'unsafe-inline'` for the Fast Refresh preamble (D-32). Verified **zero** violations in the running built app | SYS-06a, SYS-07, NFR-07 |
| **D-39** | **Shell polish is only done when it is captured in the running app.** Evidence is written to `docs/evidence/polish/` over CDP at 1366x768 and 1920x1080, dpr 1 and 1.5, and every geometry claim (rail 264/72 px, 64 px bar, 48x48 collapsed rows, tooltips on real hover, state surviving a restart) comes from a measurement taken inside the app. `scripts/cdp.mjs` must use **real** `Input.dispatchMouseEvent` moves: a synthetic event cannot set `:hover`. **The harness must also emulate a foreground page** (`Emulation.setFocusEmulationEnabled` + `Page.setWebLifecycleState`): an occluded window leaves the renderer `hidden`, Chromium throttles rAF, and the rail's width animation stalls half-applied | process, NFR-07 |
| **D-40** | **The active nav item is a TINT plus a 3px blue-to-violet edge, never a solid accent fill.** Solid cyan failed: white on `#2EA8FF` measures **2.57:1**, far under AA. Tokens, not literals: `--color-active-tint #112f58` (accent at 18% over surface, white text **13.36:1**), `--color-hover-tint #0f2447` (10%, white **15.40:1**). Primary buttons move to the logo's ramp `--color-primary-from #1e6fd9` / `--color-primary-to #6d3be8` (`4.85:1` and `6.10:1` with white); danger stays red (**6.54:1**). Bright cyan is kept only for focus rings, count badges and links | FR-NAV-04, NFR-07 |
| **D-41** | **In the collapsed rail the logo mark IS the expand control — there is no separate toggle.** The mark crossfades into an "open sidebar" panel icon on hover **or keyboard focus**, with a tooltip and a focus ring, and it is a real `<button>` (Tab-reachable, Enter/Space). A toggle stacked beneath the logo competed with it for a 72 px column. Collapsed geometry stays rem-based (`16.5rem` / `4.5rem`) so the later font-scale setting moves the whole rail | FR-NAV-03, FR-SET |
| **D-42** | **First launch opens EXPANDED; narrow-window collapse is temporary and never persisted.** `DEFAULT_SETTINGS.sidebarCollapsed = false`, so with no settings file the rail opens wide and only afterwards is the choice remembered. Auto-collapse below 1000 px lives in a separate transient `autoCollapsed` field that is **not** written to `settings.json`, so widening the window restores the user's saved preference instead of stranding the sidebar open where it no longer fits | FR-NAV-02, NFR-08 |
| **D-43** | **One constant owns the header colour, shared with the native caption strip.** `SURFACE_HEX`/`TOP_BAR_PX` in `src/shared/config.ts` feed both `--color-surface` and `titleBarOverlay`, so the Windows caption strip cannot drift a shade away from the bar behind it. A CDP screenshot cannot prove this — `Page.captureScreenshot` covers the web contents only and omits the native buttons — so `scripts/window-shot.ps1` captures the real OS window for that claim | FR-NAV-06, NFR-07 |
| **D-44** | **The 3px left accent bar is a COLLAPSED-rail affordance only.** In the expanded rail the tinted pill already marks the active row and a second bar read as clutter; the collapsed tinted square (48x44, rounded) keeps the bar because at 72 px wide the square alone is too weak a signal. Expanded active rows keep tint + white text + shortcut hint | FR-NAV-04 |
| **D-45** | **The sidebar has ONE tooltip, in a portal, and never the native `title` attribute.** The rail had two tooltips: the logo's styled span and the OS box drawn for `title={item.label}` on every row — unstyled, square, ~1 s delayed, which is exactly the mismatch seen in the screenshots. The tooltip is portalled to `<body>` because `overflow-y-auto` on the nav makes the un-declared x axis compute to `auto` (measured: `overflow-x: auto`), which would clip an in-flow tooltip at the rail edge; the logo escaped only because it lives in the header. `RailTooltip` opens on hover and on `:focus-visible` (so a mouse click does not pin it), closes on Escape and on `blur`, clamps to the viewport, and follows the trigger through a `ResizeObserver` because Framer Motion animates the rail without firing a resize event. It is `aria-hidden` because the trigger already carries the accessible name. A badge dot in the rail is too small for a count, so the count moves into the tooltip | FR-NAV-05, FR-NAV-03, NFR-07 |
| **D-46** | **better-sqlite3 needs no native rebuild — it is N-API.** The same prebuilt binary loaded in Node 22 (ABI 127) and in Electron 44 (ABI 149), so the usual `postinstall: electron-builder install-app-deps` was deliberately **not** added: it would force a source rebuild this does not need and would fail on a machine without build tools. `asarUnpack` **is** required, so the packaged app does not read the `.node` from inside the archive. Decided on evidence, not assumption — both ABIs were measured before any build config was written. **RE-VERIFY ON EVERY ELECTRON OR NODE BUMP.** The reasoning only holds because better-sqlite3 13.x ships an N-API (ABI-stable) binary: a module built against a raw V8 / node-addon ABI would break the moment Electron changed its embedded Node, which is exactly the failure `install-app-deps` exists to prevent. After any `electron` or `engines.node` change, re-run the two-step load check before trusting this — open a database under plain Node, then under Electron (`spike/load-test.cjs` and `spike/load-test-electron.cjs` do exactly this) and confirm both print OK. If either throws a `NODE_MODULE_VERSION` mismatch, restore `postinstall: electron-builder install-app-deps` and re-test; do not assume the rebuild is still unnecessary | SYS-05, Stage 8 |
| **D-47** | **The migration runner takes its migration list as an argument.** Hard-coding `MIGRATIONS` inside the runner would mean the upgrade and rollback paths can only be tested by inventing a fake v2 the SRS does not define. With the list injected, `db/migrations.test.ts` runs a synthetic two-step upgrade and a deliberately broken step, and asserts the failed step rolled back, the version did not move, and the `VACUUM INTO` copy is a readable database. The runner also creates `schema_version` itself to read the current version, so the v1 statement uses `CREATE TABLE IF NOT EXISTS` — without it **every fresh open fails** with "table schema_version already exists", which is exactly the bug the first run of those tests caught | FR-DATA-11, SYS-05 |
| **D-48** | **`stage-0-done` is NOT re-tagged yet; it waits on two gates, owner-ordered 2026-10-18.** The tag still sits on `f601148` (2026-10-16). It must **not** move to a newer commit until **both** land: (1) the docs cleanup pass (audit items **A2-A4** and **B1-B4**); and (2) the owner's own visual confirmation on the **window caption controls and the 7px black band** (Session 2 OPEN items 2 and 3). Neither can be discharged by an agent: the audit is a human reading pass, and the caption question needs eyes on the real window, because no capture path available here can see the glyphs. When both land, move the **local** tag to that final commit as an **annotated** tag (not lightweight) and log the move as a new decision naming the hash it lands on. Until then the tag records the 2026-10-16 state and must not be read as current. Two notes for the future re-point: the tag is **annotated** — tag object `f601148`, pointing at commit `512764f`, whose message begins **"wip:"**; and the new tag must name the hash it lands on. **Gate (1) was discharged 2026-10-18** by the docs-cleanup commits `bf9390a` (reader mode in code) and `703d8d1` (ROADMAP) plus this STAGES.md pass; **gate (2) — the owner's eyes on the window caption controls and the 7px black band — was discharged by the owner on 2026-10-19** (confirmed on the real window), so both gates are clear and the tag was moved — see **D-50** | process, D-34 |
| **D-49** | **Stage 3 reader scrolling MUST use the bounded decoded-image window (FR-RDR-23) — not the baseline `<img>` path and not `createImageBitmap`.** The valid scroll spike (2026-10-19, `docs/evidence/spike/20261019-110827/`) measured four approaches on the reference laptop at 150 % scaling: the bounded decoded-image window is the **only** approach that holds the frame budget at **all three** tested speeds (200/400/800 px/s → 59.8 / 59.3 / 59.6 fps, p95 ~17 ms, heap flat); the baseline and the `content-visibility` + `decoding="async"` variant pass at 200 and at the slider default max (400) but collapse at the **Fast 800** preset (24.1 / 38.9 fps, p95 250 ms for the baseline); and the `createImageBitmap` resize variant is **broken at reading speed** (4 fps, p95 250 ms at 200 px/s, 100 % of frames over 20 ms). 800 px/s is a **shipped preset** per FR-RDR-11 (Normal 400 / Fast 800 / Turbo 1200), not a stress test, so an approach that fails there cannot back the reader. The reader therefore implements the windowed decode/release policy: decoded images exist only for pages inside a window around the viewport, preload the next 3 pages (configurable 1..6) plus the first pages of the next chapter, release everything outside the window. Still unmeasured: the **Turbo 1200** preset (mode 4 is the only candidate with headroom left at 800) | FR-RDR-23, FR-RDR-11, NFR-02, Stage 3 |
| **D-50** | **`stage-0-done` was re-pointed on 2026-10-19, once both D-48 gates were clear.** The previous annotated tag object `f601148` pointed at commit `512764f` (2026-10-16, message begins `wip:`). The tag is now annotated object **`b0043a1`** pointing at commit **`eefc6bc`** ("docs(stages): scroll-spike gate run VALID and PASSED — Stage 3 entry gate discharged, D-49 recorded"), the last content commit of the cleanup pass, whose parents carry the sidebar revision, the Stage 1b settings/storage work and the docs cleanup. Both D-48 gates are discharged: the docs cleanup by `bf9390a` (reader `mode` in code) + `703d8d1` (ROADMAP) + `b66780b` + `5d64a9f`, and the owner's visual confirmation of the **window caption controls and the 7px black band** on 2026-10-19. The tag is **local only** — there is no remote and nothing was pushed. The Stage 3 entry gate (scroll spike) is a **separate** gate (D-34) and passed the same day (D-49); it never depended on this tag. Docs bookkeeping for this move lands in the commit **after** the tagged one, so `HEAD` sits one commit ahead of the tag — deliberate: the tag names the last commit that carries work, not the row that records the move | process, D-48, D-34 |
| **D-51** | **The app's *display* name is `YomuVerse`, but the package `name` stays `yomuverse` so userData stays `%APPDATA%\yomuverse`.** `package.json` deliberately has **no** `productName`: Electron resolves `app.getPath('userData')` from `productName ?? name`, so adding `productName: "YomuVerse"` would silently move the Data folder to `%APPDATA%\YomuVerse` and strand `settings.json` and `yomuverse.db` behind it — the original item 3 in the polish list actually asked for that folder, and the safer end state was chosen instead. The window title comes from `APP_NAME` in `src/shared/config.ts`. Verified 2026-10-19 in the built app: it writes `settings.json` + `yomuverse.db` into `%APPDATA%\yomuverse` and titles the window "YomuVerse". If packaging (Stage 8) needs a human-readable product name for the installer, set it in the electron-builder config without letting it change `app.getPath('userData')`, or ship a migration first (FR-DATA-03 moves the folder deliberately, on the user's say-so) | FR-NAV-01, SYS-10, FR-DATA-03, Stage 8 |
| **D-52** | **The engine client's retry policy is transport-only, and the stale-source mapping is scoped to the operations where a stale id is actually possible.** One retry, and only for connection refused, timeout or 5xx; a 200 carrying `errors[]` is **never** retried, because a validation error fails identically on every attempt and retrying only delays the error the user needs to see. The D-22 bare-NPE → `EngineStaleSourceError` mapping is applied only on `fetchSourceManga` and `fetchMangaAndChapters`, so an unrelated NPE elsewhere still surfaces as a `GraphQLError` instead of being mislabelled as "install the extension". The port is **injected**, never hard-coded outside `src/shared/config.ts`, and the tests assert it appears in the request URL and nowhere else in the headers, method or body — a second injection site is exactly the kind of drift that later leaks past the loopback origin the CSP allows. Shapes follow `engine-api-notes` §5.5 rather than intuition: `filters` is a LIST of `FilterChange`, `mangas`/`chapters` are plain lists not Relay connections, and chapter pages are engine-relative paths resolved against the same loopback origin (SYS-06a). **Not yet verified against the engine's real schema** — see the change row | SYS-02, FR-BRW-08, D-22, Stage 1b |
| **D-53** | **Auto-scroll is ON HOLD by owner decision, 2026-10-19 — manual reading ships first.** Everything automatic is held: FR-RDR-10, 11, 12, 13, 14, 15 and 34, and the Turbo 1200 preset. The reason is sequencing, not doubt about the code: the reader had no screen at all, and the visible product matters more than the automatic path. The four engine modules — `speed.ts`, `autoScroll.ts`, `pageWindow.ts`, `autoScrollState.ts` (37 tests) — stay committed and **unwired**; no play/pause control, no speed slider and no Space handler ship in the reader while this holds, and wiring them later is **additive**, so nothing here is rework. Turbo 1200 stays parked and unmeasured — at 0.6 s per screen it is not a reading speed and it was never part of the gate. **This is a held slice of Stage 3, not a move to another stage**: FR-RDR-10..15 and 34 keep their home here. Re-entry condition: manual reading accepted on a real chapter, and the window policy measured across a 100+ page chapter. **Owner decision 2026-11-03:** the hold is **lifted for item P (Auto-scroll) only**, effective once that same re-entry condition is met — it is **not marked lifted yet**; Turbo 1200 stays held | FR-RDR-10..15, FR-RDR-34, NFR-02, Stage 3 |
| **D-54** | **The shell is pinned at 1× zoom; reader zoom happens inside the page, never on the shell.** The window is frameless (`titleBarStyle: 'hidden'`) with a native `titleBarOverlay`, so the caption buttons are drawn by **Windows in device pixels** and do not scale with the page, while our own header is 64 CSS px (`TOP_BAR_PX`). Any page zoom therefore slides ─ □ ✕ off the header and leaves an unpainted band (owner's screenshots, 2026-10-19). Two further findings made it worse than it looked: (1) Chromium **persists zoom per origin**, so one Ctrl+- or Ctrl+wheel from an earlier session was restored on *every* later launch — measured on the built app it opened at `devicePixelRatio 1.141` / `innerWidth 1683` instead of `1.5` / `1280`, and **Ctrl+0 was the only thing that fixed it**; (2) `Ctrl+=` appeared dead because Electron's default menu binds Zoom In to `CommandOrControl+Plus`, not `Ctrl+=`. The fix pins the zoom, it does not merely remember to reset it: `setVisualZoomLevelLimits(1,1)` for pinch, re-pin to factor 1 / level 0 on `did-finish-load`, `did-navigate-in-page` and `zoom-changed`, an application menu whose View has **reload / force-reload / devtools but no zoom roles** (the bar is still hidden — `setMenuBarVisibility(false)`), and a renderer guard that cancels Ctrl+wheel. Verified after the fix: `1.5 / 1280` held through `Ctrl+Shift+=`, `Ctrl+=`, `Ctrl+-`, `Ctrl+0` and a full reload. This is what frees `Ctrl+= / - / Ctrl+0` for the reader, which is exactly the scope the SRS shortcut table gives them. If a whole-app UI scale is ever wanted it is a **Stage 7** setting, not page zoom | FR-NAV-09, FR-RDR-04, SRS 9, Stage 0 shell |
| **D-55** | **Three engine invariants are enforced by construction, because each failed silently when only the code was read.** (1) `server.conf` keys are `server.*`-qualified: bare `ip`/`authMode` are ignored and the engine rewrites `0.0.0.0` / `NONE` on the next boot. (2) The file only ever holds `throwawayCredentials()`; `launchCredentials()` live in memory and on the `-D` argv only — writing the real pair there made the on-disk copy authenticate (measured 200). (3) `stop()` must kill a process that finishes spawning after it began: `attemptOnce` re-checks `stopping` after `spawnEngine`, and `stop()` awaits the in-flight loop. The observed failure was a JVM listening on `127.0.0.1:58976` with no app behind it. Each invariant is asserted against a real engine (integration test) or deterministically in unit tests. | SYS-02, SYS-04, D-15, Stage 1a |
| **D-56** | **The reader bar is the shell's bar: the same 64 px height and 160 px caption reserve, and every control carries an explicit hover / pressed / selected state.** The reader had been using a 56 px bar, so 8 px of the OS caption strip sat unpainted above the controls; it now uses `TOP_BAR_PX` and the shell's `pr-40`, and the live counter is positioned on the **bar's** centre (not in flex flow), so it does not drift when the title truncates or the active fit pill changes width. Measured on the built app at 150 % and 100 %, with 1366x768 and 1920x1080 requests (at 150 % the 1366 request is below the 1100x700 logical minimum, so it clamps — the transcripts record actual sizes): `barH 64` in all four cells, counter centre delta < 0.001 px at `1 / 24` and `24 / 24`, `elementFromPoint` over the reserve returns `HEADER` at all three probes, and the native Minimize rectangle is unchanged before/after scrolling. Controls: the back arrow is a 36 px `rounded-md` icon button using the sidebar's recipe instead of a bare glyph; Width / Height / 1:1 are `rounded-pill` buttons with `hover-tint`, `active:scale-95` + `active-tint`, and the selected mode uses the sidebar's filled `nav-active` + white text; − and + are individual 28 px boxed buttons with the same states, and the zoom label is a matching subtle box. **1:1 keeps the fit-group treatment unchanged** (the owner withdrew the separate request for it). Real OS clicks prove the bar still receives input inside a drag region: + steps 100→125 %, − returns to 100 %, Height reselects (page height = viewport), and a press-and-cancel on back leaves the route at `#/read/7`. Evidence `docs/evidence/reader/20261020-071319/` (bar geometry, pre-restyle) and `docs/evidence/reader/20261020-080103/` (states, both scalings). | FR-RDR-01, FR-RDR-04, D-43, D-54, Stage 3 |
| **D-57** | **The repo reconcile only ADDS; it never removes.** Removing a store in the engine also removes the extensions that came from it, and until the Extensions screen can show that consequence (Stage 2) a launch must not decide it for the user — so `removeExtensionStore` lives in the client for that screen, not for the reconciler. `settings.json` owns the list, the engine's copy is a cache, and every configured store the engine is missing is added back on each launch. Validation follows FR-EXT-04a (HTTPS, a well-formed URL, a non-empty path): a bad URL is reported and skipped, one bad URL never blocks the others, and a failed settings read leaves the engine running — reconciliation is cache repair, never a readiness condition | SYS-11, SYS-12, D-02, FR-EXT-04a, Stage 1a |
| **D-58** | **One app, one engine: the single-instance lock is taken before `whenReady`.** A second launch on Windows opened a second window *and* started a second JVM against the same Data folder; the engine refuses that with exit code 8 (its database is already open), so the duplicate window sat on the failure screen while the first instance was fine. Requesting the lock at module scope — before `whenReady` — means the duplicate quits without creating a window, starting an engine or opening the app database. The first instance raises the window it already has and logs the focus the OS actually granted (`focused=true visible=true`), not the one it asked for. A Chromium caveat, measured: the duplicate still initialises its own profile cache (and its own `--remote-debugging-port`) before the app code runs — that is Chromium, not the app, and it is why the claim is about windows, engines and the app database, not about the profile | SYS-04, SYS-08, Stage 1a |
| **D-59** | **`addExtensionStore` fetches the index inside the mutation, so it needs its own timeout — and `index.min.json` is a deprecation stub, not an index.** A bare `curl` of the same index took **12.4 s** on the reference connection, so the client-wide 15 s read budget turned a slow network into a false "bad repo" verdict; the operation now carries a **120 s** budget of its own (`Operation.timeoutMs`) while reads keep 15 s. The stub: `…/keiyoushi/extensions/repo/index.min.json` answers `200` with **765 bytes** of placeholder entries ("Outdated App", "Update to Mihon"), the engine accepts the mutation and then **never lists the store** — the live path is `…/repo/index.pb` (111 KB). Both facts cost a failed live run to learn, and both are now asserted in the notes and in the real-jar test | SYS-11, SYS-12, FR-EXT-04a, Stage 1a |
| **D-60** | **Native caption clearance is only proven by a DPI-aware OS-level capture, on every screen that has a top bar.** A CDP `Page.captureScreenshot` stops at the web contents, so it can never show the Windows overlay buttons; `PrintWindow` does not composite them either. Worse, PowerShell starts DPI-unaware, so on the 150 % reference display `GetWindowRect` reported a virtualised **1295x727** for a **1920x1080** window and every early screenshot was silently cropped at the right edge — including the native buttons the shot existed to prove. `scripts/window-shot.ps1` now calls `SetProcessDpiAwareness(2)` before measuring (full captures are **1942x1091**), raises the window with the AttachThreadInput/Alt-tap sequence, verifies `GetForegroundWindow` and refuses to save the wrong window. Required set: wizard steps 2-5, Storage, Library, Settings, Reader. With the whole window visible, the wizard's transparent bar also showed the overlay's solid fill only behind the buttons, so the wizard bar is now `bg-surface` like every other bar. Evidence `docs/evidence/setup/20261022-110938-caption-repos/`; caption and header sampled `#0B1533` at y=2..61 on all nine screens | D-43, D-54, SYS-10, Stage 1c |
| **D-61** | **A screen's layout choice is a setting, not component state — and the map is written whole.** Every screen unmounts on navigation, so `useState` forgets list/grid, sort, tab and the selected source the moment the user opens another screen; the Extensions tab only survived because a module-level variable happened to stay loaded, and it died on relaunch. Preferences now live in `settings.json` under `ui.viewPrefs`, keyed by a typed registry (`src/shared/uiPrefs.ts`), read through `useViewPref()` and written through `settings:set`. Two rules matter: **`settings:set` merges at the top level only**, so the whole map is sent on every write (one key would erase the other screens' choices), and **transient input is excluded** — a typed search, a filter form, the page number and the "Show more" count stay in component state, because restoring a stale filter would hide rows the user did not ask to hide. Unknown keys and out-of-range values are dropped individually on load, so one stale key cannot forget the rest. `localStorage` remains forbidden (NFR-08) | FR-UI-04, FR-BRW-01, NFR-08, Stage 2 |
| **D-62** | **Static gates are necessary and not sufficient: end-to-end runs get their own stage before Ship (Stage 7.5).** Three times the full static suite — typecheck, lint, 235+ unit tests, build — was green while the built app was broken: the ESM preload/blank window, the extension catalogue stuck at 0 after adding a repo, and the Extensions grid resetting on navigation. None of those are visible to a unit test, because each is a wiring or real-engine fact. The MVP checkpoint is a manual checklist; Stage 7.5 makes it executable with Playwright's `_electron` driver against the **built** app, the real bundled engine and a **throwaway Data folder** (a test-only `YOMUVERSE_DATA_DIR` override, because a suite that writes into the owner's profile is unsafe to run). `scripts/cdp.mjs` stays the manual debugging path, not the regression gate. Placed as **7.5, not by renumbering**: dozens of decisions, requirements and release notes say "Stage 8" for Ship and for the local `.jar` install (D-23), and renumbering would invalidate them for no gain | NFR-15, FR-UI-01, Stage 7.5, Stage 8 |
| **D-63** | **Reader and app-wide additions are specified now and built later in the stated order.** 2026-11-03, docs only — no code. The reader gains FR-RDR-35…48 (per-title mode memory, settings persistence, resume + four-state Details Read button, controls visibility with **Top bar: Always visible** as the normal-window default and session auto-hide in fullscreen/focus, scrubber, keep-awake, resize anchoring, smart default mode, click zones, max page width, loading states) and the app gains FR-UI-05…08, FR-LIB-12…14, FR-BRW-09, FR-DET-10…11, FR-UPD-09, FR-STAT-06, FR-CMD-03, FR-NAV-13…14, FR-SET-08…09 and FR-DATA-13. Build order, acceptance boxes and the drawer layout live in `STAGES.md`; the same IDs and planned additions are mirrored in `ROADMAP.md`. **The smart-default view mode is a labelled heuristic, never a silent guess**, and the user's saved choice always wins. **Undo toast is the default pattern for reversible actions**; a confirmation dialog is reserved for actions that lose data permanently. Fit/zoom stay **global** for v1 (FR-RDR-30's per-manga fit/zoom is deliberately not built yet); only the view mode is per title. Tensions left on record, not silently resolved: FR-RDR-06a says brightness 20–100 % while this plan says 30–100 %; FR-RDR-24 marks a chapter read at 95 % scrolled while this plan marks it at the last page; FR-RDR-03's double-page spreads move to after submission | FR-RDR-35…48, FR-UI-05…08, FR-LIB-12…14, FR-BRW-09, FR-DET-10…11, FR-UPD-09, FR-STAT-06, FR-CMD-03, FR-NAV-13…14, FR-SET-08…09, FR-DATA-13, Stages 3/4/6/7 |
| **D-64** | **Autoplay is vertical-only continuous auto-scroll; the timed page flip is deferred.** 2026-11-03, docs only — no code. The owner reverses the 2026-10-26 plan: "Autoplay (paged modes only)" — the timed page turn — is **removed from v1 and moved to LATER**, and its interval setting and drawer entry go with it. What ships is **Auto-scroll**, the continuous px/s FR-RDR-10..15/34 behaviour, in **the two vertical strip modes only**: Space starts/pauses, Up/Down change speed, a 1–10 slider appears only there, wheel/drag/key/blur pause it, a stalled next page pauses and resumes by itself (FR-RDR-34), it stops at the chapter end with the "Next: Ch N" card and never switches chapters, and the top bar/scrubber hide while it runs. The slider is capped at **Fast 800 px/s** until Turbo 1200 is measured on the reference laptop. Scheduled as **build step 2.5**. **D-53's hold is lifted for this item only**, effective once its own re-entry condition is met (manual reading accepted on a real chapter, window policy measured across a 100+ page chapter) — it is **not marked lifted yet**. The same decision records the Details read-button rules (FR-RDR-49): chapter-number order regardless of the Oldest/Newest toggle, Ch 0 and decimals, title labels when there is no number, gaps skipped with "Read again" only when every chapter is read, nearest-chapter fallback and the source-removed screen, incognito → "Read", keying by source + manga, most-recently-opened wins, new chapters → "Continue Ch N+1", and one shared pure `readButtonState` for Details, the Library continue row and Recent | FR-RDR-10…15, 17, 24/25, 34, 49, FR-DET-03, FR-LIB-12, D-53, Stage 3 |

### Standing checklist: screen top-bar / header changes

Before committing any change to a screen's top bar or header:
- (a) CDP screenshot showing the web content is correct
- (b) OS-level screenshot via `scripts/window-shot.ps1` showing the caption-button zone (minimise / maximise / close) is clear
- (c) update the "Screen inventory — shared component usage" table's `Last OS-screenshot verified` date for that screen

This applies to ALL future header/top-bar work, not just this pass.

## Screen inventory — shared component usage

Every screen with a top bar must render `TopBar` (which renders `WindowBar`, owning the 64 px bar and 160 px caption reserve) or justify a custom primitive below. "Verified" means an OS-level screenshot via `scripts/window-shot.ps1` showing the caption-button zone is clear; screens that are still `PagePlaceholder` have no real header content to verify.

| Screen | Route | Shared primitive | Last OS-screenshot verified |
|---|---|---|---|
| Library | /library | custom — `PagePlaceholder`, no real shell header yet | — unverified |
| Updates | /updates | custom — `PagePlaceholder` | — unverified |
| Recent | /recent | custom — `PagePlaceholder` | — unverified |
| Browse | /browse | `TopBar` → `WindowBar` | — unverified (built, not OS-captured) |
| Downloads | /downloads | custom — `PagePlaceholder` | — unverified |
| Extensions | /extensions | `TopBar` → `WindowBar` | — unverified (built, not OS-captured) |
| Categories | /categories | custom — `PagePlaceholder` | — unverified |
| Statistics | /statistics | custom — `PagePlaceholder` | — unverified |
| Data and storage | /storage | `TopBar` → `WindowBar` | 2026-10-22 (`screen-storage.png`) |
| Settings | /settings | custom — `PagePlaceholder` | — unverified |
| About | /about | custom — `PagePlaceholder` | — unverified |
| Setup — Welcome | wizard step 1 | SetupWizard bar (solid `bg-surface`, shares `SURFACE_HEX` with caption strip — D-43/D-60) | — unverified (step-1 capture is the older cropped shot) |
| Setup — Engine | wizard step 2 | SetupWizard bar (solid `bg-surface`) | 2026-10-22 (`step-2-engine.png`) |
| Setup — Repos | wizard step 3 | SetupWizard bar (solid `bg-surface`) | 2026-10-22 (`step-3-repos.png`) |
| Setup — 18+ | wizard step 4 | SetupWizard bar (solid `bg-surface`) | 2026-10-22 (`step-4-adult.png`) |
| Setup — Ready | wizard step 5 | SetupWizard bar (solid `bg-surface`) | 2026-10-22 (`step-5-ready.png`) |
| Reader | /read/:id | Reader's own bar on `TOP_BAR_PX` + `pr-40` reserve (D-56) | 2026-10-22 (`screen-reader.png`) |
| Dev — components | /dev/components | custom — dev playground | — unverified |
| Dev — scroll spike | /dev/scroll-spike | custom — dev spike harness | — unverified |

---

## Change log

| Version | Date | Notes |
|---|---|---|
| 0.1 | 2026-10-12 | First tracker cut from ROADMAP 0.1 |
| 0.2 | 2026-10-13 | Applied review decisions: engine spike gate, Stage 1 split, Stage 0 perf spike, loopback + auth, repo reconcile, data-folder move to Stage 7, VERIFY tracker, decision log; fixed stale open items |
| 0.2.1 | 2026-10-14 | Renamed `bootstrap.json` → `data-location.json` throughout; D-01…D-12 confirmed applied to SRS/ROADMAP/PRD |
| 0.3 | 2026-10-14 | **Stage 1a engine spike complete** against Suwayomi-Server v2.4.2366. `docs/engine-api-notes.md` written: V-01…V-13 answered, V-06/V-10 marked "API exists, not exercised", V-13 marked "read from source, re-check LICENSE in Stage 8". Measured: cold start 11.4/10.3/11.7 s, 1,433 extensions, 62 sources from one extension, MangaDex install 2.9 s. Pre-work spike boxes ticked with evidence. Added D-13…D-20 and applied six SRS corrections (see SRS v0.3 row) |
| 0.4 | 2026-10-14 | **fetchSourceManga NPE investigated and resolved.** Root cause: **ours, not the engine's** — `SourceMutation.kt:264` is `GetSource.getSourceOrNull(sourceId)!!`, and the store list had been wiped by an earlier cold-start run, so the extension was never installed and the source id was stale. Proven by one-setting-at-a-time isolation (`-Xmx`, `kcefEnabled`, webUI, `authMode` all irrelevant; installing the extension was decisive). Browse now verified on POPULAR/LATEST/SEARCH. **V-10 closed and the SRS was wrong**: the engine needs a **`.jar`, not a `.apk`** (`.apk` → `java.lang.VerifyError`); install verified at 1.1 s. **V-13 still open** for Stage 8. Added **D-21** (`.jar` not `.apk`) and **D-22** (treat a bare NPE as a stale source id). New **FR-EXT-11**. Heap test run at 1024/768/512 MB. **No engine version pin required.** Remaining open: V-06, V-13, long-chapter heap, unexplained engine death, `logo-full.png` |
| 0.5 | 2026-10-14 | **Plan v0.5, from the engine investigation.** Added **D-23…D-29** and four new requirements: **FR-BRW-08** (source-availability guard), **FR-LIB-11** (missing-extension badge), **SYS-14** (engine pinned to v2.4.2366 with SHA256 verification; upgrades deliberate), **SYS-06a** (exact CSP — `img-src`/`connect-src` limited to `'self'` + `http://127.0.0.1:<port>`). **FR-EXT-09 demoted to P2** and rewritten `.jar`-only. **SYS-09** now requires exit code + last 50 engine log lines on an unexpected exit. **FR-UPD-07** notes the engine keeps running when closing to tray. Stage 0 is unblocked |
| 0.6 | 2026-10-16 | **Stage 0 runtime fixes; the blank window explained.** Electron was finally installed and the app launched for the first time — which immediately exposed three defects that build, typecheck and lint cannot see: an **ESM preload** in a sandboxed renderer (so `window.api` was silently absent), a **duplicate `__dirname`** declaration (fatal `SyntaxError`; no window ever opened), and — the actual cause of the blank window — **our own `script-src 'self'` CSP** blocking Vite's inline Fast Refresh preamble, which made every JSX module throw *"can't detect preamble"*. The **"plugin-react 6.1.2 Oxc rewrite" hypothesis is refuted**: downgrading to 5.2.0 did not fix it, the CSP change did. Added **D-30…D-33** and a dev-vs-production CSP split in `src/main/csp.ts` with unit tests. Verified over CDP in **both** dev and the built app: `#root` renders, the sidebar is visible, `window.api` exposes all five channels, and the console is clean. Screenshots in `docs/evidence/` |
| 0.7 | 2026-10-16 | **Stage 0 shell verified at runtime; scroll-spike bar pre-registered.** Tick boxes 1–2 on CDP evidence (dev + built app): window title/logo/sidebar, toggle button and Ctrl+B, 11 collapsed tooltips, persistence across restart. Fixed the `/dev/components` stale-timeout defect found during verification. **Pass bar pre-registered and committed before any measurement**, then amended (still pre-measurement) for the real 150% display scaling, the per-speed rAF gate, and AC/battery recording. Previous spike table marked SUPERSEDED |
| 0.8 | 2026-10-16 | **Reader additions (owner wording, docs only) + tracker restructure. D-34: the scroll spike gates Stage 3, NOT the Stage 0 tag.** SRS v0.6: new FR-RDR-07/33/34, amended FR-RDR-10/11/18/30, FR-RDR-06 split into 06a/06b, `reader_prefs.mode` widened. ROADMAP v0.4: Stage 3 carries the additions. Spike boxes moved from Stage 0 "Done when" to the new "Stage 3 entry gate". Polish session OPEN list added (3 CSP/name follow-ups + sidebar proportions, taskbar usable area, dark thin scrollbar — not worked this session) |
| 0.9 | 2026-10-17 | **Stage 1b started: settings data layer + engine sidecar policy.** `Settings` moved to `@shared/settings`; new `src/main/data/{settings,dataLocation,service}.ts` give a validated, atomic `settings.json` with a corrupt-file backup and honour `data-location.json`; `settings:get`/`settings:set` now use it (the Stage 0 stub repo is gone), verified live in the built app (healed stub → 17-key schema on disk, round-trip + revert). New `src/main/engine/{sidecar,killTree}.ts`: readiness timeout (D-19), auto-restart, `failed` after 3 restarts, whole-tree kill (D-14). 38 tests pass; lint + typecheck + build clean. Scroll-spike runner fixed: battery detection now uses `PowerOnline` (UNKNOWN refuses instead of passing as AC), and every mode is judged at 200 px/s (B/C/D previously never escalated to 400/800). The owner's 2026-10-16 spike run recorded as **NON-VALID (battery)** — the gate stays open. SQLite deferred so a native install does not disturb the concurrently-running polish session |
| 0.10 | 2026-10-17 | **Sidebar revision + Phase 1 polish closed out. D-36...D-45 recorded.** Nav colours moved off solid cyan to tokens (white on the old accent measured 2.57:1; the tint is 13.36:1). Collapsed rail: the logo mark became the expand control and the stacked toggle was removed. First launch opens expanded, and the narrow-window collapse no longer overwrites the saved preference. The 3px accent bar is collapsed-only. **The rail had two tooltip styles** (the logo's styled span versus the OS box drawn by `title=` on every row), now replaced by one portalled `RailTooltip`; the clipping risk was confirmed rather than assumed (`overflow-y-auto` makes the nav's x axis compute to `auto`). CSP tightened to `style-src 'self'` with the injected shimmer keyframes removed; window clamped to the work area; header and native caption strip tied to one constant. Header title descender clipping fixed. Two capture defects found and fixed. An inverted toggle selector was writing every screenshot under the wrong state; and the real cause of the mismatched geometry was **not** measurement lag: the occluded window left the renderer `hidden`, so rAF was throttled and Framer Motion's width animation froze half-applied (React committed the new DOM while the rail kept its old inline width). That cost several wrong conclusions before it was traced; the harness now emulates a foreground page instead of retrying harder. Evidence in `docs/evidence/polish/`. **Still open: the scroll spike needs AC power** |
| 0.11 | 2026-10-18 | **Stage 1b storage: SQLite with a migration runner (`daeb259`).** `yomuverse.db` opens in WAL mode in the resolved Data folder and migrates before the window appears; SRS 5.3 schema verbatim; each step transactional with a `VACUUM INTO` pre-migration copy kept on failure (FR-DATA-11). Verified live in the built app (`[main] sqlite ready ... schema v1`) and re-read from outside it by `scripts/storage-proof.mjs`: WAL, schema v1, three indexes, SQLite 3.53.4. Added **D-46** (no native rebuild needed - the same N-API binary loaded in Node 22 ABI 127 and Electron 44 ABI 149, so no `postinstall: install-app-deps`; `asarUnpack` still required) and **D-47** (the runner takes its migration list as an argument, so upgrade and rollback are testable without inventing a v2). Two bugs were caught by the new tests: every fresh open failed because the runner and the v1 migration both created `schema_version`, and WAL left the temp file locked during cleanup. 15 new tests, 58 total. The rotating-log box was stale and is now ticked (`0947f6a`). **Still open: the scroll spike needs AC power; window caption controls unverified** |
| 0.12 | 2026-10-18 | **Doc-audit corrections — A1–A4, B1–B4 — plus a version-row repair.** **A1 (code, `bf9390a`):** `src/shared/settings.ts` now accepts the `horizontal` reader mode the SRS defines (FR-RDR-07/FR-RDR-30); `validateSettings` had been silently coercing a persisted `horizontal` back to `webtoon`. Added the first unit tests for v1 schema validation. **A2:** Stage 2 no longer lists FR-EXT-09 as `.apk`/P1 — it is `.jar`-only, P2, Stage 8 (D-21/D-23); its done-when no longer mentions `.apk`, and D-04 is marked superseded. **A3/A4 (`703d8d1`):** ROADMAP no longer describes a throwaway git-ignored `spike/` page, no longer restates spike numbers, and points here for the pre-registered bar and every run; its "example" pass bar is gone. **B1:** the stale `scripts/cdp.mjs spike-run` reference is now `npm run spike` (`scripts/spike-runner.mjs`). **B2:** the "two runs died at ~t=120 s" text now records the D-35 resolution — external window closure caused by the harness's own intrusive watchdog. **B3:** route count corrected 14 → 17. **B4:** "bootstrap" wording replaced by "data-location pointer" (2 spots here, 2 in ROADMAP). Also refreshed the Status board (Stage 0 done; 1a/1b in progress) and the Stage 0 note about `settings.json`. **Repair:** the 0.8 row had been lost when 0.9 was appended (`444d65d` overwrote it) — restored verbatim from git. **This discharges gate (1) of D-48; `stage-0-done` is deliberately still NOT moved** |
| 0.13 | 2026-10-19 | **Scroll-spike gate run: VALID and PASSED — the Stage 3 entry gate is discharged. D-49 recorded.** The owner ran the one-command harness on **AC** (owner-typed YES for Best performance + screen/sleep never; the harness cannot read the Windows power mode, so the AC claim is owner-attested), built app, reference laptop at **150 % scaling**, `1920x1080 @ 60 Hz`: 10 cells, **0 hidden frames and 0 `render-process-gone` in every cell**, heap growth 0 % everywhere. **Gate cell mode A baseline @ 200 px/s PASSED the pre-registered bar** (59.5 fps, p95 17 ms, 0.5 % of frames over 20 ms). The **bounded decoded-image window (FR-RDR-23) passed at all three speeds** (59.8 / 59.3 / 59.6 fps at 200/400/800); baseline and `content-visibility` passed 200/400 but **failed 800** (24.1 / 38.9 fps); the `createImageBitmap` variant **failed at reading speed** (4 fps at 200 px/s) and was skipped at 400/800 by the escalation rule. **D-49** therefore makes the windowed decode/release policy mandatory for the reader. **Turbo 1200 remains unmeasured** (open follow-up). **D-48 gate (2) was confirmed by the owner on the real window**, so the `stage-0-done` tag was moved to the docs-cleanup commit — logged as **D-50** |
| 0.14 | 2026-10-19 | **Polish follow-ups 1 and 2 closed — the CSP audit now has evidence and a regression guard.** The four `style-src` violations in the built app were one injected `<style>` block carrying `@keyframes shimmer` in `Skeleton.tsx`, already replaced by a Tailwind token (D-38); a fresh capture of the **built** app shows the enforced policy `style-src 'self'; style-src-attr 'unsafe-inline'`, the engine origin in `img-src`/`connect-src` only, and **zero** console/security entries on a real load. Added a **negative control** so "zero" is provable: `scripts/cdp.mjs csp-probe` injects one of each kind and reports that a `<style>` element is refused (`Applying inline style violates … 'style-src 'self''`) while an inline `style=""` attribute applies. Evidence in `docs/evidence/csp/20261019-114701/`. New `csp.test.ts` guards: the engine origin must be a **parameter** (a different origin must change the policy), it may appear **only** in `connect-src` and `img-src`, and exactly twice in a build. The stale Stage 0 note claiming production allows `style-src 'unsafe-inline'` for Tailwind was corrected. Item 3 (`productName`/userData) confirmed already correct — the running app resolves userData to `%APPDATA%\yomuverse` and titles the window "YomuVerse" |
| 0.15 | 2026-10-19 | **Turbo 1200 harness support (the last open spike follow-up).** `ScrollSpike.tsx` now offers `1200` px/s and the UI escalation is **tiered** — each speed must be earned by a pass at the one below it (200 → 400 → 800 → 1200), matching the runner instead of letting a single 200 pass unlock everything. New `npm run spike -- --turbo` runs exactly one **non-gating** cell: mode 4 (bounded decoded-image window) at 1200 px/s, with the usual AC preflight, rAF gate, per-cell JSON and summary; the normal run is unchanged and never escalates to 1200. Wiring verified in the built app over CDP: a 3 s cell recorded `mode 4 / speed 1200 / 60 fps / 181 frames / p95 17.1 ms` (verdict `N/A` in-page by design — only mode A @ 200 is scored there; the runner scores every cell against the bar). **The 1200 number itself is still unmeasured: it needs one owner run on AC** |
| 0.16 | 2026-10-19 | **Stage 3 started: the scroll engine math (FR-RDR-11/12/18).** Two pure modules with 17 tests, no UI yet. `src/shared/reader/speed.ts`: the 1..10 slider maps **exponentially** between 30 and 400 px/s (position 1 = 30, 10 = 400, default position 4 = 71.1 px/s), the Normal/Fast/Turbo presets move **only** the top end so "Fast" never makes slow reading fast, and bad values from disk are clamped instead of thrown. `src/shared/reader/autoScroll.ts`: rAF delta-time distance (60 Hz and 144 Hz move the same distance — asserted), **sub-pixel preserved** (30 px/s at 60 Hz is a steady 0.5 px per frame instead of 0-1-0-1), a frame longer than 100 ms is treated as a stall rather than a 4,000 px teleport, `reverse` mirrors for RTL, and each axis maps to its own scroll property. All gates green: 81 tests (11 files), typecheck, lint, build |
| 0.17 | 2026-10-19 | **Stage 3: the decoded-image window policy (FR-RDR-23, D-49) — the rule the spike proved necessary, now nailed down in code.** `src/shared/reader/pageWindow.ts` plans, for any scroll position, `visible` (pages intersecting the viewport), `keep` (visible + one behind + the preload ahead), `preload` (ahead of the visible range only) and `release` (decoded pages that fell outside the window). Preload is clamped to the SRS's 1..6, the plan is idempotent (applying it and re-planning releases nothing further), it keeps the nearest page when the viewport sits in a paged-mode gap instead of releasing what is on screen, and it never asks for a page before the first or past the last. 10 tests; 117 total across 13 files. Typecheck, lint and build clean |
| 0.18 | 2026-10-19 | **Stage 3: the auto-scroll pause lifecycle (FR-RDR-14/34) as pure state.** `src/shared/reader/autoScrollState.ts` models pauses as a **set of independent causes** — `wheel`, `drag`, `key`, `blur`, `stalled`, `end` — because the real cases overlap: a wheel turn while the window is blurred, or the next page missing while the user is reading. Clearing one cause must not restart the scroll while another still holds, while **Space** is an explicit request and clears them all. The `stalled` cause is the FR-RDR-34 behaviour: auto-scroll pauses when the next page is not loaded and **resumes by itself** when it arrives, with no key press. End of chapter stops without leaving a stale cause behind. 11 tests; 128 total across 14 files. Typecheck, lint and build clean |
| 0.17 | 2026-10-19 | **Stage 1b: typed GraphQL engine client (`69d6445`).** `src/main/engine/client.ts` + 26 tests against a stubbed fetch. `POST http://127.0.0.1:<port>/api/graphql` with the port **injected** (`ENGINE_DEV_PORT` remains the only hard-coded port). Operations: ping (`aboutServer`, doubles as the sidecar readiness probe), sources, `fetchSourceManga` POPULAR/LATEST/SEARCH, `manga_key` resolution via `MangaFilterInput equalTo` (V-11), `fetchMangaAndChapters` by engine numeric id, `fetchChapterPages` with engine-relative paths resolved against the loopback origin. **D-52** records the retry policy (one retry, transport failures only — never a 200 with `errors[]`) and why the D-22 stale-source mapping is scoped to the two operations where a stale id is possible. Tests prove: success per operation, `errors[]` payload, 401/404 not retried vs 500 retried, timeout, network-then-success, give-up-after-one-retry, no-retry on GraphQL errors, the stale-source mapping plus two negative cases, auth header presence/absence, and that the port appears in the request URL and nowhere else in headers/method/body. Suite: **107 tests across 12 files**, typecheck, lint and build all clean. **NOT verified: the documents against the engine's real schema, and any live round-trip — both need the `.jar` bundle, which does not exist yet.** No wiring was added to `sidecar.ts`/`index.ts`: `probeReady` still has no default implementation, and writing one now would be dead code until the bundle lands |
| 0.19 | 2026-10-19 | **Stage 3: the reader screen is live at `/read/:id` — manual reading, windowed decode, auto-scroll held (D-53).** `features/reader/fixtures.ts` renders 24 manga pages from 3 base encodings, each page its own byte-unique JPEG blob (trailer after the EOI marker) so every page costs a real decode and the release path is exercised; the first pass was drowned in full-strength grain and now uses low-alpha grain on light paper. `features/reader/Reader.tsx` replaces the Stage 0 placeholder: a full-window vertical column (FR-NAV-06 hides the sidebar), computed page offsets instead of per-page measurement, `planPageWindow` on an rAF-throttled scroll, a page counter, Esc to leave and an end-of-chapter footer. Measured in the built app (`docs/evidence/reader/20261019-133228/`): 32,121 px tall at the original 880 px column, mounted **1–4** at the top, **4–9** at 6,000 px, **23–24** at the end, counter `1 / 24` → `24 / 24`, zero console messages, CSP unchanged. A stale scroll offset restored by Chromium made the reader open ~1,000 px in; it now opens at the top until FR-RDR-25 resume replaces that. No new test modules — the suite stays at 128 |
| 0.20 | 2026-10-19 | **D-54: the title-bar/zoom defect is fixed — the shell is pinned at 1×.** The owner reported ─ □ ✕ drifting off the header with black bands when zooming, and `Ctrl+=` doing nothing until `Ctrl+0`. Root cause, measured on the built app: Chromium **persists zoom per origin**, so the app *launched* at `devicePixelRatio 1.141` / `innerWidth 1683` instead of `1.5` / `1280`, and our 64 px header no longer matched the 64 DIP `titleBarOverlay` that Windows draws in device pixels. `Ctrl+=` was dead because the default menu binds Zoom In to `CommandOrControl+Plus`. `src/main/index.ts` now pins zoom (visual limits 1..1, re-pin on load / in-page nav / `zoom-changed`) and installs a menu with no zoom roles; `src/renderer/src/main.tsx` cancels Ctrl+wheel. Verified: 1.5 / 1280 held through `Ctrl+Shift+=`, `Ctrl+=`, `Ctrl+-`, `Ctrl+0` and a reload, and the reader still opens at the top with its window intact. This clears the way for FR-RDR-04 reader zoom. Evidence in `docs/evidence/zoom/20261019-131923/` |
| 0.21 | 2026-10-20 | **Stage 3: fit modes and reader zoom (FR-RDR-04), with the reading position preserved.** `src/shared/reader/fit.ts` holds the geometry — fit width / height / original plus a 50–200 % zoom on top of the fit — so paged and horizontal mode can reuse it. Fit width fills the reader (1270 px at the reference window), fit height makes one page exactly the viewport (480 x 720), and original is 1 CSS px per image px (1000 px) whatever the 150 % display scaling. `Ctrl+=` / `Ctrl+-` / `Ctrl+wheel` step through presets, `Ctrl+0` resets to **fit width + 100 %** as FR-RDR-04 words it, and the same controls sit in the top bar. A layout change never moves the reader: the page under the top edge and the fraction scrolled into it are captured and restored against the new geometry — measured, 6000 px (12.0 % into page 4) → 2303 px at fit height, still 12.0 % into page 4, counter `4 / 24` throughout, and switching at the top keeps `scrollTop` 0. Pages now butt together (FR-RDR-01 default gap 0). Evidence `docs/evidence/reader/20261020-065251/`. Pinch zoom is **not** wired: the shell pins visual zoom (D-54), so it needs a page-level gesture handler. Fit and zoom are not persisted yet (the `reader_prefs` columns exist for FR-RDR-30) |
| 0.22 | 2026-10-20 | **Stage 1a wiring: the real engine now runs inside the app.** `scripts/fetch-engine.mjs` pins and verifies the 174.5 MB jar (gitignored, SHA256 + exact size, `--from` for offline); `engine-config.ts` writes a safe-at-rest `server.conf`; `self-test.ts` proves 401 + loopback and fails closed; `spawn.ts` builds the verified argv; `runtime.ts` composes spawn → authenticated ping → self-test → `aboutServer`. `npm run engine:codegen` generated 363 types from the running jar (schema, types and meta committed; no timestamp, so re-runs do not diff). Lifecycle is wired in `index.ts` (background start so the window paints, status broadcast, `before-quit` tree kill), status is exposed over IPC and shown in the sidebar badge. **The runtime proof found three real defects** — bare config keys being ignored, the launch password written to disk (on-disk credentials returned 200), and an orphan JVM when quitting during an in-flight spawn (observed on `127.0.0.1:58976`) — all fixed with tests (`ccc9881`, `6d44679`, `0b1f0be`). Cold start re-measured honestly: **12.4 s fresh / 11.1 s warm**, so the earlier “~60 s” was a broken PowerShell poller, not NFR-01 risk. Evidence `docs/evidence/engine/20261020-075129/`; handoff `docs/handoff-stage-1a.md`. Still open: repo reconcile, restart error screen, single-instance lock |
| 0.23 | 2026-10-20 | **Stage 3: the reader bar matches the native caption strip, and the toolbar has real hover / pressed / selected states (D-56).** The bar was 56 px while `titleBarOverlay.height` is 64, so 8 px of the OS caption strip sat unpainted above the controls; `Reader.tsx` now uses `TOP_BAR_PX`, the shell's `pr-40` reserve, and an absolutely centred live counter, so the counter stays on the bar's centre when the title truncates or the active fit pill changes width. The back arrow is a 36 px `rounded-md` icon button (the sidebar's recipe) instead of a bare glyph; Width / Height / 1:1 are `rounded-pill` buttons with `hover-tint`, `active:scale-95` + `active-tint` and the sidebar's filled `nav-active` for the selected mode; ΓêÆ and + are individual 28 px boxed buttons with the same states, and the zoom label is a matching subtle box. **1:1 was left in the fit group unchanged** (the owner withdrew the separate request). Verified on the built app at 150 % and 100 % with 1366x768 and 1920x1080 requests (the 150 % 1366 cell clamps to 1100x700; recordings use actual sizes): `barH 64`, counter centre delta < 0.001 px at `1 / 24` and `24 / 24`, all three caption probes return `HEADER`, the native Minimize rect is unchanged before/after scrolling, real clicks step zoom 100ΓåÆ125ΓåÆ100, Height reselects (page height = viewport), and a cancelled back press leaves the route at `#/read/7`. Two DPI-aware, focus-verifying harness scripts (`scripts/reader-bar-check.ps1`, `scripts/reader-toolbar-check.ps1`) capture the OS-level evidence ΓÇö they refuse to save a frame unless the app is the verified foreground window. Evidence `docs/evidence/reader/20261020-071319/` and `docs/evidence/reader/20261020-080103/`. No new test modules ΓÇö the suite stays at 128 |
| 0.24 | 2026-10-20 | **Stage 1a closed: the failure gate, the repo reconcile and the single-instance lock — all three with runtime evidence.** (1) **The engine can now fail in front of the user** (SYS-09, D-27): every unexpected exit publishes the exit code and keeps the **last 50 engine lines** in a bounded, password-scrubbed ring, and a full-screen `role="alert"` gate offers **Retry**, **View logs** and **Open log folder**. Proven by four forced kills of the socket owner: `restarting` three times, then `failed` with `reason=engine exited (code 1)`, **0** autonomous retries, and `Retry` back to ready in **8.4 s**. (2) **The repo list is reconciled from `settings.json` on every launch** (SYS-11/SYS-12, D-02): the real jar deletes a store, the reconcile adds it back, and the second run is a no-op; the built app reports `repos: 2 configured, 1 added, 0 present, 1 failed` and then `0 added, 1 present`. The reconcile **only adds** — removing a store also removes its extensions and no screen can show that yet (D-57). (3) **One app, one engine**: a second launch now exits instead of opening a second window and a second JVM (which the engine refuses with exit code 8), and the first instance raises the window it already has (D-58). Two engine facts cost a live run to learn and are now recorded: `addExtensionStore` **fetches the index inside the mutation** (12.4 s measured, so it carries its own 120 s budget), and `index.min.json` is a **deprecation stub**, not an index (D-59). Evidence `docs/evidence/engine/20261020-122913-failure/`, `…/20261020-130922-reconcile/`, `…/20261020-131736-single-instance/`. Suite: **182 unit tests** + 1 skipped integration test (the real-jar test now also proves the reconcile). **Still held: the reader's auto-scroll (D-53); still untouched: Browse/Extensions/Reader UI, extension downloads and installs** | The bar was 56 px while `titleBarOverlay.height` is 64, so 8 px of the OS caption strip sat unpainted above the controls; `Reader.tsx` now uses `TOP_BAR_PX`, the shell's `pr-40` reserve, and an absolutely centred live counter, so the counter stays on the bar's centre when the title truncates or the active fit pill changes width. The back arrow is a 36 px `rounded-md` icon button (the sidebar's recipe) instead of a bare glyph; Width / Height / 1:1 are `rounded-pill` buttons with `hover-tint`, `active:scale-95` + `active-tint` and the sidebar's filled `nav-active` for the selected mode; − and + are individual 28 px boxed buttons with the same states, and the zoom label is a matching subtle box. **1:1 was left in the fit group unchanged** (the owner withdrew the separate request). Verified on the built app at 150 % and 100 % with 1366x768 and 1920x1080 requests (the 150 % 1366 cell clamps to 1100x700; recordings use actual sizes): `barH 64`, counter centre delta < 0.001 px at `1 / 24` and `24 / 24`, all three caption probes return `HEADER`, the native Minimize rect is unchanged before/after scrolling, real clicks step zoom 100→125→100, Height reselects (page height = viewport), and a cancelled back press leaves the route at `#/read/7`. Two DPI-aware, focus-verifying harness scripts (`scripts/reader-bar-check.ps1`, `scripts/reader-toolbar-check.ps1`) capture the OS-level evidence — they refuse to save a frame unless the app is the verified foreground window. Evidence `docs/evidence/reader/20261020-071319/` and `docs/evidence/reader/20261020-080103/`. No new test modules — the suite stays at 128 |

| 0.25 | 2026-10-22 | **Stage 1 closed: the first-launch wizard, repo selection and the caption strip — with OS-level evidence.** The wizard is five resumable steps (Welcome + both folders, Engine, Repos, 18+, Ready) that keeps its footer on screen at 720p; repo rows carry the owner''s tips, three ''(unverified)'' chips (cursed-manga, Kareadita, Suwayomi), real checkboxes and save-on-Continue, and only the selected URLs reach the engine. A live five-step drill on the built app saved **5 of 6** repos and the engine logged ''5 configured, 5 added, 0 present, 0 failed'' while the deselected cursed repo (HTTP 404 index) stayed out. The caption proof was itself wrong at first: window-shot.ps1 was DPI-unaware and every screenshot was cropped before the native buttons, so it now opts into per-monitor DPI, verifies the foreground window and captures the whole **1942x1091** window; the wizard bar also became g-surface so the overlay strip and the bar match (**D-60**). Captures for steps 2-5 plus Library, Storage, Settings and Reader are in docs/evidence/setup/20261022-110938-caption-repos/. Gates: typecheck, lint, **208 passed + 1 skipped**, build. Commits 5ce2639, 6a4e613, 6d00ea7, 8bbaa39. Stage 1b closes with the installer-retention item moved to Stage 8; Stage 1c closes with install-first-extension moved to Stage 2. |
| 0.26 | 2026-10-23 | **Docs only — Stage 7 gains the three sidebar/window requirements.** FR-NAV-10 (resizable sidebar: 64 px to a ~400-480 px cap, never >~40 % of window width, persisted, double-click resets to 264 px), FR-NAV-11 (narrow-window floating overlay with blurred backdrop, closed by backdrop click or Esc, threshold settled against FR-NAV-04/the built 1000 px auto-collapse from D-42), FR-NAV-12 (lower the 1100x700 minimum for half-screen use at 100 %/150 % scaling, chosen only after testing the whole layout, with overlay mode guaranteed below it). Stage 7's SRS-ID list and Done-when list updated, with an explicit rule that the three are one design and must be implemented together. Nothing implemented |
| 0.27 | 2026-10-23 | **Stage 7.5 added: automated end-to-end verification before Ship (D-62), plus the persisted-view-preference rule (D-61).** The E2E stage drives the **built** app with Playwright's Electron driver against a throwaway Data folder (`YOMUVERSE_DATA_DIR`), from an empty profile through setup → add repo → catalogue without restart → install → browse → read → close → reopen → state on disk. It exists because three live defects passed every static gate, and the Stage 4 MVP checkpoint is manual. FR-UI-04 is new (view preferences persist in `settings.json`; never `localStorage`), FR-DATA-04 now counts installed extensions, NFR-15 gains the E2E level, and Stage 8's release gate requires the suite. Stage 2's status now records the live-verified catalogue fix |
| 0.28 | 2026-11-03 | **Docs only — the reader and app-wide additions are specified now and built in the stated order (D-63).** Stage 3 gains FR-RDR-35…48: per-title view mode memory (FR-RDR-35, with the V-11 `manga_key` dependency called out), reader settings persistence through the existing settings store (36), resume plus the four-state Details Read button (cross-referenced to FR-RDR-24/25 and FR-DET-03), **Controls visibility defaulting to Top bar: Always visible** with session auto-hide in fullscreen/focus (37), page scrubber (38), keep screen awake (39), resize anchoring (40), labelled smart default mode (41), paged click zones (42), max page width (43), SOON drag-to-pan / bookmark ticks / colour filters / page context menu (44–47) and chapter + per-page loading states with reserved heights and the 300 ms / 15 s budget (48). App-wide: designed empty states (FR-UI-05), Undo as the default for reversible actions (FR-UI-06), the `?` shortcut sheet (FR-UI-07), first-run tips (FR-UI-08), Library controls (FR-LIB-12…14), Browse in-library badge (FR-BRW-09), Details add-to-library and chapter tools (FR-DET-10…11), Updates grouped by day (FR-UPD-09), statistics with personality (FR-STAT-06), Ctrl+K actions (FR-CMD-03), window memory and splash (FR-NAV-13…14), UI scale and reduce motion (FR-SET-08…09) and scheduled-backup retention (FR-DATA-13). The same IDs and planned additions are mirrored in ROADMAP Stages 3/4/6/7. **No code was written.** Bookkeeping: duplicate version rows 0.17 (×2) and the merged/malformed 0.23–0.24 pair were reported, not rewritten. Conflicts left on record in D-63: brightness 20 % vs 30 % floor and double-page spreads deferred; the read-at-95 % vs last-page conflict was reconciled in 0.30 |
| 0.29 | 2026-11-03 | **Docs only — owner decisions recorded.** (1) Item C gains nine read-button rules and FR-RDR-49, one shared pure `readButtonState(chapters, progress, incognito)` for Details, the Library continue row and Recent, each rule with an unchecked unit-test acceptance box: chapter-number order (never the Oldest/Newest toggle), Ch 0/decimals and title labels with no id, gap skipping with "Read again" only when every chapter is read, nearest-chapter fallback and the source-removed screen, incognito → "Read", source + manga keying, most-recently-opened wins, new chapters → "Continue Ch N+1". (2) The timed page-turn Autoplay is **removed from v1 and deferred to LATER**, with its drawer entry and interval; **Auto-scroll** — the same FR-RDR-10..15/34 behaviour — is vertical strip modes only, build step 2.5, speed capped at Fast 800 px/s, and **D-53's hold is lifted for this item only once its re-entry condition is met** (D-64). No code was written |
| 0.30 | 2026-11-03 | **Docs only — FR-RDR-17 and FR-RDR-24 reconciled with the deferral and the last-page rule.** FR-RDR-17 keeps its deferral note and now states plainly that paged modes have no automatic page turn in v1; FR-RDR-24 drops the 95 %-scrolled clause, so a chapter is read only when its last page is reached and a partial scroll never counts. ROADMAP build step 7 and the 0.28 conflict note follow the same wording. No new requirements, no renumbering, no code |
| 0.31 | 2026-11-03 | **Reader zoom ceiling is 200 % (FR-RDR-04).** `fit.ts` now tops out at `MAX_ZOOM = 2` and the step list is trimmed to `0.5 … 1.5, 2`; every entry point (the + button, `Ctrl+=`, `Ctrl+wheel`, direct setters) clamps, so a stale 400 % value becomes 200 % instead of throwing, and + disables at the ceiling. Lower steps, `MIN_ZOOM = 0.5`, `Ctrl+0`, the label reset, the wheel throttle and the page+fraction anchor are unchanged. FR-RDR-04 now states 50–200 %, FR-RDR-44 keeps "double-click toggles between fit and 200 %" and notes 200 % is the maximum. One `fit.test.ts` covers the ceiling, the clamp and the walk down to 50 %. No other refactors |
