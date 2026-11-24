# Novel reader — the opening splash greets once per session

Review item `reader-splash-on-chapter-switch` from `handoff/novel-inbox.md`, resolved.
The decision: the splash is a **session greeting**, not a chapter headline. It stays on
the first chapter opened, and chapter browsing never has to pay for it twice.

## What changed (`src/renderer/src/features/novels/NovelReader.tsx`)

1. **`[` / `]` work while the splash is open.** Previously that keydown branch accepted
   only Enter, Space and Escape, so the first chapter-browse key of a visit was swallowed.
   It now dismisses the splash and moves to the sibling in one press.
2. **A dismissed splash stays dismissed.** The component can be remounted by a chapter
   switch, which reset `splash` to `'open'` and replayed the greeting. A module-level
   `splashSeenThisSession` flag is set when the splash is dismissed and seeds the initial
   state, so a remount (or a leave-and-reopen) starts closed. It clears on app reload.

## Live check (engine v2.4.2366, CDP 9377, 1280 x 720)

A temporary two-chapter probe novel was imported, read, and deleted; the owner's library
is back to its one real novel and the probe file was removed.

| Step | Result |
| --- | --- |
| Fresh load, chapter 1 | splash `data-state="open"` |
| Press `]` **while the splash is open** | hash moved `#/novels/read/11` → `#/novels/read/12`, splash gone |
| Press `[` | back to `#/novels/read/11`, splash still gone |
| Leave to `/novels/library`, reopen chapter 1 | splash still gone (no replay) |

## Gates

- `npx tsc --noEmit -p tsconfig.web.json` — no `NovelReader` errors.
- `npx eslint src/renderer/src/features/novels/NovelReader.tsx` — 0 problems.
- `npx vitest run src/main/novels src/renderer/src/features/novels` — 6 files / 46 tests passed.

## Captures

- `splash.json` — the four observations above.
