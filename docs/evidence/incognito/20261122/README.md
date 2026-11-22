# Incognito reading (FR-LIB-08), 2026-11-22

Reading in incognito now records nothing. The Library toolbar has an **Incognito** chip, Settings →
Content has the same switch, and the reader shows a small **Incognito** pill while it is on. While
the flag is set the reader neither restores a saved position nor writes one: no resume point, no
Recent entry and no statistics. Turning it off restores the normal behaviour on the next page turn.

Measured on the running app (engine **v2.4.2366**, 1280 × 720 CSS) on a real 12-page chapter.
Numbers come from `window.api.settingsGet()` before and after real key-driven page turns, and from
the rendered DOM. No covers or titles are recorded here.

## What was measured

| Step | Observation |
| --- | --- |
| Library chip, initial state | `aria-pressed="false"`, text `Incognito`, tooltip "Read incognito: no progress, Recent entry or statistics is written" |
| Click chip | `aria-pressed="true"`, tooltip "Incognito is on: reading writes no progress, Recent entry or statistics"; `settingsGet().incognito === true` |
| Enter reader | Pill `Incognito` visible in the top bar; chapter opens at page **1 / 12** |
| Six `ArrowDown` page turns with incognito on | Page advanced **1 → 2 / 12**; `reading` JSON byte-for-byte unchanged; keys **8 → 8** |
| Toggle chip off | `settingsGet().incognito === false`, pill gone |
| Six `ArrowDown` page turns with incognito off | Page advanced **1 → 2 / 12**; `reading` changed, keys **8 → 9**, the chapter's saved row moved to `pageIndex: 2` |

The same flag is persisted in `settings.json` by both switches, so a restart keeps the choice.

## Implementation notes

- `useSettings.setIncognito(on)` paints first and then persists, like the other global switches.
- The reader checks the flag at the moment it would write (`useSettings.getState().incognito`), so
  flipping the chip mid-chapter takes effect on the very next page turn without a remount.
- `restoreProgress` is skipped while incognito: the chapter starts at its first page and the stored
  position is left as it was. The seed row for this chapter was page 1, so "skip restore" is proved
  by the code path rather than by a deeper saved-page measurement in this run.
- `finishReading` is skipped too: reaching the last page in incognito does not mark the chapter read.
- The Library chip is a switch (`aria-pressed`), not a navigation link; its tooltip names exactly
  what is not written.

## Limits

The `events` and `reading_time` tables still have no writer in this build, so DAT-02 ("no events
written while incognito") is currently satisfied trivially. When event/reading-time logging lands,
it must read this same `incognito` flag before every write; that slice should add its own evidence.
Statistics already derive from `reading` saves, so they are covered by the no-write rule today.
Unit coverage in this slice: `LibraryControls.test.tsx` 2 passed (chip states and tooltips).
`typecheck` clean apart from the pre-existing foreign `features/reader/ReaderSettingsPanel.tsx`
TS6133; eslint 0 on the touched files.
