# Auto-scroll built-app check — 2026-11-03

Built app (`npm run build`, Electron 44), driven over CDP. Windows 1920x1080 @ 150 %.

## What was checked

1. `#/dev/reader-fixture` (real Reader, 150 fixture pages):
   - Space starts auto-scroll (scrollTop 0 → 121), status chip shows 90 px/s, scrubber hidden.
   - A wheel turn pauses (scrollTop frozen at 121, status "Paused · Space to resume", scrubber shown).
   - Space resumes (121 → 219).
   - Pointer near the bottom edge reveals the scrubber without stopping; moving away hides it.
   - At the end it stops exactly at max scroll, the status chip disappears, and there is no
     "Next" card (the fixture route carries no chapter list).
   - `auto-scroll-fixture-check.json`
2. Real chapter opened from Details (`details-chapter-read-1`):
   - "Next: Ch 1" card is at the end; hash and subtitle are unchanged 3 s later, so nothing
     switched chapter by itself. `auto-scroll-real-chapter.json`
3. `reader.mode = "paged"` (written to the e2e settings file, app restarted):
   - Space does nothing, scrollTop stays 0, no status chip. `auto-scroll-paged-mode.json`

## Note

The first wheel pause implementation cleared itself after 250 ms and auto-resumed, which the
check caught; it now stays paused until Space (the fix commit). The fixture is a fixture: the
scroll holds 150 generated pages, not a shipped chapter.
