# FR-DL-05 — a dropped comic archive reads offline (2026-11-25)

Engine v2.4.2366 has no local source: `GET /api/v1/local` answers 404 and the schema has no
`local` type, query or mutation. The SRS fallback therefore applies: the app unpacks a `.cbz`/`.zip`
itself and serves the pages over its own `yomu-local:` scheme.

Everything below was measured on a running dev build (CDP port 9386, engine v2.4.2366), not on a
fixture harness, with the archive folder deleted first so the unpack is cold.

## Fixture

A generated archive, so no real title or artwork enters git:

| entry | bytes | pixels |
| --- | --- | --- |
| `readme.txt` | 9 | — (not a page) |
| `2.png` | 75 | 2 × 2 |
| `10.png` | 75 | 10 × 10 |

Two distinct pixel sizes make the reading order observable: a lexical sort would put `10.png`
first, a natural sort puts `2.png` first.

## Drop

Native drag through CDP `Input.dispatchDragEvent` (`dragEnter` → `dragover` → `drop`) with the real
file path at the window centre (640, 360) while the shell was on `#/library`.

| measurement | value |
| --- | --- |
| hash before | `#/library` |
| hash after | `#/local/read/4a209abe7316ee89` |
| drop → route change | 107 ms |
| drop → first page painted (`naturalWidth > 0`) | 134 ms |

The id is the first 16 hex characters of the archive's SHA-1, so the same file always lands in the
same folder.

## Order and paging

| page | served name | natural size | source entry | header |
| --- | --- | --- | --- | --- |
| 1 | `0001.png` | 2 × 2 | `2.png` | `synthetic cbz — 1 / 2` |
| 2 | `0002.png` | 10 × 10 | `10.png` | `synthetic cbz — 2 / 2` |

Next: 27 ms between click and the second page reporting `naturalWidth 10`. Escape returned
`#/local/read/4a209abe7316ee89` → `#/library` in 223 ms.

## What a drop refuses

Dropping `not-a-comic.txt` kept the hash at `#/library` and showed one toast:
`That file is not a .cbz or .zip` / `Drop a comic archive; folders are not supported yet.`

## On disk

`<Documents>/yomuverse/local-archives/4a209abe7316ee89/`

| file | bytes |
| --- | --- |
| `0001.png` | 75 |
| `0002.png` | 75 |
| `archive.json` | 24 (`{"name":"synthetic cbz"}`) |

Two image entries in, two pages out; the text entry was skipped.

## Gates

| gate | result |
| --- | --- |
| `vitest` (archives / shared local / csp) | 19 passed (5 + 3 + 11) |
| `eslint` (touched paths) | 0 problems |
| `tsc -p tsconfig.web.json` | clean in the worktree; at this commit the only errors are the ones HEAD already carries from parallel uncommitted slices (missing `ScreenTransition`, `suggestExtensions`, `getPathForFile`, novel category bridges) — this commit adds none |
| `tsc -p tsconfig.node.json` | 1 error, not from this change: `TS6133 'saveWindowBounds' is declared but never read` at `src/main/index.ts:26`, an uncommitted hunk belonging to a parallel window-bounds change. HEAD's `src/main/index.ts` does not contain that import, and this commit does not include it. |
