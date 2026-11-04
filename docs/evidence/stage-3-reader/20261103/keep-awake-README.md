# Keep screen awake (E2) — 2026-11-04

Built app over CDP 9341 with the Electron main inspector on 9342. Route:
`#/dev/reader-fixture` (the real `Reader` over 150 generated pages).

## What was checked

The blocker was read from the **main** process with
`powerSaveBlocker.isStarted(0..5)`, not from `powercfg` (which needs admin). The id
is enumerated rather than assuming id 0, because Electron hands out a new id on each
start.

- Initial: switch `aria-checked="true"`, `reader.keepAwake = true`, blocker **1** running.
- Off: switch false, stored false, **no blocker**.
- On: switch true, stored true, blocker **2** running.
- Leave to `#/library`: **no blocker** (the Reader's unmount releases it).
- Re-enter with the setting on: blocker **3** running.
- Set off and re-enter: **no blocker**; the setting stays off.
- Restore on: blocker **4** running.
- Close the window with the chapter open: the main process ended (renderer 9341 and
  inspector 9342 both stopped answering), so no blocker survived. The release hooks
  are `window-all-closed` and `will-quit` in `src/main/ipc/index.ts`.

The setting was left **on** at the end.

## Note

This file covers the keep-awake half of Stage 3 box **F** only (F2). The preload
stepper, resize anchoring and the rest of box F are still open.

Files: `keep-awake.json`.
