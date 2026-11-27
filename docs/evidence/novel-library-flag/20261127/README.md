# Schema v5 — following is separate from having files

Owner spec, 2026-11-27: "A novel in the library is something you follow… a novel can be in
both, either, or neither." Removing a novel from the library must keep it readable from the
Downloads tab, so the row (and with it its chapters, history and files) has to survive.

## What changed

- `src/main/db/migrations.ts` — **v5**: `ALTER TABLE novels ADD COLUMN inLibrary INTEGER NOT NULL
  DEFAULT 1`. `CURRENT_SCHEMA_VERSION` is 5. Every row that exists today was added by following or
  importing, so the default keeps the whole shelf where it was.
- `src/main/novels/service.ts` — one column list (`NOVEL_COLUMNS`), one mapper
  (`toLibraryEntry`, SQLite 0/1 → boolean), `listNovels({ inLibraryOnly })`,
  `setNovelInLibrary(id, inLibrary)`, and `getNovel` / `findBySourceHash` / `createNovel` all
  return the flag. `deleteNovel` is unchanged and remains the destructive path.
- `src/main/db/migrations.test.ts` — the two "how many migrations does the app ship" assertions
  move from 4 to 5 (deliberate pin, not `MIGRATIONS.length`).

No renderer, IPC or shared-type change is in this commit: `src/shared/novel.ts` is held by the
other session's in-flight NovelHub work, so the UI half waits for it.

## Measured on the real database

The app migrated `C:/Users/User/Documents/yomuverse/yomuverse.db` on launch:

```
[main] sqlite ready: … schema v5 tables=[bookmarks,events,favourites,novel_categories,
  novel_chapters,novel_history,novel_sources,novels,reader_prefs,reading_time,schema_version]
```

Read-only probe of the same file after that launch (`node:sqlite`, no writes):

| check | value |
| --- | --- |
| `schema_version` rows | 1, 2, 3, 4, 5 |
| `novels.inLibrary` present | true |
| novels grouped by `inLibrary` | `{ inLibrary: 1, n: 1 }` — no row stranded at 0 |
| rows kept | novels 1, novel_chapters 1, novel_history 1 |

## Tests

`src/main/novels/library.test.ts` (8 tests, real in-memory SQLite):

1. a new novel is followed;
2. a **v4 database with a row written the old way** upgrades to 5 and that row reads 1 — the
   upgrade path, not just a fresh database;
3. a removed novel leaves `listNovels({ inLibraryOnly: true })` but stays in the full list;
4. chapters (2) and history (ratio 0.5) survive a removal;
5. re-adding puts it back with its chapter intact;
6. removing twice stays one row and answers `inLibrary: false`;
7. an unknown id answers `not_found`;
8. `findBySourceHash` still finds a removed novel, so re-importing the same bytes is deduped.

## Gates

- `npx vitest run src/main/db src/main/novels/library.test.ts src/main/novels/categories.test.ts src/main/data`
  → 12 files, **110 passed**.
- `npx eslint src/main/novels/service.ts src/main/novels/library.test.ts src/main/db/migrations.ts`
  → exit 0.
- `npx tsc --noEmit -p tsconfig.node.json` → 0 errors.
- Full suite → 1275 passed, 1 skipped, **1 failed**: `src/main/images/covers.test.ts > keeps the
  disk cache under its byte ceiling, oldest first`, a filesystem-timing test that touches no
  novel or migration code. Run alone it passes (14/14), so it is flaky under full-suite
  parallelism rather than broken by this change — recorded here instead of claimed green.
