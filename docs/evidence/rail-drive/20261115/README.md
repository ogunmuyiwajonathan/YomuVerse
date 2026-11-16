# Rail drive — real OS input against the running build

Date: 2026-11-15
Window: 1280 × 720 CSS, dpr 1.5, cursor == CSS client position 1:1
Rail: **Trending now, 20 titles** (the first Discover row), strip 958 px wide, max scroll 2070
Input: `win-input.ps1` (real OS mouse), `scripts/cdp.mjs` for reads only

The point of this run is that every number comes from the real window: CDP was used to read
`scrollLeft` / `data-dragging` / mask, never to scroll or click. `Input.dispatchMouseEvent` does
not answer on this Electron build, so the gestures are OS-level moves, drags and wheels.

## What the drive proved

| Gesture | Result |
| --- | --- |
| Drag left 300 px | strip moved **+304 px**, settled on **912** — exactly 6 × 152, the card grid |
| Drag at the left end | does nothing; `scrollLeft` stays 0 |
| Horizontal wheel (`HWHEEL`, 3 notches) | **+1158 px** to the end (2070), page did not move |
| Shift + vertical wheel | strip only: **−2070 px**, page stayed at 574 |
| Plain vertical wheel over the strip | page **−574 px**, strip unchanged (the wheel is handed to the page) |
| Flick 260 px, released at speed | **+44 px of glide** after release, then stopped (304 = 2 × 152) |
| `ArrowRight` | **+152 px** (one card) |
| `End` / `Home` | 2070 (max) / 0 |
| Hover the row | right arrow reaches `opacity: 1`, `pointer-events: auto`; clicking it moves **760 px** |
| 4 px wobble on a card | navigates (below the 5 px `dragThresholdPx`, so it is a click) |
| 40 px drag on the same card | does **not** navigate; the strip follows the pointer and snaps back to the card it started on |

### The 40 px drag, in pointer order

Instrumented with capture listeners on the strip while a −40 px OS drag ran over the third card:

```
pointerdown x=662 sl=0
pointermove x=649 sl=13
pointermove x=622 sl=40
pointerup   x=622 sl=40      <- finger travel honoured 1:1
scroll      sl=19, 6, 1, 0   <- glide decelerates and snaps back to card 0
```

40 px is closer to the card it started on than to the next one (76 px), so the snap returns to 0.
A longer pull ends on the grid: the 300 px drag settled on 912 = 6 × 152 and the flick on 304 =
2 × 152.

## What this run did not prove

- **Past-the-end clamp.** The probe dragged with a path longer than the window, so Windows clamped
  the cursor at the screen edge and the gesture was cut short; a follow-up aimed at the right edge
  landed on the **arrow button**, which is a sibling of the strip and therefore does not start a
  drag. Abandoned at the owner's request ("forget about the rail"). The clamp math is covered by
  `snapTarget()` / `railKeyAction()` unit tests.
- **Snap duration.** The `snapMs` ease is only observed as a settled value here, not timed.

## Files

- `measurements.json` — the raw reads for every step (`setup`, `drag`, `horizontal wheel`,
  `shift + wheel`, `plain wheel`, `flick`, `past end`, `keyboard`, `hover arrow`,
  `4 px wobble click`, `40 px drag over a card`). The `past end` step is the abandoned one.
