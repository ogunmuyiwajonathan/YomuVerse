# FR-SET-04 — Downloads settings that reach the file

Stage 5, slice 2. The Downloads section used to be a `NotInBuildBoard`; the engine now
has a real queue (slice 1), so the four settings the SRS assigns to it finally have
something to act on. This slice builds the board and makes every choice persist.

## What shipped

- `src/renderer/src/features/settings/DownloadsSettingsBoard.tsx` — four controls:
  - **Maximum concurrent downloads** — number input, 1..8, saved on every valid change.
  - **Download the next chapter automatically** — checkbox.
  - **Keep chapters after reading** — checkbox, with the storage consequence in its hint.
  - **Compress downloaded chapters** — checkbox.
  Every control paints the new value first and then writes the whole `downloads` profile
  through `window.api.settingsSet`, so a failed save shows the old value on the next load
  rather than leaving the UI lying. A link leads to **Data & storage** for the folder.
- `src/shared/settings.ts` — `maxConcurrent` is clamped with
  `Math.min(8, Math.max(1, Math.trunc(...)))`, so a hand-edited `settings.json` or a
  scripted write cannot put the field outside the input's own range.
- `src/renderer/src/features/settings/SettingsScreen.tsx` — `case 'downloads'` returns the
  board instead of the not-in-build note.
- `src/shared/settings.test.ts` — three tests: defaults, clamp (`0 → 1`, `40 → 8`,
  `2.7 → 2`, `'many' → 2`), and boolean round-trip.

## Live checks (engine v2.4.2366, Electron renderer over CDP)

| Step | Result |
| --- | --- |
| Open Settings → Downloads | All four controls, headings and the storage link render (`board.json`) |
| `downloadsSetCompose=...` toggle compress | `settings.json` shows `"compress": true` (`toggle.json`) |
| Write `maxConcurrent: 40` through the API | Reads back `8` (`clamp.json`) |
| Set 3, quit the app fully, relaunch | `settingsGet().downloads.maxConcurrent === 3` (`persisted.json`) |
| Restore defaults | `2 / false / true / false` (`restored.json`) |

The engine has no GraphQL field for downloader concurrency, so the board presents the
value as the profile preference it is; queue behaviour still follows the engine's own
worker. That limitation is stated in the row's copy, not hidden.

## Gates

- `npx vitest run src/shared/settings.test.ts` — 21 passed.
- `npx eslint` on the board, screen and settings files — 0 problems.
- `npm run typecheck:node` and `npm run typecheck:web` — green.

## Captures

- `board.json` — controls found by test id, labels and values.
- `toggle.json` — API read-back and the on-disk `settings.json` downloads block.
- `clamp.json` — 40 written, 8 read.
- `persisted.json` — app restart read-back.
- `restored.json` — defaults after the check.
