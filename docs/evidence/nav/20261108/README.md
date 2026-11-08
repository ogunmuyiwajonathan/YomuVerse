# Sidebar order — Browse under Library (D-70)

Built-app evidence for commit `0c6010b` (`feat(nav): Browse moves under Library; Ctrl+1..6 renumbered`).

| File | What it shows |
|---|---|
| `01-expanded-150.png` | Expanded sidebar at 150 % scaling: group 1 reads Library Ctrl+1, Browse Ctrl+2, Updates Ctrl+3, Recent Ctrl+4; Downloads Ctrl+5, Extensions Ctrl+6; the Extensions badge still shows `2`; Browse is the active pill. |
| `02-collapsed-150.png` | Collapsed rail at 150 %: same order, icons only. |
| `01-expanded-100.png` | The same at 100 % (window 1280 CSS px wide, dpr 1). |
| `02-collapsed-100.png` | Collapsed rail at 100 %. |

Verified by pressing each shortcut in turn: Ctrl+1 → `/library`, Ctrl+2 → `/browse`, Ctrl+3 → `/updates`, Ctrl+4 → `/recent`, Ctrl+5 → `/downloads`, Ctrl+6 → `/extensions`, Ctrl+, → `/settings`. Each landed on the expected screen and the active pill followed the route.

One gap: the collapsed-rail tooltip could not be captured. `RailTooltip` opens on a real `mouseenter` or a `:focus-visible` focus; neither a CDP `Input.dispatchMouseEvent` hover nor Tab presses opened it for a screenshot. The shortcut text is still proven structurally — `Sidebar.tsx` renders the expanded hint and passes the same `item.shortcut` into `RailTooltip`, both read from `nav.ts`.

Captured with `YOMU_CDP_PORT=9350` (150 %, natural DPI) and `9351` (`--force-device-scale-factor=1`, 100 %).
