# YomuVerse — Product Requirements Document (PRD)

| | |
|---|---|
| **Version** | 0.4 (draft) |
| **Date** | 2026-12-04 |
| **Owner** | Jonathan Ogunmuyiwa |
| **Companion docs** | `info/YomuVerse-SRS.md` (detailed requirements), `info/ROADMAP.md` (build order), `info/README.md` (reference map) |

---

## 1. Problem

Mihon is the reference experience for reading manga from many sources, but it only runs on Android. On a Windows laptop the options are either browser-based front-ends that need a separately run server, or desktop readers that lack Mihon's extension ecosystem, library, update checking, and polish. Reading long vertical chapters is also tiring by hand: scrolling constantly for an hour is the real pain point.

## 2. Vision

> **YomuVerse is a Windows desktop manga reader that feels like Mihon, installs like a normal app, keeps everything on your own laptop, and can scroll chapters for you.**

## 3. Positioning

| | Mihon | Server + web UI setups | Other desktop readers | **YomuVerse** |
|---|---|---|---|---|
| Runs on a Windows laptop | No | Yes, with setup | Yes | **Yes, one installer** |
| Mihon-style extensions | Yes | Yes | Mostly no | **Yes (bundled engine)** |
| You choose where data lives | Limited | Server-side | Varies | **Yes, two folders** |
| First-class auto-scroll | No | Rarely | Rarely | **Yes, the signature feature** |
| Account needed | No | Sometimes | No | **No** |

We do not compete by inventing sources or hosting content. We compete on **desktop experience, reader quality, and control over your data**.

**Existing desktop readers that bundle their own Suwayomi instance** include **Moku** and **Tachidesk-JUI**. Both ship a desktop app that manages its own server, so the "no desktop option" framing is not accurate. YomuVerse differentiates on the **reader** — first-class auto-scroll, per-manga reader memory, and keyboard control — plus the Mihon-class library, update checking, and extension management that those clients only partly cover.

## 4. Product principles

1. **Local-first.** Your library, progress, and downloads live on your machine. No account, no cloud, no telemetry.
2. **The reader is the product.** Auto-scroll, smooth scrolling, preloading, and keyboard control get the most polish.
3. **Honest data.** We only show what sources actually provide. No invented ratings, counts, or "trending" lists.
4. **Safe by default.** Adult content is off until the user confirms. The public build ships clean (no preloaded repos).
5. **Fast on modest hardware.** Designed and measured on a CPU-only Windows laptop.
6. **One installer, no setup.** The engine and runtime are bundled; the user never installs Java or runs a server.

## 5. Goals and non-goals

### Goals (v1)
- G1. Read manga from installed extensions on a Windows laptop with a Mihon-class feature set.
- G2. Deliver a reader with smooth auto-scroll in webtoon mode and auto page-turn in paged mode.
- G3. Keep all user data local, in folders the user can choose and move safely.
- G4. Support offline reading through downloads and local `.cbz` files.
- G5. Notify the user of new chapters without opening the app (tray mode).
- G6. Ship as a normal installer with auto-update.

### Non-goals (v1)
- Accounts, sign-in, cloud sync.
- Trending, recommendations, real likes and comments (UI demo only, behind a flag).
- Tracking services (AniList, MAL), our own plugin system, translation/OCR.
- macOS, Linux, mobile.
- Hosting or bundling any manga content or extensions.

## 5.1 Target users

| Persona | Needs |
|---|---|
| **The owner (primary)**: reads daily on a Windows laptop, may have limited or unreliable internet | Fast reader, auto-scroll, offline downloads, control over disk location, notifications for new chapters, a clean look |
| **Demo audience (secondary)**: clients or reviewers | A polished demo, including the Community UI with sample data |

## 6. User stories

**Setup**
- US-01. As a new user, I run one installer and the app works without installing anything else.
- US-02. As a new user, I pick where my data and downloads are stored on first launch.
- US-03. As a new user, I tap Install on an extension from a ready list instead of pasting repo links.

**Discovering**
- US-04. I can search a source and open a manga to see its description, genres, status, and chapters.
- US-05. I can add a manga to my library, choose a category, and mark it as a favourite.
- US-06. Adult content is hidden until I confirm I am 18 or older.

**Reading**
- US-07. I can read a chapter in vertical or paged mode, left-to-right or right-to-left.
- US-08. I press Space and the chapter scrolls by itself; I can change speed with the arrow keys and pause by touching the wheel.
- US-09. When a chapter ends, I get a prompt to continue to the next one.
- US-10. I can hide all interface elements (focus mode) and use the keyboard for everything.
- US-11. When I reopen a manga, it resumes exactly where I stopped.
- US-12. I can bookmark a page.

**Keeping up**
- US-13. I see unread counts, an Updates feed, and a Windows notification when new chapters arrive, even if the window is closed to the tray.
- US-13a. When a new version of YomuVerse is out I see it without hunting for it: a small update button appears, the sidebar says "Update available", and a card explains what changed at launch. I start the download and restart when I choose — the app never restarts itself — and it stays quiet about updates when I'm offline or when I've skipped that version.
- US-14. I can download chapters and read them with no internet.
- US-15. I can drag a `.cbz` file into the app and read it.

**Owning my data**
- US-16. I can see how much space the library, downloads, and caches use, and clear caches.
- US-17. I can move my data or downloads folder to another drive without losing anything.
- US-18. I can back up my library and settings to one file and restore them on another laptop.
- US-19. I can see my reading statistics (chapters read, time, streaks).

**Everyday use**
- US-20. I can open the app from a desktop shortcut and jump anywhere with Ctrl+K.
- US-21. I can hide the window instantly with one global shortcut.

## 7. Success metrics

The app has no telemetry, so these are **verified benchmarks and acceptance checks**, not analytics.

| Metric | Target |
|---|---|
| Time to first window | 3 s or less on the reference laptop |
| Engine ready after launch | 15 s or less |
| Auto-scroll smoothness in a 100+ page chapter | Holds 60 fps on integrated graphics |
| Memory growth over a long webtoon chapter | Bounded (no continuous growth) |
| Folder move / restore | Zero data loss in test runs, including simulated failure and rollback |
| Offline reading | A downloaded chapter opens with the network off |
| Clean install | Installer works on a fresh Windows 11 machine with no extra software |
| Resume accuracy | Reopened chapter returns to the saved position every time |
| Crash resilience | Source or engine failures never close the app |

## 8. Scope by release

| Tier | Meaning | Contents (see SRS priorities) |
|---|---|---|
| **MVP (P0)** | Usable app you can read with every day | Sidebar shell, setup wizard, engine, extensions, browse, details, reader with auto-scroll, library, favourites, categories, recent, folder choice, 18+ gate |
| **v1 (P1)** | Release candidate | Updates and notifications, tray and boss key, downloads and offline, statistics, backup/restore, rebindable shortcuts, themes, About, Ctrl+K, installer and auto-update (floating update button, an anchored update panel, a launch "What's new" card, one OS notification per release, and quiet offline behaviour — FR-ABOUT-05f–05s; ships only in the locked Final Stage), Community UI demo. **2026-12-04 additions:** full backup/restore + Mihon/Tachiyomi import (FR-DATA-14/15), local source folder (FR-DL-08), smart downloads (FR-DL-09), global search (FR-BRW-06/10), source migrate with progress (FR-DET-12), library sort/filter completeness (FR-LIB-16), private mode (FR-LIB-08 extended), AMOLED black (FR-SET-10), data saver (FR-SET-11), storage manager (FR-DATA-16), expanded command palette actions (FR-CMD-04) |
| **Later (P2)** | After v1 | Sign-in, Trending, real likes/comments with moderation, `.cbz` export. **Reader upgrades** (double-page, crop borders, preload next, color filters, tap zones, reading-goal timer, per-manga reader settings) live only in `info/BACKLOG.md` under “Reader upgrades (unscheduled)” — no IDs, no stage slot |

## 9. Key product decisions

| Decision | Choice | Reason |
|---|---|---|
| Source mechanism | Bundled Suwayomi-Server running Mihon-style extensions | Reuses the mature extension ecosystem instead of rebuilding scraping |
| Extension delivery | User installs from repos at runtime; preloaded repo list in the owner's private build only | Keeps the public build clean and extensions up to date |
| Navigation | Flat, collapsible sidebar, no "More" page | Everything one click away; collapses to icons |
| Data ownership | Engine owns library/downloads; YomuVerse owns favourites, bookmarks, reader prefs, events | Avoids duplicating engine logic while keeping our features |
| Community features | UI built now, mock data, flagged off | Lets us demo and design now without shipping dead buttons |
| Adult content | Off by default, self-declared age confirmation | Responsible default; not described as verification |

## 10. Risks (summary; full list in the SRS)

- The engine's real behaviour may differ from assumptions (mitigation: verify first, document findings).
- Extensions and sources break (mitigation: update badges, multiple repos, local `.cbz`).
- Large installer because of the bundled runtime (mitigation: trim the runtime, measure early).
- Legal exposure from third-party sources (mitigation: no bundled sources, clean public build, disclaimer).

## 11. Open product questions

1. Webtoon-first or paged-first polish? **Assumed: webtoon-first.**
2. Personal use only, or public release? **Assumed: personal first; public build kept clean from day one.**
3. Is the "YomuVerse" name and domain available? **Not yet checked.**
4. Code signing before sharing the installer? **Not planned for v1.**

## 12. Release criteria

v1 ships when: every stage's **"Done when"** checks in `info/ROADMAP.md` pass for every stage up to Ship, the **MVP checkpoint** (SRS 12.1) passes on a clean Windows 11 laptop, the installer works with no prerequisites, the public-build variant (no repos, adult off, no real art) has been built and checked, and About includes the required licenses and disclaimer.

---

## Change log

| Version | Date | Notes |
|---|---|---|
| 0.1 | 2026-10-12 | First draft from planning conversation and mockup review |
| 0.2 | 2026-10-14 | Applied decision D-12: corrected §3 positioning (Moku and Tachidesk-JUI already bundle their own Suwayomi instance, so the "no desktop option" framing was wrong); reworded §12 release gate to "each stage's Done-when checks + the SRS 12.1 MVP checkpoint" |
| 0.3 | 2026-12-04 | **Auto-update experience stated (FR-ABOUT-05f–05s) — docs only, no code.** Added user story **US-13a**: a small update button appears when a version is out, the sidebar says "Update available", a launch card explains what changed, the user starts the download and chooses when to restart, the app never restarts itself, and it stays quiet offline and for a skipped version. §8 v1 row now spells out the auto-update surface (floating update button, anchored update panel, launch "What's new" card, one OS notification per release, quiet offline behaviour) and notes it ships only in the locked Final Stage. |
| 0.4 | 2026-12-04 | **Priority A1–A5, library polish and QoL stated — docs only, no code.** Owner asked for full backup/restore + Mihon/Tachiyomi import, a local source folder, smart downloads, global search, source migrate with progress, library polish (continue reading, unread badges, sort by last read/latest/unread, filter downloaded/unread/completed, private mode), theme accent, AMOLED black, data saver, storage manager and an extended command palette. §8 v1 row lists these IDs; §8 Later drops global search and source migration (now v1) and points reader upgrades at `info/BACKLOG.md` “Reader upgrades (unscheduled)” only. Accent colour already ships as FR-SET-01. Ctrl+K stays the palette. Tours, splash and the GitHub Final Stage stay last. Stage slots: A4/A5/library/palette → Stage 4; A2/A3/data-saver → Stage 5; A1/AMOLED/storage → Stage 7. |
