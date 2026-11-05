# Preload stepper and resize anchoring (E3) — 2026-11-03

Built app over CDP, reference laptop 1920x1080 @ 150 %. Route: `#/dev/reader-fixture`
(the real `Reader` over 150 generated pages), `reader.mode = webtoon`, `fit = original`.

## Preload pages ahead (FR-RDR-23)

The gear panel's Display group has a **Pages ahead** stepper, 1–6, default 3, persisted
globally as `settings.reader.preloadPages` in the full reader object (D-61).

At scroll position **6000 px**:

| Pages ahead | Mounted pages | Mounted `<img>` |
| --- | --- | --- |
| 1 | 3 | 3 |
| 3 (default) | 5 | 5 |
| 6 | 8 | 8 |

The mounted count is exactly `plan.keep` (visible + 1 behind + ahead), so at 6 ahead the
ceiling is **1 + 1 + 6 = 8** and the app never exceeded it. The stepper wrote 3 back, and
`settings.json` ended at 3. Stale values are clamped in tests: 0 → 1, 99 → 6, `"5"` → 3.

## Resize anchoring (FR-RDR-40)

With the reader anchored at **page 3, fraction 0.109, top 6000 px**, the window was resized
to **1200x800** and then **1600x1000**:

| Window | Top | Page | Fraction | Mounted |
| --- | --- | --- | --- | --- |
| before | 6000 | 3 | 0.109 | 5 |
| 1200x800 | 6000 | 3 | 0.109 | 5 |
| 1600x1000 | 6000 | 3 | 0.109 | 5 |

Page stayed the same and the fraction delta was **0** at both sizes. The resize handler now
runs on one `requestAnimationFrame` per burst and reuses `captureScrollAnchor` /
`scrollForAnchor`, the same page + fraction pair used by fit and zoom changes.

## Gates

Typecheck clean, eslint clean on the touched files, **435 passed / 1 skipped**, build OK.
