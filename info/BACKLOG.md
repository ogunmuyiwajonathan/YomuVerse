# Backlog — unscheduled feature ideas

Captured feature ideas, NOT scheduled into any current stage. Do not build any of these without first pulling them into a stage.

## Reading-position resilience

If the engine process dies or restarts mid-chapter, the current reading position should survive — not just survive an app restart. Today the reader captures position against page geometry on layout changes, but nothing persists scroll offset plus chapter/page identity across an engine death. Extends: the reader resume area (FR-RDR-24/25 in the SRS); a requirement needs to be written before this can be scheduled.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.

## Proactive disk-space warning before a large download batch

Distinct from the existing "disk full" error: warn before queuing a batch, e.g. "this will use ~800 MB, you have 1.2 GB free", so the user can decline rather than hit a hard failure mid-download. Needs engine-reported download sizes plus the storage meter's free-space measurement. Extends: FR-DATA-04 (disk usage measurement) / download area.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.

## Persistent connectivity / offline indicator

A lightweight, always-visible shell indicator of whether the app can reach external sources — not just per-screen error states. The app depends on reaching external indexes and manga hosts, and users may be on limited or unreliable connections. Extends: SYS-06 / FR-SYS-06 (network access) area.

NOT YET SCHEDULED — do not build without this being pulled into a stage first.
