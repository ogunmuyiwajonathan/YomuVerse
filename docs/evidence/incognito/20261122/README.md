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

## Follow-up: the bar keeps its room (2026-11-22)

With the pill on, the reader's **Full screen** button met the page group pinned to the bar's centre:
at 1280 × 720 the button spanned **561–608** while `‹ 1 / 12 ›` spans **580–700**. The button no
longer floats on `mx-auto`, and it spends its short label only while incognito needs the room:

| State | Label | Button | Pill | Page group | Overlap |
| --- | --- | --- | --- | --- | --- |
| Incognito off | `Full screen` | 102 × 29 at 365–466 | — | 580–700 | false |
| Incognito on | `F` | 46 × 29 at 474–520 | 365–462 | 580–700 | false |

OS shot `os-reader-20261122.png` (desktop capture, real caption strip): header `#0A132E` against
caption `#0A142F`, and the native minimise / maximise / close buttons clear of the bar's right end.

One more measurement changed the reader: a 12-page chapter whose images took about 2 s to arrive
saved **page 1** over a stored **page 2**, because the mount-time save beat the resume effect.
`saveCurrentPage` now waits for that chapter's restore decision (`restoredForRef`). After the
change, walking to **3 / 12**, leaving and reopening restored **3 / 12** (`scrollTop` 17091).
Incognito was left off afterwards.
