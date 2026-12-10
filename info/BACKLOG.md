# Backlog — unscheduled feature ideas

Captured feature ideas, NOT scheduled into any current stage. Do not build any of these without first pulling them into a stage.

## Reading-position resilience

If the engine process dies or restarts mid-chapter, the current reading position should survive — not just survive an app restart. Today the reader captures position against page geometry on layout changes, but nothing persists scroll offset plus chapter/page identity across an engine death. Extends: the reader resume area (FR-RDR-24/25 in the SRS); a requirement needs to be written before this can be scheduled.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.

## Chapter-list search and filters

Details can sort its chapter list, but on a 300+ chapter series there is no way to jump to a chapter by name, number or scanlator group. The October 24 work-in-progress carried a filter (`filterChapters`: name, number, scanlator all match, because all three are visible on the row) plus a fixed-row virtualizer (`CHAPTER_ROW_HEIGHT = 64`, `CHAPTER_OVERSCAN = 6`); the shipped screen kept the sort and dropped both, and offscreen rows now skip layout instead (`content-visibility`). Worth rebuilding as a small search box above the list if readers ask for it. Would also be the moment to re-measure the 1,500-row case Stage 2 could only prove at 347 chapters.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.

## Proactive disk-space warning before a large download batch

Distinct from the existing "disk full" error: warn before queuing a batch, e.g. "this will use ~800 MB, you have 1.2 GB free", so the user can decline rather than hit a hard failure mid-download. Needs engine-reported download sizes plus the storage meter's free-space measurement. Extends: FR-DATA-04 (disk usage measurement) / download area.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.

## Persistent connectivity / offline indicator

A lightweight, always-visible shell indicator of whether the app can reach external sources — not just per-screen error states. The app depends on reaching external indexes and manga hosts, and users may be on limited or unreliable connections. Extends: SYS-06 / FR-SYS-06 (network access) area.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.

## Reader upgrades (unscheduled)

Owner removed this group from the 2026-12-04 planning pass. No requirement IDs, no acceptance boxes, no stage slot. Not committed to any stage.

- Double-page spread mode — unscheduled; not in any stage.
- Crop white borders — unscheduled; not in any stage.
- Preload next pages — unscheduled; not in any stage.
- Color filters (sepia, night, grayscale) — unscheduled; not in any stage.
- Configurable tap zones — unscheduled; not in any stage.
- Reading goal timer feeding Statistics — unscheduled; not in any stage.
- Per-manga reader settings — unscheduled; not in any stage.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.

## BookOrbit server as a novel source

A self-hosted [BookOrbit](https://github.com/bookorbit/bookorbit) server could feed the Novels module once it returns: a `bookorbit` source kind in `novel_sources` (URL + API key / OPDS credentials), OPDS catalogue browse and search, and EPUB/PDF download fed into the existing Local import pipeline. Integrate over HTTP only — BookOrbit is AGPL-3.0, so never vendor or copy its code or assets into YomuVerse. Its README states the JSON API is not a stable public surface, so start with OPDS and treat progress sync as optional. Extends: the FR-NOV-01 area and `NOVEL.md` Stages B/C. Novels stay disabled until the desktop release.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.
