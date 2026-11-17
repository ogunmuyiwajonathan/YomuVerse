# Library controls (FR-LIB-13), 2026-11-16

The shelf could only be read. This adds the three controls the board asked for — a card-size
slider, a sort menu and filter chips with counts — and measures every one of them on the running
app. Two of the measurements changed the implementation, both recorded below.

Measured on engine **v2.4.2366**, window 1280 × 720 CSS at dpr 1.5, source Asura Scans, four titles
on the shelf. Screenshots carry real covers and titles, so they stay in the git-ignored
`docs/evidence-private/library-controls-20261116/`.

## What the reader sees

Above the grid: `All 4 · Unread 4 · Completed 1 · Downloaded 0` on the left, `Cards` with a range
slider and the sort menu on the right. The heading follows the filter (`All titles`,
`Unread titles`, `Completed titles`), and the count beside it reads `4 titles` unfiltered or
`4 of 4` filtered. The page subtitle states the sort (`Sorted by date added.`).

| Control | Behaviour |
| --- | --- |
| Cards | Five steps. **The right end is the shipped five-column shelf and it is the maximum**: the slider only makes covers smaller, 9 covers per row at the left end. |
| Sort | Date added (newest first, the engine's order), Title, Last read (newest first, never-read titles by date added), Unread count (high to low). |
| Unread | The engine's `unreadCount > 0` — the same number the card badge prints. |
| Completed | The **source's** series state (`COMPLETED`), not "I read it all" — see the note below. |
| Downloaded | **Inert** — disabled with `Downloads arrive in Stage 5`, because Stage 5 owns the download store. Pressing it changes nothing. |

All three choices are stored through the `uiPrefs` registry, so they survive a reload.

## Readings

Shelf at measurement time (engine ids, no titles):

| Engine id | Unread | Series state | Added (epoch ms) |
| --- | --- | --- | --- |
| 1416 | 349 | `UNKNOWN` | 1794910102000 |
| 1415 | 286 | `ONGOING` | 1794910091000 |
| 1801 | 201 | `COMPLETED` | 1794910091000 |
| 1764 | 282 | `UNKNOWN` | 1794843398000 |

**Sorts** (cards in rendered order):

| Sort | Order | Note |
| --- | --- | --- |
| Date added | 1416, 1801, 1415, 1764 | 1801/1415 share a second; the tie is broken by title, so the order is stable |
| Title | 1416, 1801, 1415, 1764 | |
| Unread count | 1416 (349), 1415 (286), 1764 (282), 1801 (201) | |
| Last read — nothing read | 1416, 1801, 1415, 1764 | Never-read titles fall back to date added |
| Last read — after one chapter of 1415 | **1415**, 1416, 1801, 1764 | The read title jumps to the front |

**Filters:**

| Chip | Cards | Heading | Count | Downloaded |
| --- | --- | --- | --- | --- |
| All | 4 | `All titles` | `4 titles` | — |
| Unread | 4 | `Unread titles` | `4 of 4` | — |
| Completed | 1 (1801) | `Completed titles` | `1 of 4` | — |
| Downloaded | — | — | `0` | disabled, `aria-pressed` never moves to it |

**Card size**, measured `gridTemplateColumns` at the shelf's real 968 px grid width, 20 px gaps:

| Slider | Tracks rendered | Card width | `aria-valuetext` |
| --- | --- | --- | --- |
| 2 | 9 | 90 px | 9 covers per row |
| 3 | 8 | 104 px | 8 covers per row |
| 4 | 7 | 121 px | 7 covers per row |
| 5 | 6 | 145 px | 6 covers per row |
| 6 (default) | 5 | 178 px | 5 covers per row |

**Persistence.** Set `sort = unread`, `filter = unread`, `size = 3` through the controls, read
`settingsGet().ui.viewPrefs` (`librarySort: unread`, `libraryFilter: unread`,
`libraryGridSize: 3`), then reloaded the window. After the reload the menu still read
`Unread count`, the Unread chip was still pressed, the slider was still at 3 and the grid still
rendered **8 tracks** under the heading `Unread titles`, with the cards in unread order.

## Two things measuring changed

**1. The slider promised a column it did not draw.** The first ladder used a 976 px reference width
(the `max-w-5xl` content box). The grid actually measures **968 px**, because the page's scrollbar
takes its gutter out of the same box. So the first implementation rendered 8 / 7 / 6 / 5 / 5
columns while its `aria-valuetext` said 9 / 8 / 7 / 6 / 5 — the screen read out a column that was
not there. The widths are now chosen against **960 px** (968 minus one more scrollbar's slack) and
render exactly 9 / 8 / 7 / 6 / 5 at 968 px, verified by counting the computed
`gridTemplateColumns` tracks. A unit test replays the same arithmetic, so the text and the CSS
cannot drift apart silently.

**2. A filter left the continue row above a list its title was not in.** The Completed view showed
one card under the heading `Completed titles` and, directly above it, a "Continue reading" card for
a different, ongoing title. The row is now rendered only while the filter is All.

## Why Completed means the series state

The first implementation read `unreadCount === 0` as "completed". Measurement showed that state can
never be reached by reading: `discoveryDetails` on 1416 answered `unreadCount 349` and **0**
`isRead` chapters after the app had read chapters locally, and the engine client exposes no
`updateChapter` mutation — this app never writes engine read state. A reading-based Completed chip
would have been a filter that matches nothing except titles with no chapters. The chip therefore
uses the state the source reports (`statusOf`), and its tooltip says `Series the source marks as
completed` rather than implying the reader finished it.

**One unit bug, also measured:** `inLibraryAt` arrives as **epoch seconds** (`1794910091`), not
milliseconds. It is normalised in `toLibraryEntry` (`libraryStamp`: ×1000 below 10¹², already-large
values passed through, `0`/garbage → `null`), so the sort works on one unit and the shelf reads
`1794910102000`.

## Not measured

- **A real completed-reading state.** None can exist until the engine's chapter-read write is
  wired up; see above.
- **A title with no `inLibraryAt`.** The engine returned the field on every row here; the null path
  is covered by unit test only.
- **The Downloaded filter doing anything.** There is no download store until Stage 5.

## Gates

`npm run typecheck` clean; eslint 0 errors on the ten touched files; `npx vitest run` **876 tests,
1 skipped, 1 failure** — the failure is `DiscoverRail.test.tsx`, which is red **only in the working
copy**: `DiscoverRail.tsx` is an uncommitted owner edit that swaps `[scrollbar-width:none]` for
`scrollbar-none` while the test still asserts the old class (`git show HEAD:` carries the class the
test wants). Running the suite without that one file: **870 passed / 1 skipped**. 22 of the
passing tests are the new `libraryView.test.ts`. `npm run build` OK.

Reading state was restored after the pass: the three probe titles were removed from the shelf (the
fourth predates this pass and was left), the one probe chapter entry and its pointer were deleted
(back to 15 chapters / 10 pointers), and the three view prefs were returned to `added / all / 6`.
