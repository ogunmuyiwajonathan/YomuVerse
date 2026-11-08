# Stage 4.5 — Discover demo evidence (2026-11-08)

Everything here is the **demo route** `/dev/discover-fixture` (fixture provider, invented
"Sample Title N" titles, generated gradient covers). No AniList request was made, no real art is
in the repo, and the production Browse screen is untouched behind `FEATURE_DISCOVER = false`.

## Captures

CDP captures (`scripts/cdp.mjs shot`) at two scalings, plus one OS-level window capture:

| File | What it shows |
|---|---|
| `01-ready-150.png`, `01-ready-100.png` | Discover tab: search box, origin chips, genre scroller with arrows, Featured, Trending/Popular/Top rated; "Demo data" bar and scenario pills (dev route only) |
| `02-opt-in-150.png`, `02-opt-in-100.png` | Opt-in card: "Discover uses AniList to list popular manga. Turn it on?" |
| `03-no-sources-150.png`, `03-no-sources-100.png` | No installed sources: three plain steps (Extensions → Repos → Add repo → install), no site names, licensed-titles note |
| `04-offline-150.png`, `04-offline-100.png` | Offline state with the shared artwork and Retry |
| `05-down-150.png`, `05-down-100.png` | "AniList isn't answering" state — shared classifier copy, Retry, no machinery words |
| `06-loading-150.png`, `06-loading-100.png` | CSS-only skeletons (existing `Skeleton` token), no injected style |
| `07-adult-150.png`, `07-adult-100.png` | 18+ switch on: adult fixture titles render with the badge; off hides them |
| `08-phase2-150.png`, `08-phase2-100.png` | "Preview of a later version": the Phase-2 "Where to read it" panel with Checking / Found / Continue Ch N / Not found / Add a source |
| `09-browse-150.png`, `09-browse-100.png` | Browse with `FEATURE_DISCOVER = false`: **no tab strip**, today's screen unchanged |
| `10-find-in-sources-150.png`, `10-find-in-sources-100.png` | "Find in my sources" landed on `/browse` with the title prefilled in the search box (`Sample Title 21`) |
| `11-window-150.png` | OS-level capture (`scripts/window-shot.ps1`, 1942x1091) of Browse at natural 150 % — caption zone and 64 px bar sampled `#0B1533`, no band |

100 % run: `electron . --remote-debugging-port=9350 --force-device-scale-factor=1`
(window 1920x1078 CSS px, `devicePixelRatio` 1).
150 % run: the same app relaunched naturally (`devicePixelRatio` 1.5, 1280x719 CSS px).

## Observed, and what the owner should look at

- The flow works end to end on sample data: tabs → search → chips → card → info panel → Phase-2
  preview → Find in my sources → Browse Search prefilled.
- The **100 % render looks noticeably denser** than at 150 % (the app's reference DPI is 150 %).
  That is a design observation for the real build, not a defect in this demo; the UI-scale
  setting (FR-SET-08) is the place to tune it.
- Not evidenced here (needs the real provider): that no request happens before opt-in, the
  ~400 ms debounce against a live network, and real match quality. Those boxes stay unticked.
