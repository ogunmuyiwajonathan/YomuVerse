# Session 2 handoff — sidebar revision, shell polish, Stage 1b storage

Written 2026-10-18. Local repo only: no remote, nothing pushed.

## Commits this session

| Hash | What |
|---|---|
| `f0ade7f` | `feat(shell): sidebar color and collapse behavior` — one tooltip for the whole rail, collapsed-rail colour and collapse behaviour, title clipping fix, capture-harness fixes |
| `daeb259` | `feat(stage1b): SQLite database with a real migration runner` — `yomuverse.db`, WAL, transactional migrations, pre-migration copy on failure |
| `8e94d73` | `docs: stage 1b storage progress in the tracker` — D-46/D-47, Stage 1b boxes, change log 0.11 |

Earlier in this thread: `52f18b8` and the Stage 1b commits `778b6fa`, `444d65d`, `0947f6a`.

## The two tooltip styles, and why it was not cosmetic

The rail had **two** tooltip mechanisms. The logo button rendered a styled span; every
collapsed nav row set the native `title` attribute, which Windows draws unstyled, square and
about a second late. That is the mismatch in the screenshots.

The fix could not just be "restyle it". `overflow-y-auto` on the `<nav>` makes the un-declared
x axis compute to `auto` — **measured: `overflow-x: auto`** — so an in-flow tooltip is clipped
at the 72 px rail edge. The logo escaped only because it lives in the header. Hence
`RailTooltip` is portalled to `<body>` (D-45).

`RailTooltip` also opens on `:focus-visible` (keyboard parity with the logo), closes on Escape
and blur, clamps to the viewport, and follows its trigger through a `ResizeObserver`, because
Framer Motion animates the rail without firing a resize event.

## What was verified, and how

All in the **built** app over CDP, not in a browser tab:

- Rail 264 px expanded / 72 px collapsed; collapsed rows 48x48; top bar 64 px.
- **No `title` attribute anywhere in the rail** (`0`), and `nav.scrollWidth === nav.clientWidth`
  (71 === 71), so the portal introduced no horizontal scrollbar.
- Both tooltips render on a **real** mouse move, `position: fixed`, in-viewport:
  `Open sidebar Ctrl+B` and `Recent Ctrl+3`.
- Keyboard: Tab reaches the collapse button and collapsed rows; `:focus-visible` matches and the
  tooltip appears (`Browse Ctrl+4`, `Downloads Ctrl+5`, …).
- First launch with no `settings.json` → **264 px, expanded**.
- Collapsed → restart → **still collapsed**, matching `sidebarCollapsed: true` on disk.
- Narrow window (900 px) → rail collapses to 72 px, and `settings.json` **still reads `false`**;
  widening back restores 264 px (D-42).
- 58 tests across 8 files; lint, typecheck and build clean.
- Storage: main logs `[main] sqlite ready ... schema v1` with all six tables;
  `scripts/storage-proof.mjs` re-opens the file independently and confirms WAL, schema v1,
  `idx_bookmarks_manga` / `idx_events_manga` / `idx_events_ts`, SQLite 3.53.4.

Evidence: `docs/evidence/polish/` (16 captures + `polish-metrics.json`), `docs/evidence/storage/sqlite-proof.json`.

## The wrong turn worth knowing about

The capture harness produced screenshots labelled with the wrong sidebar state for a long time.
The first explanation — stale measurements taken before the animation settled — **was wrong**.
The real cause: the window is occluded when the harness runs unattended, so the renderer is
`hidden`, Chromium throttles rAF, and the rail's width animation freezes half-applied. React
commits the new DOM while the element keeps its previous inline width. Measured directly:
`visibilityState: "hidden"`, `hasFocus: false`, `inlineWidth: "4.5rem"` while the DOM already
showed the expanded state.

The harness now calls `Emulation.setFocusEmulationEnabled` + `Page.setWebLifecycleState` so the
page behaves as foreground **without taking OS focus from the owner** (D-35). `scripts/cdp.mjs`
exposes it as `emulate-focus`. An inverted toggle selector was a separate, real bug.

## Open items

1. **Scroll-spike gate — needs AC power.** No timing, fps or startup numbers may be recorded
   until then. Command: `npm run spike`.
2. **Window caption controls are unverified.** `titleBarStyle: 'hidden'` + `titleBarOverlay` is
   configured (D-43) and a real-window capture shows the strip is `#0B1533`, identical to the
   header, at every sampled row — but **no caption glyphs appear in either capture path**, and a
   foreground copy of the settled window found **0** non-background pixels in the caption region.
   Either the overlay is inactive or neither capture path can show it. Needs a human look.
3. **7 px black band above the header.** The foreground capture shows `#000000` for y=0…6 and
   `#0B1533` from y=7 — the invisible DWM resize border painting black instead of the surface
   colour. If a person sees it, it is the "slightly different shade" strip that started this. Likely
   fix: colour the non-client area, after confirming it is actually visible.
4. **Stage 1b remainder:** typed GraphQL client (needs the engine running to introspect), auth
   injected only for the loopback origin, uninstall-keeps-data verified on a test install.
5. **Stage 1c** wizard and folder choice not started.
6. `logo-full.png` still outstanding (tracked since 0.4).

## Debt, deliberately

- `style-src-attr 'unsafe-inline'` stays in the production CSP because Framer Motion and Skeleton
  props write inline style attributes (D-38). Revisit in Stage 8.
- Firefox scrollbar fallback is declared but unverified (D-37).
- The migration runner creates `schema_version` itself to read the version, so the v1 statement
  uses `CREATE TABLE IF NOT EXISTS`. Without it **every fresh open fails** (D-47) — this was a
  real bug the tests caught, not a hypothetical.

## If you pick this up cold

```bash
npm install
npm run typecheck && npm run lint && npm test
npm run build
npx electron-vite preview -- --remote-debugging-port=9380
node scripts/storage-proof.mjs      # needs the app running first
```

Battery is still the gate for anything that measures time.