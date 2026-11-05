<p align="center"><img src="resources/logo-mark.png" width="120" alt="YomuVerse logo mark — an open book with a sparkling page"></p>

<h1 align="center">YomuVerse</h1>

<p align="center">Desktop manga reader for Windows</p>

<p align="center"><img src="docs/evidence/setup-repos-grouped.png" width="800" alt="YomuVerse first-launch setup wizard on the Repos step, listing selectable extension repos"></p>

YomuVerse is a local-first desktop reader. It runs a pinned [Suwayomi-Server](https://github.com/Suwayomi/Suwayomi-Server) engine as a sidecar on your own machine, so the sources you read from, your library, and your reading data stay on your disk — no account, no cloud.

YomuVerse is an independent project, not affiliated with Mihon, Tachiyomi or Suwayomi. It hosts no content: everything you read comes from the extensions you install and the servers those extensions connect to.

## Features

- **First-launch setup wizard** — five resumable steps (welcome, engine, repos, 18+ choice, ready) that check your data folder, report engine progress, and let you pick extension repos before the app opens.
- **Extension catalogue** — install and uninstall sources from extension repos, filter by name, language, or store, switch between grid and list, and sort the results. Refresh brings extension updates.
- **Adult-content gate** — 18+ extensions stay hidden until you turn on "Show adult content" in Setup or Settings; the Extensions screen tells you how many are hidden.
- **Engine bundled and pinned** — Suwayomi-Server `v2.4.2366` is downloaded once, hash-verified against the pin in [package.json](package.json), and started locally on a loopback port with basic auth.
- **Local storage** — SQLite for reading data, `settings.json` for preferences, and a data-folder pointer so the library lives where you chose, not inside the app bundle.
- **Flat, collapsible sidebar navigation** — Library, Browse, Extensions, Settings and the rest sit one click away, with shortcuts for the main screens (`Ctrl+1`–`Ctrl+6`, `Ctrl+,`) and the engine's version always on show.
- **Verified against the real engine** — all 27 SRS VERIFY items were answered against a live engine and recorded in [docs/engine-api-notes.md](docs/engine-api-notes.md), not assumed.

## Tech stack

| Layer | Choice |
|---|---|
| Shell | Electron 44, electron-vite 6, electron-builder 26 (NSIS) |
| UI | React 19, TypeScript (strict), Tailwind CSS 4, Framer Motion, lucide-react |
| State & data | Zustand, TanStack React Query, better-sqlite3, typed GraphQL client |
| Engine | Suwayomi-Server v2.4.2366 (bundled JVM sidecar) |
| Tooling | Vitest, ESLint, `tsc` typecheck |

## Getting started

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
```

Other scripts:

| Script | What it does |
|---|---|
| `npm run engine:codegen` | Regenerate the typed engine client from a running engine |
| `npm run engine:fetch -- --from` | Seed the engine jar from a local file instead of downloading |
| `npm run spike` | Run the in-app scroll-performance spike harness |

## Project structure

- [src/main/](src/main/) — Electron main process: engine sidecar, IPC handlers, SQLite, discovery, CSP.
- [src/renderer/](src/renderer/) — React UI: app shell, components, feature folders, stores.
- [src/preload/](src/preload/) — the bridge the renderer is allowed to call.
- [src/shared/](src/shared/) — types, config, and settings shared by both processes.
- [resources/](resources/) — app icons and the (git-ignored) `engine/` folder the jar lands in.
- [scripts/](scripts/) — `fetch-engine.mjs`, engine codegen, and evidence-capture helpers.
- [docs/](docs/) — `engine-api-notes.md`, known gotchas, handoffs, and `docs/evidence/`.
- [info/](info/) — the spec set: [SRS](info/YomuVerse-SRS.md), [PRD](info/PRD.md), [ROADMAP](info/ROADMAP.md), [STAGES](info/STAGES.md).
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

MVP is Stages 0–4. Current state, from [info/STAGES.md](info/STAGES.md):

| Stage | Status |
|---|---|
| Pre — engine spike | Done |
| 0 — Foundation | Done |
| 1a — Engine | Done |
| 1b — Storage | Done |
| 1c — First-launch wizard | Done |
| 2 — Discovery (extensions, browse) | In progress |
| 3 — Reader, 4 — Library | Not started |

Build order and the per-stage plan live in [info/ROADMAP.md](info/ROADMAP.md).

## Deployment

Packaging is configured in the `build` block of [package.json](package.json): electron-builder produces a per-user NSIS x64 installer with desktop and Start menu shortcuts, and ships the engine jar as an `extraResources`. The repo does not yet define an npm script that runs electron-builder.

## Screenshots

A gallery will be added after the first public build. The setup screen at the top of this page is the current capture.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the commands to run
before a PR (`npm run lint`, `npm run typecheck`, `npm run test`), commit conventions, and the
pull request checklist.

## Acknowledgements

Bundles [Suwayomi-Server](https://github.com/Suwayomi/Suwayomi-Server) (MPL-2.0) as its local engine, and reuses the Mihon-style extension ecosystem it supports. YomuVerse is independent and is not affiliated with Mihon, Tachiyomi or Suwayomi; it hosts no content.

## License

MIT. See [LICENSE](LICENSE).

## Author

Built by [Jonathan Ogunmuyiwa](https://jonworld.vercel.app) · [GitHub](https://github.com/ogunmuyiwajonathan) · [LinkedIn](https://www.linkedin.com/in/jonathan-ogunmuyiwa)
