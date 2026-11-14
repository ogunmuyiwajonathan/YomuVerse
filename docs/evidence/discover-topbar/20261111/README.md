# Discover title page — shared top bar (2026-11-11)

Item 1 of the Discover UI brief: the title page opened from a Discover card now renders the
shared `TopBar` (`WindowBar`, 64 px, 160 px caption reserve) instead of its own ~32 px bar.

## What changed

- `TitlePage.tsx` renders `TopBar` with the title in the bar and one back affordance labelled
  **Back to Discover** (`data-testid="title-page-back"`, `aria-label="Back to Discover"`).
- The `PageBar` primitive is deleted; the failure, loading and ready states all use the same bar.
- Content keeps Details' `px-6 py-6` top padding.

## Measurements (CDP, `#/discover/201009`, 1280x720)

| Check | 100 % | 150 % (body zoom 1.5) |
|---|---|---|
| Bar height | 64 px | 96 px |
| Bar background | `rgb(11, 21, 51)` (`--color-surface`) | `rgb(11, 21, 51)` |
| `elementFromPoint(1270, 30)` (caption reserve) | `top-bar` | `top-bar` |
| Back button label | `Back to Discover` | `Back to Discover` |
| Title in bar | "The Patron of Villains" | "The Patron of Villains" |

The native caption buttons keep drawing over the bar; the strip colour equals the bar because
`WindowBar` paints it, so there is no unpainted gap.

## Images

- `title-bar-100.png` — top 100 px at 100 %.
- `title-bar-150.png` — top 145 px at 150 %.

Both crops contain only the bar and the top of the content, no cover art.

## Not done in this item

Back restores the Discover tab and its search text and chips (module-scope session state), but the
**scroll position of the tab is not restored** yet. Recorded for the Stage 4.5 docs rather than
rushed here.
