# Engine failure gate, Retry and the log ring (SYS-09, D-27)

**Date:** 2026-10-20 12:29:13
**What:** four forced kills of the engine, the error screen, `View logs`, `Retry`, and a clean quit.

## How the failure was forced

The tracked process is the `javapath` shim; the **socket owner** is its child. The drill killed the
socket owner with `taskkill /PID <owner> /F`, so the app saw the engine die without being told to
stop. The restart budget (D-27: 3 restarts) was spent by the fourth kill.

## What was proven

| Claim | Evidence |
|---|---|
| The engine dies → status `failed` with the exit code | `app-status.log`: `[engine] failed port=- pid=- … exit=1 reason=engine exited (code 1)` |
| The restart budget is honoured | 4 kills → `restarting` x3 → `failed`; `drill.txt`: "budget spent: [engine] failed published" |
| Nothing retries on its own | "retry log lines before any interaction: 0" |
| The full-screen gate appears | `dom-failed.js` output: `data-testid="engine-error-screen"`, `role="alert"`, heading "The local engine could not start", `data-status="failed"`, buttons Retry / View logs / Open log folder, "exit code 1", "restarts 4" |
| `View logs` shows the real engine output | "found": true, "chars": 6297, "lines": 50, first line `[out] 12:29:50.826 [main] DEBUG …`, last line `[out] 12:29:53.749 [main] INFO … Server is available at: http://127.0.0.1:64498` |
| `Retry` recovers | "ok": true, badge "Engine ready", error screen gone, 8427 ms |
| Quitting leaves nothing behind | "java processes after quit: 0", "listener on last port 64498 after quit: 0" |

## Files

- `drill.txt` — the whole drill, command by command
- `dom-failed.js` / `recovered.js` — the CDP scripts that were evaluated (kept as data; `docs/evidence` is excluded from lint)
- `error-screen.png`, `error-screen-logs.png` — the gate and the log view
- `app-status.log` — the engine lifecycle lines of the run

## Note on the log ring

`View logs` shows 50 lines: the ring is bounded (D-27) and the launch password is scrubbed before
a line is stored, so the buffer can be shown to the user as-is.
