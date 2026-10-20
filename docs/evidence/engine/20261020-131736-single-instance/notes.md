# Single-instance lock and the settings→engine reconcile (SYS-08, SYS-04, SYS-11)

**Date:** 2026-10-20 13:17:36
**What:** three launches of the built app in one drill — the first reconciles the repo list from
`settings.json`, a second launch has to hand over to it, and a third launch has to find the work
already done.

## The drill

`settings.json` was given two repos (and restored afterwards, byte for byte):

```json
"repos": [
  "https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.pb",
  "http://insecure.test/repo/index.json"
]
```

| Step | Result |
|---|---|
| App 1 (CDP 9334) | `[engine] repos: 2 configured, 1 added, 0 present, 1 failed` — the HTTPS store was added, the HTTP one refused (stderr: `[engine] repo skipped: http://insecure.test/repo/index.json (must use https)`) |
| App 2 (CDP 9335) | exited within 25 s; stdout: `[main] another instance owns the single-instance lock; exiting`; **0** `[engine]` lines; nothing listening on 9335 |
| App 1 after app 2 | `[main] second-instance: focused the existing window (focused=true visible=true)`; still `status: ready`, title "YomuVerse" |
| Processes during app 2 | 4 electron processes, **1 main** (pid 13272); 2 `java.exe` = the `javapath` shim and its child, the socket owner (`java-processes.txt`); **1** listener on the engine port 64682 |
| Quit app 1 | 0 java processes, 0 listeners |
| App 3 (CDP 9336), same settings | `[engine] repos: 2 configured, 0 added, 1 present, 1 failed` — the store survived, so the reconcile is a no-op the second time |

## Files

- `drill.txt` — the drill, line by line
- `app1.log` / `app2.log` / `app3.log` — stdout of each launch; `*.err.log` — stderr
- `app1-status.log` / `app3-status.log` — the engine lifecycle lines
- `processes.txt` — the process census taken while app 2 was being rejected
- `java-processes.txt` — the two `java.exe` processes with their command lines (password scrubbed)
- `settings-before.json` / `settings-drill.json` — the settings as found and as used
- `after-second-instance.png` — the window that was raised, still on the ready state

## Notes

- The duplicate **did** bind its own `--remote-debugging-port` before the app code ran (Chromium
  initialises before the main script) and Chromium's own profile cache complained about the lock.
  It created no window, started no engine and opened no app database — the SQLite and engine lines
  are absent from its log.
- The two `java.exe` processes are one engine: `javapath\java.exe` (the shim the app spawns) and its
  child `jdk-21\bin\java.exe`, which owns the socket. The app tracks the shim's pid; the drill
  therefore forces a crash by killing the socket owner.
- The launch password is written to the evidence file scrubbed (`authPassword=<scrubbed>`).
