# Faster download feedback — 1 s while running

Owner ask, 2026-11-27: "make downloads work fast". The engine owns the files and the queue, so
the app cannot make a chapter download quicker by polling harder. What it *can* do is stop making
the user wait three seconds to see what the engine already knows.

## What changed

- `src/shared/download.ts` — `DOWNLOAD_POLL_RUNNING_MS = 1000`, `DOWNLOAD_POLL_PAUSED_MS = 5000`
  and the pure `downloadsPollInterval(state)` selector.
- `src/renderer/src/features/downloads/DownloadsScreen.tsx` — `refetchInterval` is now a function
  of React Query's current result: 1 s when the engine reports `STARTED`, 5 s when `STOPPED` or
  before the first answer. No second copy of the downloader state in component state; writes
  still invalidate the query immediately.

## Measured

- `npx vitest run src/shared/download.test.ts` → **14 passed** (12 earlier + 2 new: 1000 ms while
  `STARTED`, 5000 ms while `STOPPED`/`undefined`).
- `npx eslint src/shared/download.ts src/shared/download.test.ts src/renderer/src/features/downloads/DownloadsScreen.tsx`
  → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors.

**Not claimed:** a live cadence measurement. I tried counting `window.api.downloadsStatus` calls
from CDP over ~10 s on the running app (`#/downloads`, paused → started). The count stayed 0 in
both phases because the preload's `contextBridge` API is read-only to the renderer, so the probe
could not wrap the method. The cadence is asserted by the unit tests and the wired call site, not
by a live stopwatch.

## Still open (owner chose "Both" and "Real downloaded chapters")

1. Engine throughput at launch: an explicit, clearly-labelled setting for the engine's
   `server.maxSourcesInParallel` (default 6, up to 20) — deliberately not the existing 1–8
   `maxConcurrent` preference, which D-99 says is a stored preference only.
2. A real "Downloaded" column: a main-process query over library mangas collecting
   `chapter.isDownloaded`, so it stays correct after Clear and across restarts. The current
   screen only receives `DownloadStatus.queue`; splitting that would lie once the queue clears.
