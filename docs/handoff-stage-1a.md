# Handoff — Stage 1a engine wiring (2026-10-20)

**Stage 1a is closed.** The engine runs inside YomuVerse, survives its own failures in front of the
user, keeps `settings.json` and the engine in step, and a second launch hands over to the first
instead of fighting it. This slice is **engine wiring only**: no extension downloads or installs, and
no Browse / Extensions / Reader UI work.

## What landed

| Commit | What |
| --- | --- |
| `5924fc6` | Pin, fetch and package the bundle (`scripts/fetch-engine.mjs`, `extraResources`) |
| `faaa3c5` | Mechanism: `engine-config.ts`, `self-test.ts`, `spawn.ts`, `runtime.ts` + tests |
| `ab1922e` | 363-type schema generated from the running jar (`npm run engine:codegen`) |
| `ccc9881` | Fix: `server.*`-qualified config keys (bare keys were being ignored) |
| `6d44679` | Fix: the launch password is no longer written to disk (D-15) |
| `0b1f0be` | Fix: kill a JVM that finishes spawning after `stop()` began (SYS-04) |
| `775776d` | Status over IPC + sidebar badge |
| `cffc993` | Lifecycle in `src/main/index.ts` (background start, `before-quit` tree kill) |
| `d6652fd`, `7b26c5e` | **The engine can fail in front of the user** (SYS-09, D-27): exit code + the last 50 engine lines, a full-screen gate with **Retry** / **View logs** / **Open log folder** |
| `1fb195a` | **One app, one engine**: the single-instance lock, taken before `whenReady` (D-58) |
| `43122c2` | **The repo list is reconciled from `settings.json` on every launch** (SYS-11/SYS-12, D-02, D-57) |
| `3489886` | The GraphQL operations the app actually exercises, and what the index formats really are (D-59) |

Evidence:

| Folder | What it proves |
| --- | --- |
| `docs/evidence/engine/20261020-075129/` | the wiring itself: loopback, 401, safe-at-rest config, clean quit |
| `docs/evidence/engine/20261020-122913-failure/` | four forced kills → the error gate, the 50-line log view, `Retry` recovering in 8.4 s |
| `docs/evidence/engine/20261020-130922-reconcile/` | the real jar deletes a store, the reconcile restores it, the second run is a no-op |
| `docs/evidence/engine/20261020-131736-single-instance/` | the duplicate exits with no engine line and no CDP target; one main process, one engine; the next launch finds the store already present |

Tracker: `info/STAGES.md` 0.24, decisions **D-57**, **D-58**, **D-59** (with D-27 and D-55).

## Getting it running

The jar is **not committed** (174.5 MB, `resources/engine/` is gitignored).

```powershell
npm install
npm run engine:fetch        # downloads v2.4.2366, verifies size + SHA256
npm run engine:codegen      # optional: regenerate src/main/engine/generated (starts the jar)
npm run dev                 # or: npm run build; npx electron .
```

`--from <path>` seeds from a jar already on disk (still verified). Re-running the fetch is
idempotent. A mismatch exits non-zero and deletes the download.

Useful environment variables:

| Variable | Effect |
| --- | --- |
| `YOMU_ENGINE_DISABLED=1` | Do not launch the engine (tooling, screenshots) |
| `YOMU_ENGINE_LOG=1` | Echo the engine's own stdout/stderr through `[engine] …` |
| `YOMU_ENGINE_INTEGRATION=1` | Run the real-jar integration test (skipped by default) |
| `YOMU_JAVA=<path>` | Use a specific `java` binary |

## Verifying it

```powershell
npm run typecheck
npm run lint
npm test                                             # 182 passed, 1 skipped
$env:YOMU_ENGINE_INTEGRATION='1'; npx vitest run src/main/engine/engine.integration.test.ts
npm run build
```

The integration test (19.5 s here) asserts, against the real jar: pinned hash → ready within 90 s →
self-test passed → unauthenticated `401` → loopback-only listener → a real
`{ extensions { totalCount } }` query → **the on-disk password is not the launch password and is
rejected** → **the repo reconcile deletes a store, adds it back, and is a no-op the second time** →
after stop the port is free and the socket owner is dead.

In the built app, the sidebar footer shows `Engine v2.4.2366`. Quitting must leave **no**
`java.exe` and no listening port (check after a short settle).

## What is proven (and where)

- Starts in the built app, real `aboutServer` round trip, status badge — `…/20261020-075129/app-status.log`
- Loopback only + `401` unauthenticated — `…/20261020-075129/app-proof-fixed.txt`
- On-disk `server.conf` is safe at rest (`127.0.0.1`, `BASIC_AUTH`, web UI / CEF / tray off) and its
  password is a throwaway that returns `401` — `…/20261020-075129/app-proof-fixed.txt`
- Clean quit, and crash → restart → quit during the restart, leave no JVM or listener —
  `…/20261020-075129/shutdown.txt`, `…/20261020-075129/crash-then-quit.txt`
- **The engine can die without stranding the user**: 4 forced kills → 3 restarts → a full-screen
  `role="alert"` gate with the exit code, the restart count, Retry, View logs and Open log folder;
  0 autonomous retries; `Retry` back to ready in 8.4 s — `…/20261020-122913-failure/`
- **The repo list survives the engine losing it** — `…/20261020-130922-reconcile/`
- **A second launch cannot become a second engine** — `…/20261020-131736-single-instance/`

## Decisions worth knowing

- **D-55**: the three engine invariants are enforced by construction, not by convention.
- **D-27**: an unexpected exit publishes the exit code and keeps the **last 50 engine lines** in a
  bounded ring, scrubbed of the launch password, so the log can be shown as-is.
- **D-57**: the reconcile **only adds**. Removing a store in the engine also removes the extensions
  that came from it, and until the Extensions screen can show that consequence (Stage 2) a launch
  must not decide it.
- **D-58**: the single-instance lock is requested at module scope, before `whenReady`, so the
  duplicate quits without creating a window, starting an engine or opening the app database.
- **D-59**: `addExtensionStore` fetches the index **inside** the mutation — 12.4 s measured on the
  reference connection — so it carries its own 120 s budget while reads keep 15 s. And
  `index.min.json` is a **deprecation stub**, not an index: 200 with 765 bytes of placeholders, and
  the engine then never lists the store. The live path is `…/repo/index.pb` (111 KB).
- **Cold start is 12.4 s fresh / 11.1 s warm.** The earlier “~60 s” was a PowerShell poller bug
  (`-SkipHttpErrorCheck` does not exist on 5.1), so there is no NFR-01 risk. `ENGINE_READY_TIMEOUT_MS`
  is 60 s; the integration test allows 90 s.
- **The tracked pid is the `javapath` shim; the socket owner is its child.** Always stop with
  `taskkill /PID <tracked> /T /F`. Readiness is decided by an HTTP round trip, never by “pid alive”.

## Open items (next session)

Stage 1 is closed (2026-10-22). The wizard, the Storage screen and the repo selection are built;
the OS-level caption evidence is in `docs/evidence/setup/20261022-110938-caption-repos/` and D-60
records why that capture has to be DPI-aware.

1. **Stage 2, in order**: (a) extension-store management on `/extensions` — inventory, install /
   update queue with per-row loading and retry, and repo add/remove with the untrusted-code warning
   (removal deletes that store's extensions, so it needs a confirmation that says so); (b) Browse
   (Popular / Latest / Search / filters) with adult gating; (c) manga details with the 1,500-row
   chapter list.
2. **Stage 1b leftover**: `deleteAppDataOnUninstall: false` cannot be verified until packaging
   exists — it moves to Stage 8. Nothing else is open in 1b.
3. **Stage 1c leftover**: install-first-extension moved to Stage 2; the wizard deliberately ends at
   Ready.
4. **V-06** (local source registration) is a **Stage 5** blocker; **V-13** (re-read the LICENSE of
   the exact bundled release) is **Stage 8**.
5. **One unexplained codegen timeout** (120 s) before the loop was instrumented; four runs after that
   took 15–17.4 s with byte-identical output. If it recurs, the failure message now carries the last
   HTTP status and keeps the engine log.

## Gotchas that cost time

- **Screenshot tools must opt into DPI awareness.** PowerShell starts DPI-unaware, so on the 150 %
  laptop `GetWindowRect` and `CopyFromScreen` work in a virtualised 1280x720 space while the window is
  1920x1080; the capture silently loses the right edge and every native caption button. Call
  `SetProcessDpiAwareness(2)` before measuring (D-60).
- PowerShell 5.1: no `-SkipHttpErrorCheck`, no heredoc `&&`; `Set-Content -Encoding UTF8` writes a
  **BOM** (use `[IO.File]::WriteAllText` with `UTF8Encoding($false)` for commit messages).
- `Start-Process -ArgumentList` does not quote paths, and the repo path contains a space. `spawn()`
  passes each argument as its own argv element, which is why the app is fine.
- Immediately after a stop, a process list can still show the dying JVM for a second or two. Settle
  before sweeping.
- The engine rewrites `server.conf` with its defaults on first boot if the keys are not
  `server.`-qualified. Read the file back after any change to it.
- **A stale orphan JVM holding the engine rootDir makes every later launch exit with code 8** ("engine
  exited before it was ready"). Check `Get-CimInstance Win32_Process -Filter "Name = 'java.exe'"`
  before a drill and kill the tree with `taskkill /PID <pid> /T /F`.
- `docs/evidence` is excluded from ESLint: the folders hold captured `.js` snippets, which are data.
  `*.log` is gitignored, so evidence keeps the same lines in `.txt` files.
- The second instance in the single-instance drill **does** bind its own `--remote-debugging-port`
  and Chromium's profile cache complains, because Chromium initialises before the app code runs. It
  creates no window, starts no engine and opens no app database — so the claim is about those three,
  not about the profile.
