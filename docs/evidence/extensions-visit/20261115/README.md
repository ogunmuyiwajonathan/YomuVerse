# Extensions Visit lands on Sources, on the source it names (2026-11-15)

Owner, 2026-11-15: *Visit* must open Browse on the Sources tab with that extension's source
selected — not the Catalogue.

## What was wrong

`goToSource` wrote the source preference and then navigated to `/browse` with no tab. Browse
takes the tab from the URL when one is present and otherwise from the remembered preference, so
after any visit to Discover the button reopened the Catalogue and the chosen source was a
preference nobody could see. The navigation now names the tab: `/browse?tab=sources`.

## Readings from the running app

Electron dev build, CDP reads, clicks dispatched in the page (`element.click()`). The routing
decision is what is under test here, not pointer fidelity.

### 1. Single-source extension (the straight-through path)

`eu.kanade.tachiyomi.extension.fr.animesama` → Visit, before: `#/extensions`.

| Reading | Value |
| --- | --- |
| hash after | `#/browse?tab=sources` |
| tab `browse-tab-sources` | `aria-selected="true"` |
| tab `browse-tab-discover` | `aria-selected="false"` |
| source control | `AnimeSama — AnimeSama (fr)` |
| picker dialog | absent (one source, nothing to ask) |

### 2. Two-source extension (the picker path)

`eu.kanade.tachiyomi.extension.all.mangapluscreators`, sources
`1894436225000314286` and `4994699950662723787`.

| Reading | Value |
| --- | --- |
| dialog | `visit-dialog` present |
| dialog text | "Visit a source — MANGA Plus Creators by SHUEISHA provides 2 sources. Browse opens on the one you pick." |
| picked | `4994699950662723787` (the second) |
| hash after | `#/browse?tab=sources` |
| tab `browse-tab-sources` | `aria-selected="true"` |
| source control `data-value` | `4994699950662723787` |
| source control text | `MANGA Plus Creators by SHUEISHA — MANGA Plus Creators by SHUEISHA (en)` |
| dialog after | closed |

The `data-value` is the proof the picked source — not merely the first in the list — is the one
Browse opened on.

## Gate results

`npm run typecheck` clean; `npx vitest run` 802 passed / 1 skipped; eslint 0 errors on
`ExtensionsScreen.tsx`; `npm run build` OK. Change-log row 0.67.
