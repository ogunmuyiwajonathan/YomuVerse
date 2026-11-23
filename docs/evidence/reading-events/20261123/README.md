# Reader events and reading time (FR-RDR-24 / FR-STAT-04/05, DAT-02), 2026-11-23

The `events` and `reading_time` tables existed since the first migration but had no writer. The
reader now records one `chapter_opened` when a chapter's pages are ready, one `chapter_read` when
its last page is reached, and whole seconds of visible reading time per local day. Both writes go
through main and are rejected there when Incognito is on; the renderer also skips them.

Measured on the running app (engine v2.4.2366, 1280 × 720 CSS) with a real 12-page chapter. Only
counts and keys are recorded here.

## What was measured

| Check | Result |
| --- | --- |
| Reader opened a chapter | `events` grew to **5** rows, all `chapter_opened`, keys `source:manga` / `source:manga:chapter` (deep links have an empty source, hence keys like `:229`) |
| ~14 s of reading, then leaving the reader | `reading_time` gained rows: `2026-11-23 / :229 / 9 s` and `2026-11-23 / <other source>:1751 / 9 s` |
| Incognito ON, both bridges called directly from the renderer (`statsEventRecord`, `statsReadingAdd`) | Both calls returned; **no** `guard:test` row appeared in either table — DAT-02 holds at the IPC boundary even when a caller lies |
| Incognito restored | `settingsGet().incognito === false` after the probe |

Page-level scrolling is deliberately **not** an event (SRS 5.4); only chapter boundaries and
accumulated seconds are written.

## Implementation notes

- `src/shared/readingLog.ts` is a pure clock: it accumulates whole seconds only while the window
  is visible, focused and either interacting or auto-scrolling, pauses after two minutes idle, and
  caps a single segment. `src/shared/readingLog.test.ts` covers the clock maths.
- `src/renderer/src/features/reader/useReadingLog.ts` owns the clock and the once-per-chapter event
  flags, and calls the two bridges. It is mounted from `Reader.tsx`; a chapter opened while
  incognito is marked handled without a write, so turning the flag off later cannot resurrect it.
- `src/main/stats/service.ts` inserts events and upserts `reading_time` seconds with
  `ON CONFLICT(day, manga_key) DO UPDATE SET seconds = seconds + excluded.seconds`.
- The IPC handlers validate every field and call `settingsService().get()` before either write, so
  a stale renderer cannot record a private session.
- Renderer keys use the same `source:manga` and `source:manga:chapter` forms as `settings.json`
  progress, so events join history rows.

## Gates

`vitest` 33 passed across `src/main/stats/service.test.ts`, `src/shared/readingLog.test.ts` and
`src/shared/stats.test.ts`; eslint 0 on all ten touched source files; typecheck clean apart from the
pre-existing foreign `features/reader/ReaderSettingsPanel.tsx` TS6133; build green.
