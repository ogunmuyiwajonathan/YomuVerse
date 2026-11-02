# Description "Read more" on Details (2026-11-02)

The owner asked that a long source description not push the Read button and the chapter list off
the first screen. The block now clamps to four lines and offers one toggle.

Built app (`electron .`, engine v2.4.2366, fixture `%TEMP%\yomu-e2e\data`), OS captures via
`scripts/window-shot.ps1 -ForceForeground`. Overgeared (engine id 1) is the sample: its
description is 486 characters, about nine lines in the details column.

| Capture | State |
| --- | --- |
| `01-collapsed.png` | Four lines, ellipsis, `Read more`; Read sits directly under the synopsis |
| `02-expanded.png` | Full text, `Show less`, `aria-expanded="true"` |

Measured in the built DOM:

| Reading | Value |
| --- | --- |
| Clamped body height | 80 px (4 lines) |
| Full `scrollHeight` | 180 px |
| Toggle before / after click | `Read more` / `Show less` |
| `aria-expanded` after click | `true` |

The toggle only renders when the clamped body actually overflows (`scrollHeight > clientHeight`);
a synopsis that fits in four lines shows no control. The check re-runs on resize and on a text
change, and is skipped while expanded so "Show less" does not disappear on use.

Files: `src/renderer/src/features/details/DescriptionBlock.tsx`, mounted from
`DetailsScreen.tsx`.
