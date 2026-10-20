# Reader bar + toolbar states — 2026-10-20 08:01

Evidence for **D-56**: the reader bar adopts the shell's `TOP_BAR_PX` (64) height and 160 px
caption reserve, and every control in it has an explicit hover / pressed / selected state.

## How it was captured

- **Built app**, `npx electron-vite preview` (so `out/main` and `out/renderer` are what ran).
- Two display configurations, each run separately:
  - `native150` — real display scaling, 1920x1080 @ 150 % (logical work area 1280x720, dpr 1.5).
  - `dpr1` — same screen with `--force-device-scale-factor=1` (dpr 1).
- Each run requested **1366x768** and **1920x1080**. At 150 % the 1366x768 *physical* request is
  below the app's 1100x700 **logical** minimum, so that cell clamps to 1100x700 — the transcript
  records the actual size, never the requested one.
- Geometry and interaction come from the app (`reader-bar-check.ps1`,
  `reader-toolbar-check.ps1`); the mouse is driven through `mouse_event` at **physical** pixels
  after `SetProcessDpiAwarenessContext(-4)`, and screenshots are taken from the OS over the real
  window rect (`CopyFromScreen`), not from a canvas.
- Before every capture the harness **verifies** `GetForegroundWindow() == hwnd` (attaching to the
  foreground thread when Windows refuses the focus change) and waits 700 ms for DWM to composite.
  This was added after an earlier attempt saved a VS Code window instead of the app: the clicks
  landed correctly, only the first frame was stale.
- Ports 9335-9337 were used because a dead PID left a zombie listener on 9334.

## Bar geometry (`*-transcript.txt`)

| config | requested | actual CSS | barH | counter centre delta | fit right | zoom right | caption left | caption probes |
|---|---|---|---|---|---|---|---|---|
| native150 | 1366x768 | **1100x700** (clamped) | 64 | ~0.00002 px | 808 | 940 | 940 | HEADER, HEADER, HEADER |
| native150 | 1920x1080 | 1266x713 | 64 | ~0 | 974 | 1106 | 1106 | HEADER, HEADER, HEADER |
| dpr1 | 1366x768 | 1350x760 | 64 | ~0 | 1058 | 1190 | 1190 | HEADER, HEADER, HEADER |
| dpr1 | 1920x1080 | 1904x1072 | 64 | ~0 | 1612 | 1744 | 1744 | HEADER, HEADER, HEADER |

The counter is centred on the **bar**, not on the space left by the side groups: it stays on the
bar centre when the title truncates and when the active fit pill changes width, and its text stays
live (`1 / 24` at the top, `24 / 24` at the end).

No control reaches into the reserved 160 px: `elementFromPoint` at `innerWidth - 120`, `- 60` and
`- 23` returns our `HEADER` element at every probe, and the right edges above stop exactly at the
reserve boundary (`gapToReserve 0`).

## Toolbar states and real clicks

Each cell, via real OS clicks at the control centres:

- **Back arrow** — hover shows the tinted 36 px square; holding the press shows the blue
  `active-tint` fill and the 95 % scale. The release is moved off the button, and the route stays
  `#/read/7`, so the press evidence is not a navigation.
- **Zoom +** — hover shows the accent border + tint; press shows the filled blue square. Release
  steps `100% -> 125%`, and a real click on `-` returns `125% -> 100%`.
- **Height** — a real click selects it (`fit: "height"`, page height equals the viewport: 700 at
  native 1366, 713 at native 1920, 760 at dpr1 1366, 1072 at dpr1 1920) and the pill renders with
  the sidebar's filled `nav-active` + white text treatment. `Width` gets the same fill.
- **1:1** — unchanged from 0.21: same fit-group treatment as Width/Height, no special casing.
- **Native caption buttons** — the UI Automation rectangle of `Minimize` is identical **before and
  after** scrolling to the end of the chapter in every cell
  (native 1366 `1460,6 68x95`; native 1920 `1709,6 68x95`; dpr1 1366 `1225,5 45x63`;
  dpr1 1920 `1779,5 45x63`).

## Files

- `native150-*.png` / `dpr1-*.png` — geometry passes: top / mid / end / after-minimize-restore.
- `toolbar-{native,dpr1}-{1366x768,1920x1080}-{back-hover,back-pressed,zoom-hover,zoom-pressed,selected-height,scrolled-end}.png`
  — the state captures. The window is the whole frame; the 10 px strip at the far right is the
  frameless window's transparent resize border (desktop showing through), not app content.
- `crop-toolbar-*.png` — the same frames cropped to the bar (76 CSS px tall, 114 physical at
  150 %), for review at 1:1.
- `*-transcript.txt` — every measurement and click result.

## What is not covered

- The fit/zoom state is still not persisted (FR-RDR-30 needs the Stage 2 page/manga schema).
- Pinch zoom remains unwired: the shell pins visual zoom (D-54), so it needs a page-level gesture.
- Auto-scroll stays on hold (D-53).
