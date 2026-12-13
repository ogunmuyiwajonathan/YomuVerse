# YomuVerse — Reference Map

| | |
|---|---|
| **Purpose** | Tell the implementing agent which file to open for a given requirement, and what survives Section 11 overrides |
| **Version** | 0.2 |
| **Date** | 2026-10-14 |

This is **instruction #1 in the ROADMAP shared prompt header**. Read it before any stage.

---

## Project documents

Read in this order. Where documents disagree, the one on the left wins.

| Order | File | Role |
|---|---|---|
| 1 | `info/README.md` (this file) | Reference map. Which asset answers which requirement |
| 2 | `info/YomuVerse-SRS.md` | **Single source of truth.** Requirement IDs are the contract |
| 3 | `info/PRD.md` | Product context and rationale only |
| 4 | `info/ROADMAP.md` | Build order and stage prompts |
| 5 | `info/STAGES.md` | Progress tracker, VERIFY tracker, and the **Decision log (D-01…D-12)** |
| — | `info/TEST-PROFILES.md` | How to run the app against a throwaway profile (clean-slate testing) |
| — | `info/References/*.png` | **Visual style only.** Never a spec |

**Authority rule (SRS 1.1):** where a mockup conflicts with the SRS, **the SRS wins**. Section 11 (Design Overrides) is the explicit list of what mockups get deleted. This is not theoretical — see the override column below.

---

## Mockup boards — what survives Section 11

Six YomuVerse boards in `info/References/`. Only **two** are usable close to as drawn.

| File | Screen | Informs | Removed by Section 11 / SRS | Verdict |
|---|---|---|---|---|
| `board-library.png` | Library — **composite**: Library, a "More" page, and a Data and storage panel | FR-LIB-01..05, FR-NAV-01, FR-DATA-01 | "More" nav page (FR-NAV-01); Quick access panel, Trending / New releases / Most read (FR-LIB-04); right-hand "Recently opened" panel (FR-LIB-04); categories Completed/Dropped (FR-LIB-06 wants Reading/Plan to read/Finished); user "Jonathan / Online" badge (FR-NAV-08) | **Style only** — rebuild layout |
| `board-reader.png` | Reader | FR-RDR-01, 04, 10..16, 20, 26..29 | Sidebar visible while reading (FR-NAV-06); user badge (FR-NAV-08) | **Style + structure** — keep top bar and bottom scrubber, hide sidebar |
| `board-browse.png` | Browse / Search | FR-BRW-01..05 | Trending Now / New Releases / Top Rated banners (FR-BRW-02 wants Popular/Latest per source); star ratings and counts (FR-BRW-05); genre chips as category filters (FR-DET-09); user badge (FR-NAV-08) | **Style only** — rebuild layout |
| `board-details.png` | Details / Chapters | FR-DET-01..06 | Rating 9.8 (124k) (FR-DET-09); Author and Artist bio cards (FR-DET-09); "More like this" and Related tab (FR-DET-09); paginated chapter list (FR-DET-04 wants virtualized); user badge (FR-NAV-08) | **Style only** — keep header, delete everything below the description |
| `board-data-storage.png` | Data and storage | FR-DATA-01..09 | None | **Usable as drawn** |
| `board-settings.png` | Settings (composite) | FR-SET-01..06, FR-SYS-01, FR-ABOUT, FR-SETUP-02 | **"Sources" section is wrong** — SRS 10 replaces it with the Extensions screen; "More" nav and user badge (FR-NAV-01, FR-NAV-08) | **Mostly usable** — use panels, drop Sources, drop More |

### No board exists for the management screens

There is **no `board-management.png`**. The management screens — **Downloads queue, Categories, Statistics** — have no dedicated board and must be designed from the SRS requirements plus the design system. The only trace of them is the "More" list inside `board-library.png`, which is itself banned (FR-NAV-01). Treat these three screens as greenfield.

### Read this before opening a board

The boards were drawn before Section 11 was written, so **five of six contain features the SRS explicitly bans**. Building from a board without checking this table produces a rejected design.

What *does* transfer from every board: the palette (`#050B1F` / `#0B1533` / `#2EA8FF` / `#7C5CFF`), 12 px card radius, 999 px chips, card and input styling, spacing rhythm, and the sidebar lockup.

### Real manga art

`board-library`, `board-browse`, `board-details` and `board-reader` contain real covers. SRS 8.3 item 5 and Stage 8 "Done when" #4 forbid real manga art in the repo and in the public build. **Replace with placeholder art before Stage 8.** Dev and demo data use placeholders from Stage 0 (shared header rule).

---

## Third-party references — idea sources only

Not YomuVerse design. Never copy layout or features from these without an SRS requirement.

| File | What it is | Useful for |
|---|---|---|
| `ref-seanime-details.png` | Manga details page: chapter list beside a Characters panel | FR-DET-04 chapter list density. Note: the Characters panel is **not** built (FR-DET-09) |
| `ref-komga-reader.png` | Komga web reader (paged, bottom scrubber, page nav) | FR-RDR-20 scrubber, FR-RDR-02 click zones |
| `ref-houdoku-shortcuts.png` | Houdoku Settings > Shortcuts (multi-binding table: Key 1–5, Button 1–2 per action) | FR-SET-03 rebindable shortcuts — SRS allows one binding per action; this shows why multiple bindings is a natural extension |
| `ref-mangadex-web.png` | MangaDex website | FR-BRW-01..03 source behaviour — which tabs and filters a real source actually exposes |
| `ref-web-home.png` | Home feed layout (banner carousel, Trending Today, Popular, Latest Updates) | **Anti-pattern reference.** Everything on it is banned by FR-BRW-05 and FR-DET-09 |

---

## Brand assets

| File | Use |
|---|---|
| `logo-full.png` | **Does not exist yet - must be created.** Full lockup for About and splash only |

The executable branding lives with the build inputs: `resources/icon.ico` (window + installer icon),
`resources/icon.png` (source for the `.ico` and the About page), `resources/logo-mark.png` (the mark
the README and the sidebar wordmark use), and `src/renderer/src/assets/startup.png` (the setup
backdrop art). The copies that used to sit in this folder were byte-identical duplicates and were
moved out of the repo on 2026-12-13.
| `logo-full.png` | **Does not exist yet — must be created.** Full lockup for About and splash only |

### Wordmark decision (D-08)

Two different lockups, deliberately:

**Sidebar — composed in code, not an image.** Every board draws it as mark + "YomuVerse" text on
one line, "Yomu" in white and "Verse" in the blue/purple accent. Rendering it as a component keeps
it crisp at any DPI and follows the theme (FR-NAV-02a):

```tsx
<img src={logoMark} alt="" className="h-7 w-7" />
<span className="font-semibold tracking-tight">
  Yomu<span className="text-accent">Verse</span>
</span>
```

**About and splash — `logo-full.png`**, a single horizontal mark + wordmark asset (FR-ABOUT-01).
This file still has to be produced; export it from `board-library.png`'s lockup. A *stacked* logo
(name under the mark) must not be used.

---

## Local-only file

`seed-repos.json` — the owner's preloaded extension repos, in the **project root**. **Never
committed**; git-ignored (NFR-08). Written on every launch into `settings.json` `repos`, then
reconciled into the engine (SYS-11, SYS-12). The public build ships with an empty repo list
(SRS 8.2).

---

## Spec gaps found during review — all resolved

These were raised by review and are now **closed**. Recorded so nobody re-raises them.

| # | Was | Resolution |
|---|---|---|
| 1 | SRS 5.2 + 10: `chapter_key` cannot go in a route — `#` collides with `HashRouter` (SRS 2.5), `://` splits path segments | **D-05.** Routes carry engine numeric IDs (`/manga/:id`, `/read/:id`); keys stay in the DB and resolve at runtime. Base64url only as a documented fallback |
| 2 | FR-ABOUT-01 required a `logo-full.png` that does not exist | **D-08.** Sidebar lockup is a component (FR-NAV-02a); About/splash use `logo-full.png`, which still needs creating |
| 3 | FR-DATA-06/07: the Data folder path lives in `data-location.json`, outside the backup, so restoring on a second machine pointed at the wrong folder | **D-07.** `data-location.json` is deliberately **not** backed up and is **regenerated** on restore from the chosen destination |
| 4 | FR-EXT-04 required the app to validate that a repo returns "a valid index" — but Keiyoushi now publishes `index.pb` (protobuf), so a JSON-only check would reject the main repo | **D-03.** The app never parses index files. HTTPS + well-formedness only; the engine validates and the engine's result is shown (FR-EXT-04a) |
| 5 | Data-folder move (FR-DATA-03) was P0 in Stage 1 and made Stage 1 unfinishable | **D-06.** FR-DATA-03 is P1, built in Stage 7 with backup/restore. MVP item 8 updated |

---

## Traps

- **`data-location.json`** (formerly `bootstrap.json`) holds the Data folder pointer and lives in the
  default `userData`, not the Data folder. It is machine-local and is never in a backup.
- **Mockups are not spec.** See the board table above.
- **`docs/engine-api-notes.md`** is required by INT-04 and is the sole deliverable of **Stage 1a**,
  which runs **before any Stage 0 code**. All 27 VERIFY items in SRS 14.1 are answered there. If the
  engine behaves differently than the SRS assumes, stop and report (shared header rule).
- **No `More` page. No user badge. Ever.** Both are drawn on five of six boards and both are
  explicitly banned.
- **The engine requires auth.** Image loads need the `Authorization` header injected in main via
  `session.webRequest.onBeforeSendHeaders`, scoped to loopback only (SYS-02a). Never relax the CSP
  to work around a missing header.

---

## Change log

| Version | Date | Notes |
|---|---|---|
| 0.1 | 2026-10-12 | First issue. Maps the six mockup boards and five references, records the wordmark decision and three pending SRS edits |
| 0.2 | 2026-10-14 | Renamed all boards and references to meaningful names; added a **Project documents** table; corrected the wordmark decision per D-08 (sidebar is a component, About/splash use `logo-full.png`); closed all five review gaps now resolved by D-01…D-12; documented the missing management board; noted `seed-repos.json` and `data-location.json` |