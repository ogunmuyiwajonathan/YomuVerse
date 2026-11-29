# Downloads UI polish

Owner, 2026-11-29: "make the ui for download nice". Before: each tab repeated its own heading
under the tab bar, the empty state was a single small line in a tall box, and the Downloaded card
was a full-width list of chapter strings with a large empty right side.

## What changed (`src/renderer/src/features/downloads/DownloadsScreen.tsx` only)

- Removed the duplicated in-panel headings; the tab bar already names the section and carries the
  counts. Accessible `sr-only` headings keep the sections labelled.
- Empty states: a centred Download glyph, a clear sentence and one line of guidance, instead of a
  lone 12 px line.
- Downloading rows: a status pill (`Downloading` / `Queued` / `Failed`, warning-coloured on error),
  tabular `#position · %`, a thicker 6 px progress track, actions in their own bottom row, and
  `p-4` cards with a subtle border and hover state.
- Downloaded cards: title and a chapter-count pill on one line, chapters as wrapped `#N` chips
  (with the full chapter name in the tooltip) filling the card width, instead of a narrow list.

No behaviour changed: tabs, queue polling, retry/reorder/remove, and the real downloaded-chapters
query are untouched.

## Measured

CDP 9408, 1280×719, screenshots before/after on both tabs:

- Downloading (empty): before = heading + "0 chapters" + one small centred line in a 119 px box;
  after = icon + "Nothing in the queue right now." + "Download a chapter from any manga and it
  will show up here." in the same panel, without the duplicate heading.
- Downloaded: before = repeated heading + full-width card with an 8-line left-aligned list; after
  = one card with an `8 chapters` pill and eight `#N` chips wrapping across the card. Equal card
  width to the panel, no horizontal overflow in either tab.

Screenshots: `dl-before.png`, `dl-before-downloaded.png`, `dl-after.png`, `dl-after-downloaded.png`
in `%TEMP%\opencode` (evidence images are not committed).

**Not captured:** a live screenshot of a *populated* Downloading row. Two enqueue probes returned
`{ok:true}` with a `DOWNLOADING` queue entry, but the small test chapters finished before the next
poll, so the row was gone when the screenshot ran. The row's classes and handlers are covered by
eslint and tsc, not by that visual.

## Gates

- `npx eslint src/renderer/src/features/downloads/DownloadsScreen.tsx` → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors.
