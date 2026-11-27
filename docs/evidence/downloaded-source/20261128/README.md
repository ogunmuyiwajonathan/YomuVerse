# A real "downloaded" source for the Downloads screen

Owner decision, 2026-11-27: the two Downloads columns must show **real downloaded chapters**, not
a split of the queue. The queue empties on Clear and on restart while the files stay on disk;
splitting it would leave the Downloaded column lying.

## What changed (backend only in this slice)

- `src/shared/download.ts` — `DownloadedChapter` and `DownloadedChapters` types.
- `src/main/engine/client.ts` — `DownloadedChapters` GraphQL operation:
  `chapters(condition: { isDownloaded: true }, first: 500) { totalCount nodes { id name
  chapterNumber isDownloaded manga { id title } } }`. `ChapterConditionInput.isDownloaded` is
  part of the engine schema shipped with v2.4.2366 (`generated/types.ts`), so this reads the
  engine's own record of stored files rather than guessing from paths on disk.
- `src/main/ipc/index.ts` — `downloads:downloaded` handler, same `DiscoveryResult` envelope and
  error path as `downloads:status`.
- `src/preload/index.ts` + `src/shared/api.ts` — `window.api.downloadsDownloaded()`.

No UI change yet: this is the data half, shipped on its own.

## Measured live

Fresh app launch, engine self-test passed v2.4.2366, CDP 9408:

```js
await window.api.downloadsDownloaded()
→ { ok: true, totalCount: 8, returned: 8,
    first: [{ id: 9601, name: 'Chapter 1', number: 1,
              manga: 'Revenge of the Iron-Blooded Sword Hound', downloaded: true }, …] }

await window.api.downloadsStatus()
→ { state: 'STOPPED', queue: 0 }
```

**Eight downloaded chapters with an empty queue** — the exact case a queue-based Downloaded
column would have shown as "nothing downloaded". That is the measurement behind this source.

## Gates

- `npx vitest run src/shared src/main/engine` → 63 files passed, 1 skipped, **707 passed** /
  1 skipped.
- `npx eslint` on the five touched source files → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors.
- `npx tsc --noEmit -p tsconfig.node.json` is **not claimed**: it reports 8 errors in the other
  session's uncommitted `src/main/ipc/index.ts` NovelHub hunk and `novelHubImport.{ts,test.ts}`
  (`NovelHubImportDeps.db`, `HubDb`, `registerNovelHubSource`). This slice does not touch those
  files' NovelHub hunks.

## Next

Use this source in `DownloadsScreen`: Downloading = queue items that are not FINISHED (with
Retry on ERROR), Downloaded = the chapters above, grouped by manga with counts.
