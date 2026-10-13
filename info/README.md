# YomuVerse — Reference Map

| | |
|---|---|
| **Purpose** | Tell the implementing agent which file to open for a given requirement, and what survives Section 11 overrides |
| **Version** | 0.1 |
| **Date** | 2026-10-12 |

This is **instruction #1 in the ROADMAP shared prompt header**. Read it before any stage.

---

## 1. Document order and authority

Read in this order. Where documents disagree, the one on the left wins.

| Order | File | Role |
|---|---|---|
| 1 | `info/README.md` (this file) | Reference map. Which asset answers which requirement |
| 2 | `info/YomuVerse-SRS.md` | **Single source of truth.** Requirement IDs are the contract |
| 3 | `info/PRD.md` | Product context and rationale only |
| 4 | `info/ROADMAP.md` | Build order and stage prompts |
| 5 | `info/STAGES.md` | Progress tracker. Tick boxes as stages complete |
| — | `info/References/*.png` | **Visual style only.** Never a spec |

**Authority rule (SRS 1.1):** where a mockup conflicts with the SRS, **the SRS wins**. Section 11 (Design Overrides) is the explicit list of what mockups get deleted. This is not theoretical — see the override column below.

---

## 2. Mockup boards — what survives Section 11

Six YomuVerse boards in `info/References/`. Only **two** are usable close to as drawn.

| File | Screen | Informs | Removed by Section 11 / SRS | Verdict |
|---|---|---|---|---|
| `mockup0.png` | Library | FR-LIB-01..05, FR-NAV-01 | "More" nav page (FR-NAV-01); Quick access panel, Trending / New releases / Most read (FR-LIB-04); right-hand "Recently opened" panel (FR-LIB-04); categories Completed/Dropped (FR-LIB-06 wants Reading/Plan to read/Finished); user "Jonathan / Online" badge (FR-NAV-08) | **Style only** — rebuild layout |
| `mockup1.png` | Reader | FR-RDR-01, 04, 10..16, 20, 26..29 | Sidebar visible while reading (FR-NAV-06); user badge (FR-NAV-08) | **Style + structure** — keep top bar and bottom scrubber, hide sidebar |
| `mockup2.png` | Browse / Search | FR-BRW-01..05 | Trending Now / New Releases / Top Rated banners (FR-BRW-02 wants Popular/Latest per source); star ratings and counts (FR-BRW-05); genre chips as category filters (FR-DET-09); user badge (FR-NAV-08) | **Style only** — rebuild layout |
| `mockup3.png` | Details / Chapters | FR-DET-01..06 | Rating 9.8 (124k) (FR-DET-09); Author and Artist bio cards (FR-DET-09); "More like this" and Related tab (FR-DET-09); paginated chapter list (FR-DET-04 wants virtualized); user badge (FR-NAV-08) | **Style only** — keep header, delete everything below the description |
| `mockup4.png` | Data and storage | FR-DATA-01..09 | None | **Usable as drawn** |
| `mockup5.png` | Settings (composite) | FR-SET-01..06, FR-SYS-01, FR-ABOUT, FR-SETUP-02 | **"Sources" section is wrong** — SRS 10 replaces it with the Extensions screen; "More" nav and user badge (FR-NAV-01, FR-NAV-08) | **Mostly usable** — use panels, drop Sources, drop More |

### Read this before opening a board

The boards were drawn before Section 11 was written, so **five of six contain features the SRS explicitly bans**. Building from a board without checking this table produces a rejected design.

What *does* transfer from every board: the palette (`#050B1F` / `#0B1533` / `#2EA8FF` / `#7C5CFF`), 12 px card radius, 999 px chips, card and input styling, spacing rhythm, and the sidebar lockup.

### Real manga art

`mockup0`–`mockup3` contain real covers. SRS 8.3 item 5 and Stage 8 "Done when" #4 forbid real manga art in the repo and in the public build. **Replace with placeholder art before Stage 8.** Dev and demo data use placeholders from Stage 0 (shared header rule).

---

## 3. Third-party references — idea sources only

Not YomuVerse design. Never copy layout or features from these without an SRS requirement.

| File | What it is | Useful for |
|---|---|---|
| `ref1.png` | Houdoku manga details page (chapter list + Characters panel) | FR-DET-04 chapter list density. Note: Characters panel is **not** built (FR-DET-09) |
| `ref2.png` | Komga web reader (paged, bottom scrubber, page nav) | FR-RDR-20 scrubber, FR-RDR-02 click zones |
| `ref3.png` | Houdoku Settings > Shortcuts (multi-binding table: Key 1–5, Button 1–2 per action) | FR-SET-03 rebindable shortcuts — SRS allows one binding per action; this shows why multiple bindings is a natural extension |
| `ref4.png` | MangaDex website | FR-BRW-01..03 source behaviour — which tabs and filters a real source actually exposes |
| `ref5.png` | Home feed layout (banner carousel, Trending Today, Popular, Latest Updates) | **Anti-pattern reference.** Everything on it is banned by FR-BRW-05 and FR-DET-09 |

---

## 4. Brand assets

| File | Use |
|---|---|
| `icon.ico` | Window icon, installer icon (electron-builder `icon`) |
| `icon.png` | Source for generating the `.ico`, About page, docs |
| `logo-mark.png` | The open-book / graduation-cap mark. Icon only, no text |

### Wordmark decision

**There is no `logo-full.png` and none is needed.** Every board draws the lockup as **mark + "YomuVerse" text on one line**, with "Yomu" in white and "Verse" in the blue/purple accent. A stacked logo (name under the mark) would contradict every mockup.

Build the wordmark **in code**, as a component:

```tsx
<img src={logoMark} alt="" className="h-7 w-7" />
<span className="font-semibold tracking-tight">
  Yomu<span className="text-accent">Verse</span>
</span>
```

This stays crisp at any DPI, follows the accent colour and theme, and needs no image asset.

**Consequence for the SRS:** FR-ABOUT-01 currently says the About screen shows `logo-full.png`. It should say it shows **the sidebar lockup component**. This edit is pending (see section 6).

---

## 5. Local-only file

`seed-repos.json` — the owner's preloaded extension repos. **Never committed.** Git-ignored (NFR-08). The public build ships with an empty repo list (SRS 8.2).

---

## 6. Known spec gaps (pending edit)

Found while reviewing. Each is a small change to the SRS, not a redesign.

| # | Location | Problem | Fix |
|---|---|---|---|
| 1 | SRS 5.2 + 10 | `chapter_key` = `<sourceId>:<mangaUrl>#<chapterUrl>` cannot go in a route. `#` is the fragment delimiter and collides with `HashRouter` (SRS 2.5); `://` splits path segments on `/`. A real value is `MangaDex:https://site/manga/1#https://site/ch/2` | Keep the readable key in the DB. **Base64url-encode it in the route** (`/read/:key`), decode in one helper. ~10 lines |
| 2 | FR-ABOUT-01 | Requires `logo-full.png`, which does not exist | Say "sidebar lockup component" |
| 3 | FR-DATA-06, 07 | Backup contains engine backup + `yomuverse.db` + `settings.json`, but the Data folder path lives in `bootstrap.json` (SRS 2.2). Restoring on a second laptop points at the wrong folder | Add `bootstrap.json` to the archive and rewrite it on restore |

Gap 1 is the one that will cost rework — it affects every screen that navigates (Stages 2 and 3). Fix before Stage 2.

---

## 7. Traps

- **`Info\` vs `info\`.** The folder on disk is `Info`; every document says `info`. Harmless on Windows, breaks on GitHub, Linux, and macOS — and Stage 8 is a public release. Rename before any push.
- **Mockups are not spec.** See section 2.
- **`docs/engine-api-notes.md`** is required by INT-04 and is the first deliverable of Stage 1 Step A. If the engine behaves differently than the SRS assumes, stop and report (shared header rule) — do not work around it silently.
- **No `More` page. No user badge. Ever.** Both are drawn on five of six boards and both are explicitly banned.

---

## Change log

| Version | Date | Notes |
|---|---|---|
| 0.1 | 2026-10-12 | First issue. Maps the six mockup boards and five references, records the wordmark decision and three pending SRS edits |