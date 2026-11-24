# Downloads — Retry is a two-step, and the queue was re-measured

Retry used to live inline in `DownloadsScreen.tsx` where no test could reach it. It is now
`retryDownload` in its own module: **dequeue, then enqueue** (the engine keeps one queue entry per
chapter, so enqueuing an ERROR row first would be a no-op), stopping at the first failure and
naming it. Four unit tests pin the order and both failure seats.

The queue's other controls were re-measured live on engine v2.4.2366 (CDP 9379, 1280 x 720).

## Run A — pause holds a five-chapter queue (9630-9634)

| Step | Result |
| --- | --- |
| `downloadsClear` | ok |
| `downloadsEnqueueMany([9630..9634])` | ok, `STARTED` within 800 ms, five ids |
| `downloadsSet(false)` | ok |
| 400 ms later | `STOPPED`, all five still queued |
| 1.2 s later | still `STOPPED`, five queued |

## Run B — reorder, remove, resume, clear (9610-9614)

| Step | Result |
| --- | --- |
| Queue five, reorder 9614 -> 0 | `9614@0 DOWNLOADING 17%`, `9610@1 QUEUED 8%`, `9611@2`, `9612@3`, `9613@4` |
| `downloadsDequeue(9612)` | four left: `9614@0`, `9610@1`, `9611@2`, `9613@3` |
| `downloadsSet(true)` | `STARTED`, `9614@0 23%`, 33 % two seconds later |
| `downloadsClear` | ok, end state `STOPPED`, queue `[]` |

## Gates

- `npx vitest run src/renderer/src/features/downloads/retryDownload.test.ts src/shared/download.test.ts` — 2 files, 16 tests passed.
- `npx eslint` on the three changed files — exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` and `-p tsconfig.node.json` — clean.
