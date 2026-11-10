# Banner headers, 80–150 % UI zoom, and Browse auto-search

Built-app evidence for commits `15a56e5` (banner headers, Recent poster cards, Browse auto-search) and `d92f0d0` (UI zoom).

## What changed

- **One banner pattern for every header screen.** `PageBanner` paints the moonlit artwork under the
  page identity, fading into `--color-bg` by the filter row, and `ScreenHeader` sits the icon tile,
  `h1`, subtitle, meta and actions on top. Extensions, Statistics, Library, Updates, Downloads and
  Categories drop `TopBar` and use a 190 px banner plus an invisible `WindowBar` drag strip; Recent
  keeps the same art with its poster-card dashboard. The native caption buttons stay clear because
  `WindowBar` keeps its 64 px strip / 160 px reserve at every zoom.
- **Zoom 80–150 %** (`Ctrl` + `=` / `Ctrl` – / `Ctrl` `0`, `Ctrl` + wheel, persisted as
  `settings.uiZoom`, step 10 %). The reader forces 100 % without writing the preference and restores
  the saved zoom on exit.
- **Browse auto-search** commits a typed query 400 ms after typing stops, without pressing Search;
  Enter and the Search button still submit immediately, and the button stays visible.

## Files

| File | What it shows |
|---|---|
| `shell-80.png` | Real OS window at 80 % zoom on Extensions: banner art, no `TopBar`, caption buttons aligned, sidebar expanded. |
| `shell-100.png` | Same window at 100 %: caption strip and banner height unchanged, caption buttons aligned. |
| `shell-150.png` | Same window at 150 %: collapsed sidebar, caption buttons still aligned; the caption strip stays 64 device px. |
| `recent-80/100/150.png` (+ `-bg`) | Recent poster dashboard at all three zooms; the `-bg` plate is the same frame with the header text made transparent, used for the contrast measurement. |
| `extensions-80/100/150.png` (+ `-bg`) | Extensions banner header and tab row at all three zooms. |
| `statistics-80/100/150.png` (+ `-bg`) | Statistics banner header. |
| `library-80/100/150.png` (+ `-bg`) | Library banner header. |
| `updates-80/100/150.png` (+ `-bg`) | Updates banner header. |
| `browse-100.png` | Browse in Search mode at 100 % after a typed query (`solo`) auto-committed; Search button still visible. |
| `browse-150.png` | Same at 150 %: cards reflow, controls stay usable. |

## Contrast on rendered pixels

Method: make the header text colour `transparent` in the live page, capture the same frame, then
sample the pixels each text box covers (2 px grid, inset 2 px) and take the brightest one as the
worst case. Ratios are WCAG 2.1 against the text colour; AA needs 4.5:1 for normal text (all header
copy is 12–24 px, none of it bold-large except the h1, which needs 3:1). Text colour is white
`#ffffff` for the `h1` and `ScreenHeader` subtitle, `#9fb0d8` for `Recent`'s subtitle/meta and the
count chip.

| Screen | Element | 80 % | 100 % | 150 % |
|---|---|---|---|---|
| Recent | h1 | 18.71 | 17.53 | 18.08 |
| Recent | count chip | 7.03 | 7.19 | 7.02 |
| Recent | subtitle | 6.75 | 7.47 | 7.58 |
| Recent | meta | 7.56 | 7.88 | 7.90 |
| Extensions | h1 | 17.09 | 17.29 | 17.43 |
| Extensions | subtitle | **5.55** | 13.44 | 13.73 |
| Statistics | h1 | 17.03 | 17.76 | 18.08 |
| Statistics | subtitle | 14.52 | 16.21 | 16.46 |
| Statistics | meta | 7.56 | 7.88 | 7.90 |
| Library | h1 | 17.12 | 17.91 | 18.08 |
| Library | subtitle | 16.37 | 16.21 | 16.52 |
| Updates | h1 | 17.12 | 17.76 | 18.07 |
| Updates | subtitle | 14.94 | 16.21 | 16.52 |

Everything passes AA; the lowest value is the long Extensions subtitle at 80 % (5.55:1 on
`#5D6A75`, where the line crosses a bright cloud). The subtitle is therefore solid `text-text`
rather than `text-text-muted`: with the muted colour the same run measured 2.56:1 and failed.
`Recent` keeps its muted subtitle and meta, which pass at every zoom (6.75–7.90).

Chrome colours: `--color-accent #2ea8ff` (7.6:1 on `--color-bg #050b1f`) draws the selected tab
underline and `--color-danger #ff5c72` (6.5:1) draws the update dot. No update dot exists in this
data set (no unread chapters), so its colour is pinned by token rather than by a screenshot.

## Zoom behaviour, measured live

| Step | Result |
|---|---|
| `Ctrl` `0` | 100 %: viewport 1280 CSS px, dpr 1.5, `--ui-zoom: 1`. |
| `Ctrl` `+` ×5 | 150 %: viewport 853 CSS px, dpr 2.25, sidebar collapsed; OS caption strip still 64 device px (`shell-150.png`). |
| `Ctrl` `–` ×8 | 80 %: viewport 1600 CSS px, dpr 1.2, sidebar expanded; caption strip still 64 device px (`shell-80.png`). |
| Persistence | `settingsGet()` returns `uiZoom: 0.8` after the 80 % run; relaunch restores it. |
| Reader isolation | At 80 %, `#/read/000000` runs at 100 % (dpr 1.5, `--ui-zoom: 1`); leaving to `#/library` restores dpr 1.2 and 80 %, and the saved setting stays `0.8`. |

The zoom value is clamped to 0.8–1.5 in `settings.ts`; the HUD pill (`Zoom NN%`) is a `role="status"`
that fades out after the step.

## Browse auto-search

Instrumented run on the built app (100 %, Asura Scans, Search mode). The field was cleared with real
key events, then `zzqx` was typed one character at a time:

- input events landed at 33, 183, 324 and 476 ms after the first key;
- the result list yielded to the skeleton at **940 ms**, i.e. **464 ms after the last keystroke**
  (the 400 ms debounce plus one render/fetch turn) — one commit, no second request;
- `No results for “zzqx”` then rendered in the empty state, with no Search press;
- after blurring and toggling the view, the field still read `zzqx`, proving the draft lives in
  React state (not just the DOM).

The Search button stays visible throughout (`browse-100.png`), and the old centred "All titles
loaded" line is gone. Enter and the button still submit immediately via the form handler.

## Gates

- `vitest run`: 703 passed, 1 skipped (PageBanner/ScreenHeader tests included).
- `typecheck:web` and `typecheck:node`: 0 errors. `eslint`: 0 errors (2 pre-existing warnings). `electron-vite build`: OK.

## Notes / gaps

- Commits: `15a56e5` (banner/cards/auto-search) and `d92f0d0` (zoom).
- `150 %` is the reference scaling the OS window shots use; the in-app zoom reaches the same dpr by
  scaling the renderer, which is why the caption strip is counter-scaled.
- The red update dot has no data to render in this profile; it is verified by token contrast.
