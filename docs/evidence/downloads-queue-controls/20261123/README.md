# FR-DL-02 / FR-DL-07 — the queue can be worked, not just watched

Stage 5, slice 3. Slice 1 showed the engine's queue; this slice makes it a working list:
batches, reordering, retry, clear with Undo, and a free-space check before anything is
queued.

## What shipped

- `src/shared/download.ts` — pure helpers with unit tests: `DOWNLOAD_BATCH_LIMIT = 20`,
  `DOWNLOAD_RESERVE_BYTES = 256 MB`, `CHAPTER_BYTES_ESTIMATE = 20 MB`,
  `freeSpaceFor(count, freeBytes)` (refusal names the sizes), `nextUnread`,
  `moveTarget`, `summarizeQueue`.
- `src/main/engine/client.ts` — three engine mutations:
  `enqueueChapterDownloads(input: { ids })`, `reorderChapterDownload(input: { chapterId, to })`,
  `clearDownloader`, all through the existing retry path.
- `src/main/ipc/index.ts` —
  - `downloads:enqueue-many` validates a non-empty array of unique positive integers,
    refuses more than 20, then measures free space before writing the queue: refusing with
    "Not enough free space: 1 chapter needs about 20.0 MB plus a 256.0 MB reserve…" beats a
    chapter that dies halfway through.
  - `downloads:reorder` validates a zero-based target.
  - `downloads:clear`.
- `src/shared/api.ts` + `src/preload/index.ts` — `downloadsEnqueueMany`,
  `downloadsReorder`, `downloadsClear`.
- `DownloadsScreen` — each row has **Up**, **Down**, **Retry** (dequeue then enqueue) and
  **Remove**; Up is disabled on the first row and Down on the last; a summary line reads
  "1 downloading · 4 waiting". **Clear queue** empties it and raises an Undo toast
  (FR-UI-06: reversible, so no confirmation dialog), re-queuing the same ids and resuming
  the downloader only if it was running.
- `DetailsScreen` — **Next 5 unread** (`details-download-next-unread`) queues
  `nextUnread(chapters, 5)` as one batch and toasts how many were queued.

## Unit tests

`src/shared/download.test.ts` — 12 passed: batch limit, free-space math and message,
`nextUnread` skipping read/downloaded rows, `moveTarget` bounds, `summarizeQueue` counts.

## Live checks (engine v2.4.2366, CDP on the running app)

| Step | Result |
| --- | --- |
| `discoveryDetails(229)`, `downloadsEnqueueMany([9601..9605])` | `{ queued: 5 }`; positions 0–4 `QUEUED` (`queue.json`) |
| `downloadsReorder(9601, 1)` | engine order `[9602, 9601, 9603, 9604, 9605]` |
| `downloadsEnqueueMany` with 21 ids | refused: "at most 20 chapters per batch" |
| `downloadsClear()` | queue empty, engine `STOPPED` |
| UI: Download screen with the batch | 5 rows, summary "1 downloading · 4 waiting", Up disabled on first and Down disabled on last (`ui.json`) |
| UI: row **Down** on 9601 | next poll shows `[9602, 9601, …]` and row 9602 first |
| UI: **Clear queue** | empty state, toast "Queue cleared / 5 chapters left the queue / Undo" |
| UI: **Undo** | ids re-queued; the one chapter that had *finished* meanwhile correctly does not return to the queue |
| Details: **Next 5 unread** | toast "Queued 5 chapters" |

The live run also downloaded chapters 9601–9603 for real: each has 12 page files plus
`ComicInfo.xml` under
`downloads/mangas/<source>/<manga>/Chapter N/`,
and `discoveryDetails(229)` reports `isDownloaded: true` for them. That makes the
offline-reading check (FR-DL-03) possible in the next slice: `https://asurascans.com`
timed out at the same time.

One honest note from the Undo run: a chapter that finished while the Undo toast was up
does **not** reappear in the queue — correct behaviour, because it is no longer queued,
it is on disk. The screen's rows and the engine's queue agree again on the next poll.

## Gates

- `npx vitest run src/shared/download.test.ts` — 12 passed.
- `npx eslint` on the changed renderer/main/shared files — 0 problems.
- `npm run typecheck:node` and `npm run typecheck:web` — green.
- `npx vitest run src/shared/settings.test.ts` — 21 passed (unchanged by this slice).

## Captures

- `queue.json` — enqueue, reorder, clear, limit refusal and the finished-chapter behaviour.
- `ui.json` — rows, summary, disabled arrows, clear toast and Undo result.
