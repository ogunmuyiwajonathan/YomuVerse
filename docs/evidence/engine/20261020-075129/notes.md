# Engine wiring in the built app (Stage 1a, items 4–5)

Reference laptop: Windows 11 Home 25H2, i5-8365U, Intel UHD 620, 15.8 GB RAM,
1920×1080 @ 60 Hz at 150 % scaling. Built bundle (`npm run build`, `electron .`),
remote debugging on 9334. Pinned jar `Suwayomi-Server-v2.4.2366.jar`,
SHA256 `af9feb20af9d7ebe9e30769e6c6ebc7fc7ab1c447388d42e0280b1da5fe07bfd`.

Everything below was produced by the built app, not by a unit test, except where the
artifact name says `integration-test.txt` (that one starts the real jar directly).

## What was proven

| # | Claim | Artifact | Observed |
| - | ----- | -------- | -------- |
| 1 | The app launches the bundled engine and reaches real readiness | `app-status.log`, `engine-boot.log` | `starting → starting(port) → ready → ready(selfTest=passed)`, `version=v2.4.2366` |
| 2 | The renderer is told, and shows it | `badge.json` | `{"status":"ready","text":"Engine v2.4.2366","aria":"status"}` |
| 3 | The listener is loopback-only | `app-proof-fixed.txt` | `127.0.0.1:58685 owner=8976`, no other address |
| 4 | Unauthenticated requests are rejected | `app-proof-fixed.txt` | `401` |
| 5 | The password on disk is **not** the live one (D-15) | `app-proof-fixed.txt` | on-disk creds → `401`, while the app itself is `ready` with `v2.4.2366` |
| 6 | `server.conf` is safe at rest | `app-proof-fixed.txt` | `server.ip = "127.0.0.1"`, `server.authMode = "BASIC_AUTH"`, webUI / tray / CEF / open-in-browser `false` |
| 7 | Quitting stops the engine | `shutdown.txt`, `app-status.log` | `stopped`, port closed, no `java.exe` after 5 s |
| 8 | A crash followed by a quit during the restart leaves nothing behind (SYS-03 + SYS-04) | `crash-then-quit.txt` | restart spawned on 60952, app closed 250 ms later, no java, no listener after 6 s |
| 9 | The real engine enforces auth, binds loopback, answers a real query and dies cleanly | `integration-test.txt` | 1 test passed in 16.5 s; also asserts the file password is rejected |
| 10 | Nothing else regressed | `unit-suite.txt` | 161 passed, 1 skipped (the integration test, by design) |

`app-status.log` is the main process's own lifecycle log, captured verbatim from stdout.
`java-after-integration.txt` is a **transient** sample: hit immediately after the test it can
list a JVM that is mid-teardown (see “Sampling note” below).

## Defects this verification found (all fixed in this stage)

1. **Bare config keys were ignored** — commit `ccc9881`. `engine-config.ts` wrote `ip = …`;
   the engine needs `server.ip = …`. It regenerated a default file with `0.0.0.0` / `NONE`.
   Runtime safety held only because `-D` wins; the file D-15 exists for said the opposite.
   Proven fixed by a file-only launch: bound `127.0.0.1:14781`, `401` unauthenticated,
   file credentials accepted.
2. **The real password was written to disk** — commit `6d44679`. The file and the `-D` flags
   shared one credentials object. Measured before the fix: on-disk credentials → **200**
   (`before-d15-fix-ondisk-creds-200.txt`). Fixed with `throwawayCredentials()` for the file;
   the integration test now asserts the file password is rejected.
3. **Orphan JVM when quitting during an in-flight spawn** — commit `0b1f0be`. Observed for real:
   `java.exe` pid 12636 listening on `127.0.0.1:58976`, parent gone, app exited. `stop()` killed
   `handle`, but `attemptOnce` was awaiting `spawnEngine`, so the process that arrived later was
   never killed. `attemptOnce` now kills a newborn tree when `stopping`, and `stop()` waits for
   the in-flight loop. Two unit tests cover it; claim 8 is the end-to-end version.

## Method (reproducible)

```powershell
npm run build
$p = Start-Process node_modules\electron\dist\electron.exe `
       -ArgumentList '.', '--remote-debugging-port=9334' -PassThru
# wait for "[engine] ready" + "selfTest=passed" in the stdout log (~12 s cold)

# loopback + auth
Get-NetTCPConnection -State Listen -LocalPort <port>
curl.exe -s -o NUL -w "%{http_code}" -X POST -H "Content-Type: application/json" `
  --data-binary "@query.json" "http://127.0.0.1:<port>/api/graphql"          # 401

# D-15: read server.authUsername / server.authPassword from
# %APPDATA%\yomuverse\engine\server.conf, send them as Basic auth              # 401

taskkill /PID <app pid>        # no /F: WM_CLOSE, so before-quit runs
Start-Sleep 5                  # let teardown finish before sampling
Get-CimInstance Win32_Process -Filter "Name = 'java.exe'"                     # none
```

`taskkill /T` on the tracked pid is what kills the real JVM: the pid returned by `spawn` is the
`javapath` shim and the socket owner is its child (`docs/engine-api-notes.md` §9.3).

## Honest limits

- **One unexplained codegen timeout.** A single `npm run engine:codegen` run reported “engine did
  not answer within 120 s”. The cause was not established. The loop was then instrumented (free
  port from the OS, `spawn` error capture, last HTTP status in the failure message, engine log
  kept on failure), and four subsequent runs completed in 15–17.4 s with byte-identical output.
  Recorded rather than swept away.
- **Sampling note.** Immediately after a stop, `Get-CimInstance` can still list a dying JVM for a
  second or two. The authoritative checks are the integration test's assertions (port free,
  socket-owner pid dead) and a settle before a manual sweep.
- Cold-start numbers and their method live in `docs/engine-api-notes.md` §9.2 (fresh 12.4 s,
  warm 11.1 s — the earlier “~60 s” was a broken PowerShell poller, not the engine).
