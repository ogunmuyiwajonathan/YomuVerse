# Reader surface colours, mode-aware keys, double-click fullscreen — 2026-11-07

Built and verified uncommitted against HEAD `d63ef9e`. Everything below was exercised in the
running Electron build; nothing is committed.

## What changed

### Reader background (surface behind the pages)

- New settings (both app-wide, like `fit`):
  - `reader.background`: `'default' | 'black' | 'light' | 'sepia' | 'custom'`, default `'default'`.
  - `reader.backgroundCustom`: CSS colour string, default `DEFAULT_CUSTOM_BACKGROUND` (`#334155`).
- `src/shared/reader/surface.ts` owns the colour logic: `READER_BACKGROUND_COLORS` (black
  `#000000`, light `#f4f4f5`, sepia `#8a6247`), `parseReaderColor` (hex 3/4/6/8, `rgb()`/`rgba()`,
  percentages rejected), `formatColor`, `colorToHex6`, `readerColorAlpha`, `withReaderColorAlpha`,
  `readerSurfaceColor` (returns `null` for `default` so the themed background shows through).
- `validateBackground` maps the legacy `'dark'` value to `'default'`; the custom value is validated
  with `parseReaderColor`, so an old settings file cannot load an invalid surface.
- The reader root gets `data-background` plus an inline `backgroundColor` only when the choice is
  not `default`; the drawer writes the setting through `setReader`.

### Custom colour editor (final layout)

- Presets are round swatches (`reader-settings-bg-default|black|light|sepia`), with a `Custom`
  chip (`reader-settings-bg-custom`) that carries the live custom colour dot.
- Selecting Custom opens `reader-settings-bg-editor`, laid out vertically:
  - a **64 × 64** native colour square (`reader-settings-bg-picker`) on top, under a `Colour`
    caption;
  - the **full-width mono colour field** (`reader-settings-bg-value`, 12 px type) directly below,
    under a `Colour code` caption;
  - the alpha slider (`reader-settings-bg-alpha`) and the hint line below that.
- The field accepts a draft: a half-typed value never touches the setting. Invalid text sets
  `aria-invalid="true"` and a danger border, and the square/alpha keep showing the last valid
  colour. A valid value commits immediately; alpha reuses the parsed value.
- Measured in the app at 1280 × 720: square 64 × 64 at y 841, field 327 × 29 at y 935 (i.e. below
  the square), editor 353 × 225. The drawer scrolls to the section.

### Double-click the middle third = fullscreen

- The scroller has `onDoubleClick`; controls (`button`, `a`, `input`, `textarea`, `select`,
  `[data-zone-ignore]`) and the left/right thirds never trigger it.
- In paged mode a middle **single** click is deferred by 250 ms before it toggles the drawer, so a
  double-click can cancel that timer and toggle fullscreen without a drawer flash.
- Double-click enters real fullscreen + cinema mode (`toggleFullscreen`), and leaves it again
  (`leaveFullscreen`) when already fullscreen or in focus mode. Works in strip and paged.

### Keys (mode-aware)

`src/shared/reader/keys.ts` builds the list from the effective view. Collapsed shows the first
**three** entries (`READER_KEYS_COLLAPSED = 3`); the drawer toggles the rest.

| View | Rows |
| --- | --- |
| Strip (`webtoon`) | Space (auto-scroll), F, ↑/↓ (pages), `[` / `]` (slower/faster), P/N (chapters), Ctrl +/−, Ctrl+0, Ctrl+wheel, Esc — 9 |
| Paged LTR | F, ←/→ (pages), P/N, zoom ×3, Esc — 7 |
| Paged RTL | F, →/← (pages), P/N, zoom ×3, Esc — 7 |

- Strip `↑`/`↓` scroll one page (0.9 × viewport, clamped) and pause auto-scroll.
- Paged `←`/`→` are direction-aware (`navigationFor(view)`): RTL flips them.
- `[` / `]` now change **auto-scroll speed** (previously chapters); `P` / `N` change chapters.
- The old ArrowUp/ArrowDown speed block in `useAutoScroll` is removed; navigation keys only pause.

## Verified in the running app (1280 × 720)

Background presets and custom, Magic Emperor `#/read/805?chapter=18055`:

| Choice | `data-background` | Computed background |
| --- | --- | --- |
| Default | `default` | `rgb(5, 11, 31)` (themed) |
| Black | `black` | `rgb(0, 0, 0)` |
| Light | `light` | `rgb(244, 244, 245)` |
| Sepia | `sepia` | `rgb(138, 98, 71)` |
| Custom `#1e4d39` | `custom` | `rgb(30, 77, 57)` |

Custom editor: typing `#123456` → `rgb(18, 52, 86)`; alpha 50 → `rgba(18, 52, 86, 0.5)`;
`notacolor` → `aria-invalid="true"`, setting and square unchanged; `rgb(200, 10, 20)` accepted,
picker value `#c80a14`. Invalid text no longer resets the square to black — it keeps the last valid
colour (fixed while rearranging the editor).

Double-click, paged (`4 / 31`) and strip:

- Paged middle double-click → `document.fullscreenElement` set, bar and scrubber gone,
  `reader-focus-exit` = “Show controls”, **no** settings panel after 900 ms (the deferred click was
  cancelled), page still `4 / 31`. Second double-click → fullscreen cleared, bar back, `4 / 31`.
- Left-third double-click → **no** fullscreen; the two single clicks turned pages `4 → 2`.
- Strip middle double-click → fullscreen + cinema; second → bar back.

Keyboard:

- Strip ArrowDown: `scrollTop` 1000 → 1639 (0.9 × 710), ArrowUp → 1001.
- `]` twice: drawer speed `23%` → `48%` (and persists).
- `N`: `chapter=18055` → `18056` (a 211-page chapter); `P`: back to `18055`, page `2 / 31`.
- Paged LTR: ArrowRight `2 → 3`, ArrowLeft `3 → 2`.
- Paged RTL: ArrowLeft `2 → 3`, ArrowRight `3 → 2`.
- Keys row count: strip 9, paged 7; collapsed 3 in each mode; RTL row reads `→ / ←`.

Verification caveats (environment, not app):

- Smooth `scrollBy({ behavior: 'smooth' })` does not animate in this occluded window, so the strip
  arrow measurement monkeypatched `matchMedia('(prefers-reduced-motion: reduce)')` to `matches:
  true`; `navigatePage` then uses `behavior: 'auto'`. Direct `scrollTop` and `auto` work normally.
- CDP mouse double-clicks **did** enter real fullscreen on this machine (unlike the earlier note
  about single CDP clicks), so the double-click path was verified end to end.

## Pages ahead removed; Settings → Reader rebuilt (same day)

The “Pages ahead” knob is gone from both surfaces, because it is an internal preload policy rather
than a reading preference.

- `settings.reader.preloadPages` is removed from the type, defaults and validator. A file written
  by an older build simply has an unknown key now and the validator drops it — no migration step.
  `pageWindow.ts` still keeps `DEFAULT/MIN/MAX_PRELOAD_PAGES` and its clamp; the reader always
  passes `DEFAULT_PRELOAD_PAGES` (3), so the mounted window is viewport + 1 behind + 3 ahead = 5.
- Reader drawer: the stepper row and its props/imports are gone.
- Settings → Reader: the “Pages kept ahead” slider is gone and the board is rebuilt to match the
  drawer's language:
  - reading mode is four selectable cards with the drawer's own glyphs (→, ←, rows, spaced rows),
    an accent border, a check mark and `focus-within` ring; radios stay `sr-only` for keyboard and
    keep their `settings-reader-mode-*` ids;
  - page fit is one three-column segmented row;
  - page brightness keeps its value and gains 30 % / 100 % end labels;
  - auto-scroll speed shows the **same percentage of the Fast cap** the reader bar and drawer show
    (2 → 5 %, 3 → 8 %), with `−` / slider / `+` and Slow/Fast captions; no px/s anywhere;
  - keep-awake is a `role="switch"` toggle.
  - Deliberately **no** background-colour control here: the surface stays a reader-drawer choice
    (it only makes sense next to the pages).

Verified in the rebuilt app (port 9375): no console errors; clicking “Vertical strip with gaps”
selects it (accent border + check); speed step 2 → 3 changes the header 5 % → 8 % and
`aria-valuetext` to “8 percent”; the Magic Emperor reader still mounts 31 pages, scrolls
(`scrollTop` 600), has no error state, and its drawer contains neither `reader-settings-preload`
nor the words “Pages ahead”.

## Gates (final, after the page-ahead removal and board rebuild)

- `npm run typecheck` — clean (node + web).
- `npx eslint` on the touched reader/settings files — clean.
- `npm test` — **556 passed, 1 skipped** (63 passed + 1 skipped files; the count grew from 528
  because other sessions landed their own suites alongside this work).
- `npm run build` — OK, 2496 modules; renderer JS 1,837.24 kB, CSS 74.31 kB.

## Screenshots

- `reader-background-custom.png` — drawer with the new square-above / code-below editor, custom
  `#1e4d39`, alpha 100 %.
- `reader-background-sepia.png` — sepia surface behind the paged reader.
- `reader-keys-strip.png` — strip keys expanded: 9 rows incl. Space, ↑/↓, `[` / `]`, P/N.
- `reader-keys-paged-rtl.png` — paged RTL keys expanded: 7 rows, page row reads `→ / ←`.
- `settings-reader.png` — Settings → Reader after the rebuild: mode cards, fit segmented row,
  brightness, speed percent, keep-awake switch; no Pages-ahead and no background row.

## Notes

- This round was built on top of the Discover commits (HEAD `eba6a7d` at the time of writing).
  Other sessions’ files were left untouched and uncommitted (`info/`, `package*.json`,
  `AppLayout.tsx`, `DetailsScreen.tsx`, `ScreenTransition.tsx`, zoom files, Discover evidence).
- The e2e data dir used for these measurements is
  `C:\Users\User\AppData\Local\Temp\yomu-e2e\data`; its `settings.json` is test data, not a
  fixture.
