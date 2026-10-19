# Scroll spike — measured run

## Environment
```
date:            2026-10-19T10:08:29.849Z
electron/vite:   ^44.7.2 / ^8.3.4   node v22.20.0
display:         1920x1080 @ 60 Hz (Intel(R) UHD Graphics 620)
devicePixelRatio:1.5   viewport: 1280x720
power:           AC — owner-confirmed Best performance + screen/sleep never (typed YES)
run valid:       YES
```

## Cells
| mode | speed | fps | p50 | p95 | p99 | %>20ms | >50ms | frames | hidden | heap start/end | Δheap% | render-gone | valid? | verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | 200 | 59.5 | 16.7 | 17 | 17.3 | 0.5 | 2 | 2669 | 0 | 68.9/68.9 | 0 | none seen | DONE | PASS |
| B | 200 | 59.3 | 16.6 | 17 | 17.4 | 0.4 | 4 | 2668 | 0 | 23.4/23.4 | 0 | none seen | DONE | PASS |
| D | 200 | 59.8 | 16.6 | 17.1 | 17.5 | 0.3 | 1 | 2693 | 0 | 202.2/202.2 | 0 | none seen | DONE | PASS |
| C | 200 | 4 | 250 | 250 | 250 | 100 | 44 | 44 | 0 | 29.8/29.8 | 0 | none seen | DONE | FAIL |
| A | 400 | 58.3 | 16.6 | 17 | 17.3 | 0.4 | 5 | 2441 | 0 | 23.4/23.4 | 0 | none seen | DONE | PASS |
| B | 400 | 55.2 | 16.7 | 17.1 | 18.3 | 0.7 | 14 | 1980 | 0 | 24.8/24.8 | 0 | none seen | DONE | PASS |
| D | 400 | 59.3 | 16.7 | 17.1 | 18 | 0.5 | 5 | 2670 | 0 | 202.2/202.2 | 0 | none seen | DONE | PASS |
| A | 800 | 24.1 | 16.7 | 250 | 250 | 11.1 | 40 | 377 | 0 | 23.4/23.4 | 0 | none seen | DONE | FAIL |
| B | 800 | 38.9 | 16.7 | 17.3 | 250 | 4.4 | 33 | 827 | 0 | 23.4/23.4 | 0 | none seen | DONE | FAIL |
| D | 800 | 59.6 | 16.7 | 17.1 | 17.4 | 0.4 | 4 | 2684 | 0 | 202.2/202.2 | 0 | none seen | DONE | PASS |
