# Top bar at 90 % (64 px → 58 px)

Owner, 2026-11-27/28: "remove the top bar to 90% of its original so we can be able to read the
mangas better". The reader bar was 64 px; 90 % is 57.6, rounded to **58 px**, giving six more
pixels to the pages.

## What changed

- `src/shared/config.ts` — `TOP_BAR_PX = 58`. This is the single source for the native
  `titleBarOverlay.height` (`src/main/index.ts`), `WindowBar` (every shell screen), the sidebar's
  logo strip and the manga reader's own bar, so the caption buttons and the renderer cannot drift
  apart (D-43/D-56).
- `src/renderer/src/features/reader/Reader.tsx` — the bar no longer uses Tailwind's fixed `h-16`;
  it sets `height: calc(58px / var(--ui-zoom, 1))` like `WindowBar`, so the strip stays 58 px at
  every UI zoom. `BAR_PX` still drives the page's top offset, so the page column starts below the
  shorter bar automatically.
- Doc comments in `Reader.tsx` and `TopBar.tsx` no longer claim 64 px.

## Measured

Fresh app launch (so `titleBarOverlay.height` was re-created at 58), CDP 9408, viewport 1280×719,
`--ui-zoom` 1:

| place | measured |
| --- | --- |
| reader bar (`data-testid="reader-bar"`) | `x 0, y 0, w 1280, h 58`, computed `58px` |
| shell header on `#/library` | `x 240, y 0, w 1030, h 58` |
| document scroll | `1280/1280` horizontal, `719/719` vertical — no page scroll |

The reader bar and every shell header land on the same height, so the shorter chrome does not
leave an unpainted strip under the native caption buttons.

## Gates

- `npx vitest run src/shared src/renderer/src/features/reader src/renderer/src/components` →
  62 files, **611 passed**.
- `npx eslint src/shared/config.ts src/renderer/src/features/reader/Reader.tsx src/renderer/src/components/TopBar.tsx`
  → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors.
