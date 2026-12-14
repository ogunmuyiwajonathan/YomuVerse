# Contributing to YomuVerse

Contributions are welcome — bug reports, fixes, and features all count. This page lists what
you need to run the project and what a good pull request looks like here.

## Getting set up

Prerequisites: **Node.js 20+**, **Windows**, and a **Java runtime on `PATH`** (the engine is a
JVM process; the verified runtime is Java 21). Use `YOMU_JAVA` to point at a specific `java`
executable if yours is not on `PATH`.

From a fresh clone:

```bash
npm install
npm run engine:fetch
npm run dev
```

`npm run engine:fetch` downloads the pinned Suwayomi-Server jar and verifies its SHA-256 against
the pin in `package.json`. It will not keep a jar that fails the hash check.

## Before you open a pull request

Run all three; every one of them is a real script in `package.json`:

```bash
npm run lint
npm run typecheck
npm run test
```

Add or update tests for anything that changes behaviour. The suite runs on Vitest
(`npm run test:watch` while you work).

Useful extras:

| Script | What it does |
|---|---|
| `npm run build` | electron-vite production build |
| `npm run start` | preview the built output |
| `npm run engine:codegen` | regenerate the typed engine client |
| `npm run spike` | the in-app scroll-performance spike harness |

## Making changes

- **Scope your change.** The codebase is split into feature folders under `src/main/`,
  `src/renderer/`, and `src/shared/`. Keep files small and keep shared state behind the data
  layer.
- **TypeScript strict, no `any`.** `npm run typecheck` must pass clean.
- **Persist through the data layer**, not the DOM or the window — settings live in
  `settings.json`, reading data in SQLite.
- **Never parse extension index files.** Hand the URL to the engine and surface the engine's
  result.
- **Mockups are style, not spec.** The contract is
  [`info/YomuVerse-SRS.md`](info/YomuVerse-SRS.md); where a mockup disagrees, the SRS wins.
- **Record evidence.** Screenshots and command output go under `docs/evidence/` — see how existing
  folders there are laid out.

## Commits

This repo uses Conventional Commit-style subjects with a scope, for example:

```
feat(stage-2): grid-first layout and a styled sort menu
fix(shell): keep the shell when the engine dies after boot
docs(stages): record the grouped, locked repo list
```

There is no commitlint hook enforcing this — if your message describes what changed and why, it
is fine.

## Pull request checklist

- [ ] `npm run lint` passes
- [ ] `npm run typecheck` passes
- [ ] `npm run test` passes
- [ ] New or changed behaviour has tests
- [ ] The description says what changed and why
- [ ] Behaviour changes include evidence (command output or a screenshot)

## Reporting bugs

Open an issue with:

- YomuVerse version (`package.json` / the About screen) and the engine version shown in the
  sidebar (for example `Engine v2.4.2366`)
- Windows version and Node version, if you were running from source
- The exact command or steps that reproduce it
- What you expected, what actually happened, and any log output

`*.log` files and `seed-repos.json` are git-ignored on purpose — scrub personal data before
pasting anything into an issue.

## Project docs

Read [`info/README.md`](info/README.md) first; it maps every requirement to the file that answers
it. Then the [SRS](info/YomuVerse-SRS.md) (source of truth), [PRD](info/PRD.md) (context),
[ROADMAP](info/ROADMAP.md) (build order), and [STAGES](info/STAGES.md) (progress).
