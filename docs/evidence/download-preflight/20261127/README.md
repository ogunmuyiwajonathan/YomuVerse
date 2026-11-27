# FR-DL-07 — one free-space rule for every path that queues

Measured 2026-11-27 against engine v2.4.2366, app built from `master` with the
change below.

## The gap

`downloads:enqueue-many` (the picker, "next unread", restore-queue) refused a
batch that could not fit, naming both numbers. `downloads:enqueue` — the single
chapter on Details and both halves of a failed row's **Retry** — went straight
to the engine with no check. A full drive therefore showed a normal "Queued for
download" toast and only later turned the row to `ERROR`, with no reason in the
queue (the engine's `DownloadQueueItem` carries `position`, `progress`, `state`
and `chapter`, no message).

## The change

`src/main/ipc/index.ts` now has one helper and both handlers call it:

- `assertFreeSpace(count)` → `freeSpaceFor(count, (await meter().get()).freeBytes)`
- `downloads:enqueue` → `assertFreeSpace(1)`, then `client.enqueueDownload(id)`
- `downloads:enqueue-many` → `assertFreeSpace(ids.length)`, then `client.enqueueDownloads(ids)`

A refusal throws the verdict's message, which `downloadWrite` turns into the
same `{ ok: false, error: { kind: 'failed', message } }` every other download
write returns, so the existing toasts ("Could not queue that chapter", "Could
not retry that chapter") show it unchanged.

Rule unchanged (`src/shared/download.ts`): `need = n × 20 MB + 256 MB`, so one
chapter needs `20,971,520 + 268,435,456 = 289,406,976 B`.

## Live, on the running app

`storageUsage(true)` reported **16,980,180,992 B** free, above the
289,406,976 B one-chapter need, so the new path must accept:

| step | result |
| --- | --- |
| `downloadsEnqueue(9607)` (not downloaded) | `{ ok: true }` |
| queue length before → after → after dequeue | **0 → 1 → 0** |
| `downloadsDequeue(9607)` | `{ ok: true }` |

The id guard kept its behaviour through the restructure:
`downloadsEnqueue(0)` and `downloadsEnqueue("abc")` both answer
`{ ok: false, error: { kind: 'failed', message: "expected a positive chapter id" } }`.

## Not measured

The refusal branch cannot be exercised on this machine without filling a drive
to under 289 MB; it is covered by the unit test for the message and by the
throw path above (same helper as the batch handler, which has refused before).
The meter is cached for 60 s, so a preflight can run on free bytes up to a
minute old — the batch path already had that property, and the check is a guard
rail, not an accounting.

## Gates

- `npx vitest run src/shared/download.test.ts` → 12 passed (includes
  "1 chapter needs", `256.0 MB`, `10.0 MB`).
- `npx eslint src/main/ipc/index.ts` → exit 0.
- `npx tsc --noEmit -p tsconfig.node.json` → 0 errors.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors.
- Full suite → 1251 passed / 1 skipped.
