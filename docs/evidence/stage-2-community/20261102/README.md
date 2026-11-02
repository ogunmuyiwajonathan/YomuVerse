# Stage 2 community demo (2026-11-02)

The exit criterion was: *with `FEATURE_COMMUNITY=true` the Community section renders with demo data;
with it false nothing appears.* This folder is the capture of both halves.

Built app (`electron .`), OS captures via `scripts/window-shot.ps1 -ForceForeground`, fixture
`%TEMP%\yomu-e2e\data`, engine v2.4.2366. The two screenshots come from a **throwaway build with
the flag flipped to `true`**; the committed value is `false` (FR-COM-03), and the third capture is
the shipped build with the flag back off.

## 01 / 02 — flag on

The block sits between the Read button and the chapter list on Details (Overgeared, FR-COM-02):
like count with the title's tally, Top/Newest ordering, the signed-out "Sign in to comment" state,
comment rows with per-comment like, Reply and Report, and one level of replies. Everything is read
and written through `CommunityApi` (`src/shared/community.ts`) with the in-memory demo behind it
(`src/renderer/src/lib/communityMock.ts`), which is the whole point of FR-COM-01: Stage 9 replaces
the implementation, not the screen.

Measured by driving the built UI:

| Action | Result |
| --- | --- |
| Like the title | 42 → 43, `aria-pressed` true |
| Switch to Top | order becomes 30, 12, 1 likes — the same three comments sort differently under Newest (newest first) |
| Like a comment | 1 → 2, thumb filled |
| Reply | nested under its parent, composer closes |
| Report | row shows **Reported** and the button is disabled (idempotent) |
| Sign in | composer replaces the prompt |
| Post | comment appears under the current sort, draft clears |

The block carries a **Demo data** label because the thread is seeded, not live: it resets on
restart and "sign in" creates a local stand-in rather than an account.

## 03 — flag off

`FEATURE_COMMUNITY = false` (the committed value): zero `community-*` nodes in the DOM, no
"Community" heading, no gap or placeholder between Read and Chapters. The built bundle does not
contain the block at all, so nothing is shipped behind a runtime switch.
