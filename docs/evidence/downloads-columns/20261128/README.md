# Downloads: Downloading / Downloaded tabs

Owner, 2026-11-28: "2 tabs like how extensions have extensions and repo tabs so should download
which is downloaded and downloading". This replaces an interim side-by-side two-column layout
with the same tab pattern Extensions uses (role=tablist / tab / tabpanel, counts in the labels).

## What changed

- `src/shared/download.ts` — `groupDownloaded(chapters)` groups stored chapters by manga, sorts
  groups by title and chapters by number. Two tests.
- `src/renderer/src/features/downloads/DownloadsScreen.tsx`:
  - a second query (`['downloads','stored']` → `window.api.downloadsDownloaded()`, 5 s) sits beside
    the queue query; writes invalidate both by prefix;
  - a **Downloading** tab (queue items whose state is not `FINISHED`, with their original queue
    position, progress, Up/Down, Retry on `ERROR` and Remove) and a **Downloaded** tab (one card
    per manga with chapter count and an ordered chapter list from the engine's `isDownloaded`
    record); the label counts are `activeQueue.length` and `storedChapters.length`;
  - the all-empty state only shows when both sources are empty — eight stored chapters with an
    empty queue must not render "Nothing downloaded".

The Downloaded source is the real engine query from commit `5d18d20`, not a split of the queue:
the queue empties on Clear/restart while the files stay.

## Measured live

CDP 9408, 1280×719, engine v2.4.2366, `#/downloads`:

| check | before clicking | after clicking Downloaded |
| --- | --- | --- |
| `aria-selected` | Downloading `true`, Downloaded `false` | Downloading `false`, Downloaded `true` |
| panel labelled by | `downloads-tab-downloading` | `downloads-tab-downloaded` |
| visible panel | Downloading present, Downloaded absent | Downloading absent, Downloaded present |
| manga groups shown | 0 | **1** |
| tab label counts | `Downloading0`, `Downloaded8` | unchanged |

Geometry: tab bar `x 288, y 194, w 968, h 32`; Downloading tab `135×32`, Downloaded tab `132×32`
— equal heights, 4 px gap; panel `x 264, y 226, w 1016` (its `px-6` puts the inner content at
`x 288`, aligned with the tab bar). Document `1280/1280` — no horizontal overflow.

The live state is the one where `downloadsStatus().queue` had 0 items and
`downloadsDownloaded()` returned 8 chapters — the exact case where a queue-based column would
have shown nothing.

**Not measured live:** a resize sweep below 1024 px. The earlier two-column layout measured
476 px panels at 1280×719; with tabs the width rule no longer applies, so that number is not
carried over.

## Gates

- `npx vitest run src/shared/download.test.ts` → **16 passed**.
- `npx eslint` on the three touched source files → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors. (An earlier pass had a missing `)` after the
  map body; fixed and re-run.)
