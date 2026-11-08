# Reader bar cleanup, per-title view reset, and a crash guard — 2026-11-05

Working-tree evidence for three changes: the reader bar no longer owns the auto-scroll speed
control, two not-yet-built actions are visible as honest demos, and “Reset to default” now really
falls back instead of re-applying the value it was meant to forget. A main-process console guard
is included because the previous built-app run died on `EPIPE` before any screenshot could be
taken.

## 1. Speed moved out of the reader bar (FR-RDR-11)

The bar used to carry a `Speed N%` pill with its own popover and slider
(`reader-speed-button`, `reader-speed-panel`, `reader-speed-slider`). All of it is gone:

- state `speedOpen`, the `speedMenuRef`, and the click-outside effect;
- the whole `{readerMode === 'webtoon' && …}` popover block;
- the `setSpeedOpen(false)` call in the gear handler.

The bar now keeps zoom, fit, the two demos below, and the gear. The one speed control is the
drawer’s **Speed** row (`reader-settings-speed-value` / `reader-settings-speed-slider`), which was
already wired and is unchanged. `READER_SPEED_PRESETS` is still used by the status pill and the
drawer; `READER_SPEED_STEPS`, `speedStepToPxPerSecond` and `speedFromSliderInput` are no longer
imported by `Reader.tsx`.

Auto-scroll still starts and pauses from the drawer, and the running-status pill
(`reader-autoscroll-status`) still reports `Auto-scroll · N% · Space bar to pause`.

## 2. Demo Download and Bookmark buttons

The bar shows the two actions a reader expects once the Downloads stage and the bookmarks stage
land. They are **presentational only** — a click writes nothing and shows a transient
`role="status"` line for 2.4 s (`Element is coming in a later stage.`), so there is no fake
success.

| Test id | Icon | Label / title | Demo flag |
| --- | --- | --- | --- |
| `reader-download` | `Download` | Download chapter — coming soon | `data-demo="true"` |
| `reader-bookmark` | `Bookmark` | Bookmark page — coming soon | `data-demo="true"` |

Toast: `reader-demo-toast`, `role="status"`, `aria-live="polite"`, positioned under the bar. The
timeout is cleared on unmount so a fast navigation cannot set state after the reader is gone.

**Handoff contract for Session 1:** keep the ids and `data-demo` until the real handler exists,
then drop `data-demo` and delete `announceDemo`. Download belongs to the Downloads stage; Bookmark
to the bookmarks stage. The handoff note also lives at
`C:\Users\User\.opencode\plan\session-1-handoff.md`.

## 3. Per-title view: “Reset to default” is no longer a no-op (FR-RDR-35/41)

**Bug.** `changeView` wrote the chosen mode/direction/gaps into *both* the per-title map and the
global settings, and a once-per-title effect copied the resolved view back into the globals. Reset
then computed `smartDefaultView(genres) ?? view` — but `view` was the global value the reader had
just overwritten, so Reset re-applied the choice it was supposed to forget. A saved title also
leaked its view into the app-wide default.

**Fix.** The effective view is derived on every render, never written back:

1. this title’s saved choice: `reader.perTitle[${sourceId}:${mangaId}]`;
2. the genre default: strip for manhwa/manhua/webtoon, paged RTL otherwise;
3. the app-wide view from Settings → Reader.

- `globalView` memo holds step 3.
- `view = resolveTitleView(perTitle[titleKey], mangaGenres, globalView).view`.
- `applyView(next, perTitleNext)` keeps the page/fraction anchor capture and pauses a running
  strip scroll, but writes only `{ perTitle: perTitleNext }`.
- `changeView` writes `{ ...perTitle, [titleKey]: next }`.
- `resetTitleView` deletes the entry and calls `applyView(resolveTitleView(null, mangaGenres,
  globalView).view, rest)`; the next render falls through to the genre default, else the global.
- The once-per-title effect and `appliedViewForRef` were deleted.
- Auto-scroll’s `enabled` now reads the effective `view.mode`, so a title saved as paged stays
  manual even when the app-wide default is a strip.

Genres are read before the view so the derivation works during render; `fetchedGenres` is still
tagged with its manga id, so a late answer for another title can never change this one.

Tests added to `src/shared/reader/modes.test.ts`:

- “does not resurrect the saved choice after reset (the old no-op bug)” — a `mangadex:739`
  paged-LTR pick wins first; after deleting the entry, a `Manhwa` title resolves to
  `{ view: strip, source: 'smart' }`.
- “keeps one title’s saved choice out of the global default” — a saved title reports `saved`, an
  untagged title reports `global`, and a different tagged title reports `smart`.

## 4. Main-process `EPIPE` guard (SYS-09)

The earlier launch died behind “A JavaScript error occurred in the main process — Uncaught
Exception: Error: EPIPE: broken pipe, write” when the launching shell closed while Electron kept
writing status lines. `src/main/consoleGuard.ts` installs one `error` listener on `stdout` and
`stderr` that swallows **only** `EPIPE` and rethrows every other stream error; null streams are
tolerated. `installConsoleGuard()` runs in `src/main/index.ts` before the first status line.
`src/main/consoleGuard.test.ts` covers swallowed `EPIPE`, rethrown `EACCES`, and null streams.

## Gates (working tree, HEAD `d63ef9e`, not committed)

- `npm run typecheck` — node + web clean.
- `npx vitest run src/shared/reader/modes.test.ts src/main/consoleGuard.test.ts` — 2 files,
  **20 passed**.
- `npx eslint` on `Reader.tsx`, `modes.test.ts`, `consoleGuard.ts`, `consoleGuard.test.ts`,
  `main/index.ts` — clean.
- `npm test` — **505 passed, 1 skipped** (57 passed files + 1 skipped, 58 total).
- `npm run build` — OK, 2494 modules (`out/main/index.js` 128.07 kB, renderer CSS 72.43 kB,
  renderer JS 1,806.70 kB).

## Files

- `src/renderer/src/features/reader/Reader.tsx`
- `src/shared/reader/modes.test.ts`
- `src/main/consoleGuard.ts`, `src/main/consoleGuard.test.ts`, `src/main/index.ts`

## Not committed

Everything above is uncommitted on purpose. Other sessions also have working-tree changes
(`info/`, `package*.json`, `AppLayout.tsx`, zoom files); a future commit must stage only the files
listed here.
