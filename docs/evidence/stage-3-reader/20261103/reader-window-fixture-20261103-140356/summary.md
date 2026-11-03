# Reader window policy — FIXTURE run — measured

> **This is a fixture run.** 150 byte-unique generated JPEG pages rendered by the real
> `Reader` at `#/dev/reader-fixture`, not a real 100+ page chapter. D-53 wording must say so.

## Environment
```
date:            2026-11-03T13:09:59.467Z
electron/vite:   ^44.7.2 / ^8.3.4   node v22.20.0
display:         1920x1080 @ 60 Hz (Intel(R) UHD Graphics 620)
devicePixelRatio:1.5   viewport: 1280x720   screen: 1280x720
power:           AC — owner-confirmed "AC + Best performance + screen/sleep never" (typed YES)
power plan:      Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
run valid:       YES
refresh:         60 Hz reported by the adapter
lab switches:    --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling
                 (D-39: keeps a covered window compositing; no focus or z-order change)
note:            400 px/s was re-run in this directory after its first launch never settled (no frames were recorded).
note:            Reused stored cells in this directory for: 200 px/s, 800 px/s (recorded by the same runner, same build).
```

## Cells (45 s each, vertical strip, decoded-image window active)
| speed | fps | p50 | p95 | p99 | %>20ms | frames | heap start/end | Δheap% | imgs max/bound | within bound | hidden | valid? | verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 200 | 60 | 16.7 | 16.9 | 17.1 | 0 | 2701 | 26.3/26.3 | 0 | 6/6 | yes | 0 | DONE | PASS |
| 400 | 60.1 | 16.7 | 16.9 | 17.1 | 0 | 2702 | 26.3/26.3 | 0 | 6/6 | yes | 0 | DONE | PASS |
| 800 | 60.1 | 16.7 | 16.9 | 17 | 0 | 2702 | 51/51 | 0 | 6/6 | yes | 0 | DONE | PASS |

## Result

**VALID and PASSING** against the pre-registered bar (≥ 55 fps, p95 ≤ 20 ms, < 2 % of frames over 20 ms, heap growth < 10 %; mounted images within the planPageWindow bound). Fixture run on the real Reader.
