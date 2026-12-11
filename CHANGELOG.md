# Changelog

All notable changes to YomuVerse are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
semantic versions.

## [0.1.0] - unreleased

First public release.

### Added
- Manga library with categories, favourites, unread badges, sort and filter, a Continue
  reading row, and private (incognito) reading.
- Discover: per-source browse and search, global search across every installed source with
  a concurrency cap, and AniList-backed title pages.
- Reader: webtoon and paged (LTR/RTL) modes, fit and zoom, auto-scroll, page scrubber,
  bookmarks, colour filters, max page width, tap zones, resume, and per-title settings.
- Downloads: queue with pause/resume/reorder, offline reading, smart downloads
  (next while reading, delete after read, keep last N, storage cap), local source folder,
  and a storage manager.
- Data: one-click backup and restore, scheduled backups, Mihon/Tachiyomi backup import,
  and a storage screen with measured categories.
- Updates: update UI (floating icon with a free position, anchored panel, launch card,
  sidebar signals), data saver, AMOLED black theme, accent colour picker.
- Command palette (Ctrl+K) with grouped fuzzy search, previews, and an app-wide `?`
  shortcut overlay.
- First-run setup wizard, guided tours, and throwaway test profiles.

### Known limits
- Windows only, and the pinned engine is a bundled JVM sidecar.
- The light theme is not built yet; AMOLED black and the dark theme are.
