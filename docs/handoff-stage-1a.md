# Handoff — Stage 1a engine wiring (2026-10-20)

## What landed

The real Suwayomi engine now runs inside YomuVerse. This slice is **engine wiring only**: no
extension downloads or installs, and no Browse / Extensions / Reader UI work.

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
| `e20eb92`, `a8fa0e6` | Docs corrections and runtime evidence |

Evidence: `docs/evidence/engine/20261020-075129/` (claims → artifact table).
Tracker: `info/STAGES.md` 0.22, decision **D-55**.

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
npm test                                             # 161 passed, 1 skipped
$env:YOMU_ENGINE_INTEGRATION='1'; npx vitest run src/main/engine/engine.integration.test.ts
npm run build
```

The integration test (15.5–16.5 s here) asserts, against the real jar: pinned hash → ready within
90 s → self-test passed → unauthenticated `401` → loopback-only listener → a real
`{ extensions { totalCount } }` query → **the on-disk password is not the launch password and is
rejected** → after stop the port is free and the socket owner is dead.

In the built app, the sidebar footer shows `Engine v2.4.2366`. Quitting must leave **no**
`java.exe` and no listening port (check after a short settle).

## What is proven (and where)

- Starts in the built app, real `aboutServer` round trip, status badge — `app-status.log`, `badge.json`
- Loopback only + `401` unauthenticated — `app-proof-fixed.txt`
- On-disk `server.conf` is safe at rest (`127.0.0.1`, `BASIC_AUTH`, web UI / CEF / tray off) and its
  password is a throwaway that returns `401` — `app-proof-fixed.txt`
- Clean quit, and crash → restart → quit during the restart, leave no JVM or listener —
  `shutdown.txt`, `crash-then-quit.txt`

## Decisions worth knowing

- **D-55**: the three invariants above are enforced by construction, not by convention.
- **Cold start is 12.4 s fresh / 11.1 s warm.** The earlier “~60 s” was a PowerShell poller bug
  (`-SkipHttpErrorCheck` does not exist on 5.1), so there is no NFR-01 risk. `ENGINE_READY_TIMEOUT_MS`
  is 60 s; the integration test allows 90 s.
- **The tracked pid is the `javapath` shim; the socket owner is its child.** Always stop with
  `taskkill /PID <tracked> /T /F`. Readiness is decided by an HTTP round trip, never by “pid alive”.

## Open items (next session)

1. **Repo reconcile** (D-02): store the repo list in `settings.json` and reconcile it into the engine
   on launch. Needs the extension store, which is why it was left out of this slice.
2. **Restart error screen with Retry / View logs** (SYS-09). Restart itself works; after the budget the
   UI only shows `Engine failed`, with the reason in the badge tooltip.
3. **Single-instance lock** — `requestSingleInstanceLock` is not in `src/main/index.ts`; a second launch
   opens a second window (and would start a second engine).
4. **V-06 / V-10 / V-13** in `docs/engine-api-notes.md`: two “API exists, not exercised” items and the
   LICENSE re-check for Stage 8.
5. **One unexplained codegen timeout** (120 s) before the loop was instrumented; four runs after that
   took 15–17.4 s with byte-identical output. If it recurs, the failure message now carries the last
   HTTP status and keeps the engine log.

## Gotchas that cost time

- PowerShell 5.1: no `-SkipHttpErrorCheck`, no heredoc `&&`; `Set-Content -Encoding UTF8` writes a
  **BOM** (use `[IO.File]::WriteAllText` with `UTF8Encoding($false)` for commit messages).
- `Start-Process -ArgumentList` does not quote paths, and the repo path contains a space. `spawn()`
  passes each argument as its own argv element, which is why the app is fine.
- Immediately after a stop, a process list can still show the dying JVM for a second or two. Settle
  before sweeping.
- The engine rewrites `server.conf` with its defaults on first boot if the keys are not
  `server.`-qualified. Read the file back after any change to it.
