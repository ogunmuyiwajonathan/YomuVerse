# Stage 4 persistence across a full restart, 2026-11-23

A clean-process check, not a hot reload: the running Electron app, its Vite server and both JVMs
were stopped, then the app was relaunched with a fresh CDP port. Engine v2.4.2366 reported
`selfTest=passed` and schema v4 opened normally.

The same API probes ran before and after the restart. Everything compared identical:

| Value | Before | After |
| --- | --- | --- |
| Favourites | `["2900023289777642714:236"]` | same |
| Shelf ids | 1751, 1764, 229, 233, 236, 239, 609 (7) | same 7 |
| Categories | 1, `me` | same |
| Reading keys | 9 chapter keys, incl. `2900023289777642714:236:12773` | same 9 |
| Incognito | `false` | `false` |

Recent is derived from that `reading` map, so an unchanged map means unchanged Recent rows; the
incognito slice had already measured that a private session leaves the map byte-identical.

This closes the Stage 4 Done-when persistence box. The remaining unboxed line is the whole MVP
checklist, which includes steps that need a human reading the app over several days (SRS 12.1).

No code changed in this slice: evidence README + STAGES boxes only.
