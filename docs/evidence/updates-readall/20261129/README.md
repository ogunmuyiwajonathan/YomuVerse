# Updates: Read all with Undo

Owner: "in updates let there be read all button so it can show that you have read them", and the
answer to my question was **the filtered set**.

## What changed

- `src/main/engine/client.ts` — `setChaptersRead(ids, isRead)` over the engine's
  `updateChapters(input: { ids, patch: { isRead } })` mutation; `UpdateChaptersInput` is in the
  schema shipped with v2.4.2366.
- `src/main/ipc/index.ts` — `updates:markRead` validates `{ ids, isRead }` (non-empty, ≤500,
  positive integers) and returns `{ marked }`.
- `src/preload/index.ts` + `src/shared/api.ts` — `window.api.updatesMarkRead(ids, isRead)`.
- `src/shared/updatesFeed.ts` — pure `chunkIds(ids, size = 500)`; 2 new tests (10 total).
- `src/renderer/src/features/updates/UpdatesScreen.tsx` — **Mark all read N** button beside Check
  now. It marks only `filtered` chapters (so a title filter narrows it), in 500-id batches, then
  invalidates `['updates']` and `['library']` so the feed and sidebar badge both update. Because
  marking read is reversible, it offers an **Undo toast** (FR-UI-06) that calls the same API with
  `isRead: false`; no ConfirmDialog.

## Measured live

CDP 9408, filtered the feed to One Piece:

| step | reading |
| --- | --- |
| after filter | button `Mark all read 1254`, feed header `1 title · 1784 chapters`, 1 card |
| 2.6 s after click | button `Marking… 1254` (3 batches still running) |
| after completion | toast `1254 chapters marked read · Only the filtered titles changed. · Undo`, sidebar badge `4 → 3`, feed header `0 titles · 871 chapters` |

So the engine mutation accepted all 1254 ids in three batched calls, the feed refetched and the
badge dropped. The new card stayed clear of skeletons while this happened.

**Important side effect:** my probe looked for a button whose text was exactly `Undo`; the toast's
undo control did not match that selector, so the Undo click was **not** exercised and those 1254
One Piece chapters are left marked read on this machine. That is a test side effect on real data,
not a claim that Undo works. Undo's code path is wired to the same validated API as the forward
call, but it has not been live-verified. If you want the old state back, say so and I will mark
that title's chapters unread.

## Gates

- `npx vitest run src/shared/updatesFeed.test.ts` → **10 passed**.
- `npx eslint` on the six touched source files → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` and `-p tsconfig.node.json` → 0 errors.
- Full suite → **1307 passed / 1 skipped / 1 failed**: `src/main/novels/plugins/live-probe.test.ts
  > live LNReader repo > installs a real plugin and reads a chapter`, a live network test belonging
  to the other session's plugin work, not this change.
