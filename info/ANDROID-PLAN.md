# YomuVerse Android — Plan

Status: recorded 2026-12-22. Progress (2026-12-22): **all seven stages are written, compile-only — nothing has been run on a phone, emulator or browser yet.** `android/source-runtime` (Mihon 1.7 source API host, extension loader + extension-repository browser, native SQLite store `yomuverse.db`), `android/app` (Capacitor 9 shell, `YomuSourcePlugin`, `MainActivity` with `yomuverse://` deep links, notifications, WorkManager background checks, three Glance widgets) and `android/web` (Vite + React UI for Browse, Details, Reader, Library, Downloads, Updates and the More page, including repository browsing/installing). `.\gradlew.bat :app:assembleDebug` → BUILD SUCCESSFUL; debug APK `android/app/build/outputs/apk/debug/app-debug.apk` (13,195,259 B, 2026-12-22 23:42). The Stage 1 phone gate below still applies before any stage is called done.

## Goal

A standalone YomuVerse app for Android that works on the phone without the laptop. It keeps its own saved manga, reading history and downloads. No linking or syncing with the desktop app.

## Decisions (owner-confirmed)

- **Platform:** Android. Minimum **Android 8.0 (API 26)**.
- **Standalone:** own library, history and downloads on the phone; no desktop sync or link.
- **Build approach (Option 1):** reuse the existing React screens inside a Capacitor shell, designed for mobile. A native Android piece does the source work (extensions on Android are Android code).
- **Layout:** bottom navigation replaces the desktop sidebar; a "…" page holds the rest of the screens.
- **First-version scope:** Browse, details, reader, library, downloads.
- **Sources must work on the phone without the laptop.** This is the biggest risk.
- **Final app only if the one-extension test (Stage 1) passes** on the real phones. If it fails, stop and discuss the fallback: companion-first (the phone shows the library and downloads sent from the PC; sources come later).
- **Test phones:** an Android 13 phone and a Samsung Galaxy S25 (model SM-S931B). The S25 reads **Android 16, API 36** (security patch 2026-04-05) over USB on 2026-12-22. Test on both.
- Building "blindly" is fine: the shell, the native plugin, the mobile layout and the browser checks can be written before a phone is plugged in. The phone is only needed for install-and-run tests.

## How testing works

- No emulator.
- **Daily UI work:** a phone-shaped browser view, tested by the agent and watched by the owner.
- **Full testing:** a real phone connected to this laptop over USB debugging. The agent installs the build, taps through the app, takes screenshots and reads logs; the owner watches (for example via scrcpy).
- **Stage 1 (one-extension test)** runs the same way: real phone over USB, driven by the agent, owner watching.
- **After each stage:** the owner connects the phone; the agent tests everything, fixes bugs and retests before moving on.

## Stages (in order)

1. **Stage 1 — One-extension test (the gate).** A small Android build that loads one source extension on the phone and fetches a title and its chapters, with no laptop involved. Run on both phones over USB. Pass → continue. Fail → stop and discuss the companion-first fallback.
2. **Stage 2 — App shell + bottom nav.** Capacitor shell reusing the screens, mobile layout, bottom nav plus the "…" overflow page. Browser checks, then phone test.
3. **Stage 3 — Sources + Browse.** Extension repos, install and refresh sources, browse and search titles. Browser checks, then phone test.
4. **Stage 4 — Details + reader.** Title details, chapter list, reader with touch controls. Browser checks, then phone test.
5. **Stage 5 — Library.** Own library, read marks, history, updates. Browser checks, then phone test.
6. **Stage 6 — Downloads.** Download chapters on the phone and read them offline. Browser checks, then phone test.
7. **Stage 7 — Notifications + Widgets.** New-chapter alerts, download progress alerts, background update checks and home-screen widgets, backed by data native code can read. Browser checks where possible, then phone test. Details below.

Each stage ends with the full phone test on both phones (test everything, fix, retest) before the next stage starts.

## Stage 7 — Notifications + Widgets (last stage, after Downloads)

Owner request (2026-12-22). Added to the plan now; it starts only after Stage 6. The data layout below is designed now so earlier stages write what this stage reads from day one, without a migration later.

### Notifications

- **New chapters** — after an update check finds new chapters, post one notification per manga (grouped by title), showing the chapter count and the newest chapter name. Tapping the notification opens that manga's details screen (or the Updates list when several are summarised). Each manga group is a separate notification; a summary notification covers the group on Android 7+.
- **Download progress and completion** — a progress notification while chapters download (per-title or one aggregate row showing the chapter and a progress bar), replaced by a "download complete" notification when the batch finishes; failures post a plain-language failure with Retry.
- **Permission** — Android 13+ asks for `POST_NOTIFICATIONS` in context (when the user turns the switch on or starts the first download), with the denial handled gracefully (settings row says it is off and links to system settings).
- **Background update checks** — `WorkManager` periodic work reads the on/off switch and interval from settings. Default off until the user turns it on. Intervals: a few fixed choices (for example 6 h / 12 h / 24 h) mapped to `PeriodicWorkRequest`; network constraint (connected, not metered by choice via an "Only on Wi-Fi" switch if cheap to add) and battery-not-low. The worker runs extension catalogue/update checks natively (reusing the `source-runtime` `ExtensionHost`), diffs chapters against the native store, writes new rows, then posts notifications and updates widget data. Settings live in a **Settings** page: on/off switch + interval + last check time + a "Check now" action.
- **Doze / reboot** — WorkManager persists across reboot; no custom receiver needed for the check itself.

### Widgets (native Kotlin, Jetpack Glance)

All three are Glance widgets (`GlanceAppWidget` + `GlanceAppWidgetReceiver`), declared in the app manifest with their own `appwidget-provider` metadata, updating when data changes (store write) and on a periodic refresh where the platform requires it.

1. **Latest updates** — the most recent new chapters across the library, one row per title (cover, title, chapter), newest first, with an empty state ("No new chapters. Add titles or check for updates."). Tapping a row opens that manga's details screen.
2. **Continue reading** — the last few read titles (cover, title, chapter, progress), newest first. Tapping opens the reader at the saved chapter/page.
3. **New-chapter count** — a compact count of unread new chapters (with a muted "0" state). Tapping opens the Updates screen.

Tapping any widget opens the right in-app screen through a deep link (`yomuverse://…` scheme handled by `MainActivity`, forwarded to the web layer after `appReady`), not just the app's default tab.

### Data native code can read (designed now)

Notifications and widgets run without the WebView, so the data they need cannot live only in JS/WebView storage. The native layer owns the data store and the web UI goes through the Capacitor plugin for it.

- **Where the Stages 1–6 draft keeps data today:** library and reading history in the WebView's `localStorage` (`android/web/src/store.ts`), downloads in a native JSON index (`files/downloads/index.json`, `DownloadStore.kt`). Neither `localStorage` nor the download index is reachable in the form widgets/workers need, so the first task of this stage is to move Library, History, the selected source and the update-check results into the native store below (shared with the existing download index) before wiring notifications and widgets. The schema is fixed here now so nothing has to be redesigned later.
- **One native SQLite database** in app-private storage (`context.getDatabasePath("yomuverse.db")`), opened by a shared Kotlin helper used by the plugin, the WorkManager worker and the Glance widgets.
- **Core tables (draft, final column names stay in the schema doc):**
  - `manga` — local id, source id, source manga URL, title, cover (local cached file path once fetched), status, added-at.
  - `library` — manga id, added-at, categories/flag.
  - `chapters` — local id, manga id, chapter URL, name, number, uploaded-at, read flag, bookmark flag.
  - `recent` — manga id, chapter id, page index, updated-at.
  - `downloads` — chapter id, state, progress, local path, error.
  - `new_chapters` — chapters found by update checks that the user has not seen yet (manga id, chapter id, found-at); the count and Latest updates widgets and the New-chapter notification all read this table.
  - `settings` / SharedPreferences — background check on/off, interval hours, last check time, last-notified state.
- **Covers for widgets** are cached as small image files in app-private storage (the `manga.cover` path), so Glance can show them offline.
- **One write path / one change signal:** the store helper writes rows and emits a change callback; the plugin notifies the web UI and the widgets refresh from the same callback. No second list kept in JS.
- **Widget reads are plain queries** (no JS bridge), so the widgets work on a cold start before the WebView has loaded.
- **Deep links:** `MainActivity` accepts `yomuverse://manga/<id>`, `yomuverse://read/<mangaId>/<chapterId>`, `yomuverse://updates`; widget rows and notifications build these intents, and the web layer routes to the matching screen.

## Risks

- **Biggest:** loading and running existing (Mihon/Tachiyomi-style) extensions on the phone without the laptop. Stage 1 exists to settle this first.
- The desktop's background work (API layer, storage, downloads) has to be written fresh for Android.
- The reader and the bottom-nav layout need mobile rework.
- Two test phones (Android 13 and Galaxy S25 on Android 16), with Android 8.0 as the oldest supported.

## Open / not decided

- Which one extension to use for the Stage 1 test: pick one from the default Keiyoushi repos when building (for example MangaDex).
- Fallback details (companion-first) only if Stage 1 fails.