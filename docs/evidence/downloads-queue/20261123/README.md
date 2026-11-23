# Stage 5 slice 1: the engine download queue is visible (FR-DL-01/02), 2026-11-23

The Downloads screen was a designed empty state. It now polls the engine's own queue every 3 s and
shows active/waiting chapters with position, state and progress, plus Start/Stop downloader and a
per-item Remove. Details chapter rows gained a download icon that queues one chapter. There is no
second queue in our database — the engine owns the files and the state.

Measured on the running app (engine v2.4.2366, 1280 × 720):

| Step | Result |
| --- | --- |
| `downloadsStatus()` on boot | `{ state: "STOPPED", queue: [] }` |
| `downloadsEnqueue(9601)` | ok; status became `STARTED` with one row: position 0, state `DOWNLOADING`, progress 0, chapter `9601 / Chapter 1` of manga 229 |
| `downloadsSet(true)` / `downloadsSet(false)` | both ok; queue survived the change |
| `downloadsDequeue(9601)` | ok; queue empty again |
| Downloads screen with an empty queue | one `empty-state` node, title "Nothing downloaded" |
| After enqueue (no reload) | empty state replaced by `download-9601`: "Revenge of the Iron-Blooded Sword Hound · Chapter 1#0 · DOWNLOADING · 0%Remove"; button "Stop downloader" visible |
| Per-item Remove | queue empty, empty state back |
| Details `#/manga/229` | `details-chapter-download-9601`, label "Download Chapter 1"; click queued the chapter and toasted "Queued for download" |

The probe chapter was dequeued and the downloader returned to `STOPPED` with an empty queue; no
download files were kept.

## Gates

`npm run typecheck` green on both projects; `npx eslint` 0 on the seven touched source files;
`npx vitest run src/main/engine/client.test.ts` 52 passed; `npm run build` green in 1.72 s.
