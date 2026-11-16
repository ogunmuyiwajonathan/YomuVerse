# Title-page tags: first eight, then the count (2026-11-15)

Owner ask: a tag formatter that shows the first eight and offers the rest as "+N more".

## What changed

AniList returns dozens of tags for a popular title, and the title page printed every one of them
as a chip. Eight chips say what the title is; the fortieth pushes the synopsis and "Where to read
it" below the fold. The rule is pure and shared, so it is testable on its own:

- `src/shared/discover/tags.ts` — `TAGS_BEFORE_MORE = 8`, `visibleTags(tags, expanded)`,
  `hiddenTagCount(tags)`.
- `TitlePage` keeps `allTags` state and renders a `title-tags-more` button (`aria-expanded`)
  reading `+N more` / `Show fewer`. It only renders when `hiddenTagCount > 0`, so a title with
  eight tags or fewer sees exactly what it saw before.
- Genres are untouched and unlimited: a title has a handful, and they are the primary
  classification.

## Readings

The catalogue network was absent in this dev pass (Discover rendered 0 cards, `#/discover/21`
fell back to `#/browse`), so the page could not be captured. The behaviour is covered by
`src/shared/discover/tags.test.ts`:

| Case | Expectation |
| --- | --- |
| 2 tags, collapsed | both printed, count 0 (no button) |
| 20 tags, collapsed | 8 printed (`tag-1` … `tag-8`), count 12 |
| 20 tags, expanded | all 20 printed, count still 12 |

## Gates

`npm run typecheck` clean; eslint 0 errors on the three touched files; `npx vitest run` 808 passed
/ 1 skipped (3 new); `npm run build` OK. Change-log row 0.69.
