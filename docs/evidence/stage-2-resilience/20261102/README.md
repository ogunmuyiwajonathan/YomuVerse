# Stage 2 resilience — offline pass (2026-11-02)

Built app (`electron .` against the `%TEMP%\yomu-e2e\data` fixture), OS-level captures via
`scripts/window-shot.ps1 -ForceForeground`. Engine v2.4.2366, self-test passed.

## 01 — a failed fetch does not zero the screen

The Extensions screen was left on its Repos tab and a repo that cannot be reached
(`https://127.0.0.1:9/index.min.json`) was added through the UI, including the new
"extensions are code written by someone else" confirmation.

Result: the add failed with **"Could not add that repo. It looks like you're offline. Check your
internet connection and try again."** while everything already known stayed exactly where it was —
**1,448 available · 2 installed** and all **16** repo cards untouched. A network failure adds an
error line; it never turns a populated screen into a zeroed one (FR-EXT-02, SYS-09).

The repo was **not** added, so the fixture is unchanged by this run.

## 02 — Data and storage does not need the network

`storage:usage` renders while no repo or source is reachable: **10.9 MB** library, **897 KB**
downloads, **57.3 MB** extensions, **69.1 MB** total, **30.3 GB** free on the data drive.

That is by construction, not by luck: `measureStorage()` in `src/main/data/storage.ts` reads the
data folder, the engine database, the downloads folder, the extension folder and the thumbnail
cache, plus `statfs` for free space. It imports neither the engine client nor any HTTP layer, and
its unit tests run without an engine.

## What a hard engine outage looks like (observed, not a screenshot)

`java.exe` was killed mid-session. The shell immediately replaced screen content with the
**"Engine starting…"** gate, and the supervisor restarted the JVM (`restarts: 1`) back to
`ready` with `selfTest: passed`. No screen showed invented zeros, and no stale list was presented
as live data.

This is deliberate (D-19): while the engine is unavailable there is no per-screen "last known
data" view — the shell gates instead. Carrying cached content across an engine outage is Stage 6
work, together with showing installed extensions while offline.
