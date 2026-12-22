<p align="center"><img src="./resources/logo-mark.png" alt="YomuVerse" width="128"></p>

<h1 align="center">YomuVerse</h1>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-x64-e85a3c" alt="Windows x64">
  <a href="https://github.com/Suwayomi/Suwayomi-Server"><img src="https://img.shields.io/badge/Engine-Suwayomi-e85a3c" alt="Suwayomi engine"></a>
  <img src="https://img.shields.io/badge/Electron%20·%20React%20·%20TypeScript-desktop-e85a3c" alt="Electron · React · TypeScript">
  <img src="https://img.shields.io/badge/Local--first-no%20account-e85a3c" alt="Local-first">
</p>

<p align="center">Desktop manga reader for Windows</p>

YomuVerse is a free and open source desktop reader. It runs a pinned [Suwayomi-Server](https://github.com/Suwayomi/Suwayomi-Server) engine as a sidecar on your own machine, so the sources you read from, your library, and your reading data stay on your disk — no account, no cloud. It reuses the Mihon-style extension ecosystem, so the sources you use on your phone work on your computer too.

YomuVerse is an independent project, not affiliated with Mihon, Tachiyomi or Suwayomi. It hosts no content: everything you read comes from the extensions you install and the servers those extensions connect to.

## Watch the advert

A 42-second look at YomuVerse: library, discover, reader, quick search and updates, all running locally.

<p align="center">
  <a href="#watch-with-sound">
    <img src="./resources/readme-images/advert-preview.webp" alt="YomuVerse advert preview. Click to watch with sound." width="100%">
  </a>
</p>

<p align="center"><sub>Click the preview to watch the full advert with sound.</sub></p>

### Watch with sound

<!-- ADVERT_VIDEO_URL: replace this line with the https://github.com/user-attachments/assets/... link -->

Full advert (MP4, 42 s): [./resources/ad/yomuverse-ad-final.mp4](./resources/ad/yomuverse-ad-final.mp4)

![Library](./resources/readme-images/library.png)

| Discover / Catalogue | Discover sources |
|-----------------------|------------------|
| ![Discover / Catalogue](./resources/readme-images/discover-catalogue.png) | ![Discover sources](./resources/readme-images/discover-sources.png) |
| **Recent** | **Extensions** |
| ![Recent](./resources/readme-images/recent.png) | ![Extensions](./resources/readme-images/extensions.png) |

## Features

Features of YomuVerse include:

### Library

Your shelf lives in the engine and the app reads it directly — there is no second list kept in the renderer, so nothing drifts.

- **Shelf** — every saved title appears with its cover, unread-count badge, source name and status (the engine's own reading state, never inferred from how far you've read).
- **Categories** — titles are filed under the engine's own groupings (FR-LIB-14). The tab strip only appears once you've filed something, and filing uses add/remove set operations so a diff bug can't empty every grouping a title belongs to.
- **Date added** — the shelf can sort by when a title was added (`inLibraryAt`), newest first.
- **Add / remove** — toggle a title in or out of the library from Details or the shelf; reading progress carries over by chapter number even after an extension is removed.

### Discover / Catalogue

Discovery is the engine's catalogue offered through the app UI, browsed a page at a time.

- **Catalogue** — install and uninstall sources from extension repos, filter by name, language, or store, switch between grid and list, and sort the results. Refresh brings extension updates.
- **Genre rows** — titles surface in genre/category rows with lazy-loaded covers.
- **Carousel** — a horizontal carousel of featured titles.
- **All titles** — a full browse list with search, filters and sorting.
- **Source bookmark** — jump to where a title is available.

### Discover sources

Not every source carries every title, so the app shows you where to read.

- **Where to read** — for any title, Discover lists the sources that offer it, so you can pick the one you want.
- **Find in sources** — search across sources to locate a title.
- **Source bookmark** — jump straight to a source's page for a title.

### Recent

A continue list so you can pick up where you left off.

- **One row per title** — the most recently opened chapter per source + manga, newest first, capped at 200 rows with "Show more" in steps of 40.
- **Continue / Read again** — "Continue Ch N" at the saved page for in-progress chapters; "Continue <next label>" or "Read again" at page 1 for finished ones.
- **Progress bar** — how far through the chapter you are (0–100), with a page counter ("3 / 31").
- **Day grouping** — rows are grouped by Today, Yesterday, This week, month names and Earlier.
- **Filter** — client-side title filter narrows the list.

### Extensions

Extensions run through the pinned Suwayomi-Server engine, and you choose which repos to trust.

- **Extension catalogue** — install, update and uninstall sources from extension repos (FR-EXT-01..08). Installing runs untrusted extension code, so it stays an explicit, separate decision — the catalogue only links to Extensions.
- **Repos** — first-launch setup lets you pick extension repos before the app opens; the 18+ gate keeps adult extensions hidden until you turn on "Show adult content" in Setup or Settings.
- **Suggestions** — extensions that could add a source you haven't installed are offered as plain suggestions, filtered by NSFW and obsolete status.
- **Visit source** — open a source's page directly from Extensions.

### Novel

YomuVerse also carries novels through the same pinned Suwayomi-Server engine. Novels sit alongside manga in Library and Discover, with their own reading progress, categories and source tracking. The reader renders novel text pages and persists your position so you can continue where you left off.

> A novel page screenshot can be added to `resources/readme-images/` and referenced above once available.

## Download / Getting started

### Prerequisites

- **Node.js 20 or newer** (`engines.node` in [package.json](package.json)).
- **Windows** — the app targets Windows x64 and ships as an NSIS installer.
- **Java on `PATH`** — the engine is a JVM process; the verified runtime in [docs/engine-api-notes.md](docs/engine-api-notes.md) is Java 21. Use `YOMU_JAVA` to point at a specific `java` executable if needed.

> [!WARNING]
> The engine jar (~174 MB) is **not** in the repo. A fresh clone will not start until you fetch it.

### Install and run

Clone the repository, then from its root:

```bash
npm install
npm run engine:fetch
npm run dev
```

`engine:fetch` downloads the pinned release asset and refuses to keep it unless the SHA-256 matches the pin in [package.json](package.json).

### Build, test, lint

```bash
npm run build       # electron-vite build
npm run start       # electron-vite preview (run the built output)
npm run test        # vitest run
npm run test:watch  # vitest in watch mode
npm run lint        # eslint .
npm run typecheck   # tsc for both the node and web configs
npm run readme:check  # verify README sections and images are present
```

Other scripts:

| Script | What it does |
|---|---|
| `npm run engine:codegen` | Regenerate the typed engine client from a running engine |
| `npm run engine:fetch -- --from` | Seed the engine jar from a local file instead of downloading |
| `npm run spike` | Run the in-app scroll-performance spike harness |
| `npm run readme:check` | Verify the README contains the feature sections and that every referenced image exists |

## Tech stack

| Layer | Choice |
|---|---|
| Shell | Electron 44, electron-vite 6, electron-builder 26 (NSIS) |
| UI | React 19, TypeScript (strict), Tailwind CSS 4, Framer Motion, lucide-react |
| State & data | Zustand, TanStack React Query, better-sqlite3, typed GraphQL client |
| Engine | Suwayomi-Server v2.4.2366 (bundled JVM sidecar) |
| Tooling | Vitest, ESLint, `tsc` typecheck |
| Android (in progress) | Capacitor 9, native Kotlin source-runtime (Mihon/Tachiyomi 1.7 extension API), Vite + React 19, Gradle 9.3 / AGP 9.1 |

## Project structure

- [src/main/](src/main/) — Electron main process: engine sidecar, IPC handlers, SQLite, discovery, CSP.
- [src/renderer/](src/renderer/) — React UI: app shell, components, feature folders, stores.
- [src/preload/](src/preload/) — the bridge the renderer is allowed to call.
- [src/shared/](src/shared/) — types, config, and settings shared by both processes.
- [resources/](resources/) — app icons, a single `readme-images/` folder with every README screenshot, and the (git-ignored) `engine/` folder the jar lands in.
- [scripts/](scripts/) — `fetch-engine.mjs`, engine codegen, `readme-check.mjs`, and evidence-capture helpers.
- [docs/](docs/) — `engine-api-notes.md`, known gotchas, handoffs, and `docs/evidence/`.
- [info/](info/) — the spec set: [SRS](info/YomuVerse-SRS.md), [PRD](info/PRD.md), [ROADMAP](info/ROADMAP.md), [STAGES](info/STAGES.md), [ANDROID-PLAN](info/ANDROID-PLAN.md).
- [android/](android/) — the standalone Android app (in progress): Capacitor shell (`app/`), native source host (`source-runtime/`), and its Vite + React mobile UI (`web/`).
- [package.json](package.json) — scripts, dependency pins, the engine pin, and the electron-builder config.

## How it works

```mermaid
flowchart LR
  R[Renderer - React] -->|preload bridge| M[Main process]
  M -->|spawn + supervise| E[Suwayomi-Server sidecar - 127.0.0.1]
  R -->|GraphQL over loopback| E
  M -->|Authorization header injected| E
  M --> D[(SQLite + settings.json)]
```

The main process owns the engine: it starts the jar with a fixed heap and a loopback-only port, injects the `Authorization` header into image requests, and supervises restarts. The renderer talks to the engine through a typed GraphQL client; routing uses engine numeric IDs (`/manga/:id`, `/read/:id`), never keys.

## Status

The Windows desktop app is built across all planned stages — foundation, engine sidecar, storage, first-launch setup, extensions and Browse, Reader, Library, Recent, Updates, Downloads and offline reading, Novels, backups and storage tools, settings, the tours, the installer and the update UI. What is still open is listed in [info/STAGES.md](info/STAGES.md).

| Platform | Status |
|---|---|
| Desktop — Windows (Electron) | Built — NSIS installer `release/YomuVerse Setup 0.1.0.exe` (not yet published on GitHub); pending: GitHub release + auto-updater wiring, novel page screenshot |
| Android — standalone (Capacitor shell + native Kotlin source plugin) | In progress — Stages 1–6 written (compile-only, not yet tested on a phone), Stage 7 Notifications + Widgets planned |
| Linux / macOS | Not started |

Build order and the per-stage plans live in [info/ROADMAP.md](info/ROADMAP.md) (desktop) and [info/ANDROID-PLAN.md](info/ANDROID-PLAN.md) (Android).

## Deployment

Packaging is configured in the `build` block of [package.json](package.json). Build the Windows installer with:

```bash
npm run build:exe
```

That bundles the app with electron-vite, regenerates the installer artwork with `scripts/make-installer-assets.py` (needs Pillow), then runs electron-builder and writes `release/YomuVerse Setup <version>.exe`. The installer is x64 and per-user (installs to `%LOCALAPPDATA%\Programs\YomuVerse`, no admin prompt) with desktop and Start menu shortcuts, ships the engine jar as an `extraResources`, and walks through four screens: Welcome, install location, Installing, Finish (`build/installer.nsh` + `build/installer-overrides.nsh`). Uninstalling keeps your library and settings by default; in-place upgrades close a running YomuVerse cleanly first.

## Screenshots

A gallery will be added after the first public build. The setup screen at the top of this page is the current capture.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the commands to run
before a PR (`npm run lint`, `npm run typecheck`, `npm run test`, `npm run readme:check`), commit conventions, and the
pull request checklist.

## Issues, Feature Requests and Contributing

Questions and quick bug reports are welcome on [Discord](https://discord.gg/BhgUAXHKzr). Anything that needs tracking belongs in a GitHub issue. Before filing, check the open issues — one issue per problem. For bugs, include your OS, the extension and series involved, and the steps that reproduce it. For feature requests, describe what you want to do and why; source requests belong in the extension repo that hosts the source.

## Disclaimer

YomuVerse isn't affiliated with Mihon, Tachiyomi, Suwayomi or any extension repo. It doesn't host any content; extensions fetch it from third-party sites.

## Acknowledgements

Bundles [Suwayomi-Server](https://github.com/Suwayomi/Suwayomi-Server) (MPL-2.0) as its local engine, and reuses the Mihon-style extension ecosystem it supports. YomuVerse is independent and is not affiliated with Mihon, Tachiyomi or Suwayomi; it hosts no content.

## License

MIT. See [LICENSE](LICENSE).

## Author

Built by [Jonathan Ogunmuyiwa](https://jonworld.vercel.app) · [GitHub](https://github.com/ogunmuyiwajonathan) · [LinkedIn](https://www.linkedin.com/in/jonathan-ogunmuyiwa)
