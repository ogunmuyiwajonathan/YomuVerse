# Explicit engine throughput setting

Owner chose "Both" for "make downloads work fast": faster feedback (commit `5db717d`) and a real
throughput knob. This slice is the knob.

## What changed

- `Settings.downloads.maxSourcesInParallel` — new setting, **default 6**, validated to 1–20 and
  written to `settings.json`. It is deliberately *not* the existing 1–8 `maxConcurrent` field:
  D-99 says that one is a stored preference for app-side scheduling and must not silently
  reconfigure the JVM. The Settings UI now labels the two differently and says the new one needs
  a restart.
- `mergeServerConf(existing, port, credentials, downloadsPath, maxSourcesInParallel)` and
  `writeSafeAtRestConfig(...)` own `server.maxSourcesInParallel` as a fully-qualified key: old
  values are collapsed, unknown keys are preserved, and an out-of-range or fractional value is
  ignored so the engine keeps its own default.
- `EngineRuntimeOptions.maxSourcesInParallel` → `writeSafeAtRestConfig` on every launch; the app
  passes `saved.downloads.maxSourcesInParallel` from `src/main/index.ts`.

## Measured

Fresh app launch after the change, engine v2.4.2366 self-test passed, then read the live file:

```
server.authPassword = "<throwaway>"                # unchanged, safe at rest
server.downloadsPath = "C:/Users/User/Documents/yomuverse/downloads"
server.maxSourcesInParallel = 6                    # written by the app at launch
```

`[main] sqlite ready: … schema v5` and `[engine] ready … selfTest=passed version=v2.4.2366`.

- `npx vitest run src/main/engine/engine-config.test.ts src/shared/settings.test.ts` → **36 passed**
  (4 new config tests: overwrite/collapse duplicate, leave engine default when unset, reject 0/21/2.5;
  plus 1 new settings test for the 1–20 clamp and default 6, and an updated defaults assertion).
- `npx eslint` on all 7 touched source files → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors.

**Not claimed:** `tsc --noEmit -p tsconfig.node.json` is currently red with 5 errors in
`src/main/ipc/index.ts` (`materializeChapter`, `novelHubIdFromPath`, `NOVELHUB_SOURCE`,
`NovelHubImportRequest` unused; `HubDb` mismatch at line 1285). That file is the other session's
uncommitted NovelHub work — I did not touch it, so I am not claiming the node gate green.

Also not measured live: an app UI layout probe at the Settings board. The shared dev window was
navigated to a reader by the other session between probes, so I stopped driving it. The new input
block is a copy of the adjacent one with identical classes, so the card keeps the same geometry.

## Next

A main-process query over library mangas collecting `chapter.isDownloaded`, then the Downloads
screen's two columns (Downloading / Downloaded) with that real source.
