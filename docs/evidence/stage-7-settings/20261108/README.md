# Recent dashboard — evidence (2026-11-08)

Built-app evidence for commit `2f5a8d7` (`feat(recent): dashboard with chapter progress and an activity timeline`).

| File | What it shows |
|---|---|
| `12-recent-150.png` | `/recent` at 150 % scaling with real saved progress: the **Recently read** row of six covers (time chip, chapter line, one bar per chapter) above the **Activity** timeline grouped by day. The counter reads 6 of 19, so the row is capped and the timeline carries the rest. |
| `13-recent-100.png` | The same screen at 100 % (`--force-device-scale-factor=1`). The window reopened at its remembered 1280 CSS width, so this is a density comparison rather than a full-width capture. |

What the numbers mean:

- The bar is **chapter progress** — `pageIndex / totalPages` of the chapter in that row — and is labelled that way ("10% of this chapter", "Chapter finished", "Not started here"). It is never presented as how much of the title is read; the app has no page count for unopened chapters.
- **Activity** is one row per saved chapter, newest first, grouped under Today / Yesterday / a date. A row whose title has not loaded yet keeps the honest "Not loaded — open to refresh" wording and its id (`Manga #1`) instead of inventing a name; every row shares the existing `['details', mangaId]` query, so a title fetched by the cover row is reused.
- `ChapterProgress` now stores the chapter number it was saved with, so the timeline can name "Ch 12" after that chapter stops being the last-read one. Legacy rows read `null` and the row falls back to the chapter id.
