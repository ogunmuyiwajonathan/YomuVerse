# Cache Clear — both engine caches are emptied through the engine

Stage 5 Done-when box: **Cache stays under the limit; Clear empties it** (FR-DATA-05, D-18).
Before this slice the Storage screen could clear covers but not the page cache, which could only
grow.

## What changed

1. **Engine client** (`src/main/engine/client.ts`): new `ClearCachedImages` operation against the
   engine's own `clearCachedImages(input: ClearCachedImagesInput!)` mutation. Schema checked by
   introspection on engine v2.4.2366: input fields `cachedPages`, `cachedThumbnails`,
   `downloadedThumbnails` (optional booleans); the payload echoes the three. Downloaded chapter
   files are not part of this mutation.
2. **IPC** (`src/main/ipc/index.ts`): `storage:clearPages` measures usage, calls
   `clearCachedImages({ pages: true })`, measures again and answers `{ freedBytes, usage }` (same
   shape as `storage:clearCovers`).
3. **Bridge** (`src/preload/index.ts`, `src/shared/api.ts`): `storageClearPages()`.
4. **Storage screen** (`src/renderer/src/features/storage/StorageScreen.tsx`): the Page cache card
   gained `Clear page cache`, the Cover cache card's button now reads `Clear cover cache`, and both
   report the freed bytes or say the cache was already empty.

## Measured — page cache (engine v2.4.2366, bridge call)

| Reading | Before | After |
| --- | --- | --- |
| `pageCacheBytes` | 19,331,568 | 0 |
| `freedBytes` (answered) | — | 19,331,568 |
| `totalBytes` | 155,780,907 | 136,449,339 |
| `coverCacheBytes` (untouched) | 70,467,241 | 70,467,241 |
| `downloadsBytes` (untouched) | 47,064,381 | 47,064,381 |

Disk walk of `%TEMP%\Tachidesk\manga-cache`: **46 files / 19,331,568 bytes → 0 files / 0 bytes**.
The engine's thumbnail root was untouched in that walk.

Clicking the page button on the now-empty cache showed `Page cache was already empty` with the
subtitle naming what is untouched.

## Measured — cover cache (Storage screen button, CDP 9381)

`coverCacheBytes` **70,467,241 → 0**, `downloadsBytes` 47,064,381 unchanged, total
134,143,291 → 63,676,050. The toast read `Freed 67.2 MB` (binary formatting of the same bytes) with
`Covers download again the next time you browse. Nothing else changes.`

Disk walk, before → after:

| Folder | Before | After |
| --- | --- | --- |
| `%TEMP%\Tachidesk\thumbnails` (engine originals) | 33 files / 5,286,814 B | 0 files / 0 B |
| `%APPDATA%\yomuverse\thumbnail-cache` (app resizes) | 972 files / 65,180,427 B | 0 files / 0 B |

5,286,814 + 65,180,427 = 70,467,241, the exact `coverCacheBytes` reading above.

## What the box does *not* claim

There is no cache-size limit to measure: the engine exposes no cache-size setting, and D-18
demotes an app-side eviction policy to P2 because it would fight the engine for the same folder.
The box is ticked for **Clear empties it**; "stays under the limit" remains documented P2.

## Gates

- `npx vitest run src/main/engine/client.test.ts` — 54 passed (2 new: only the named caches are
  sent; an unnamed call clears nothing).
- `npx eslint` on the six changed files — 0 problems.
- `npx tsc --noEmit -p tsconfig.web.json` and `-p tsconfig.node.json` — clean.

## Files

- `cache.json` — the readings above, machine-readable.
