# Chapter-list tools on Details (FR-DET-11), 2026-11-16

The chapter list could sort and nothing else. This adds the three tools the board asked for — a
filter, a jump, and "mark previous as read" — and re-takes the 349 / 1,500-row measurements the
requirement says must stay valid. Two of those measurements found real bugs, both recorded below.

Everything here is measured on the running app: engine **v2.4.2366**, Overgeared (engine id 1416,
**349 chapters**, source Asura Scans), window 1280 × 720 CSS at dpr 1.5. Screenshots use real
titles and covers, so they stay in the git-ignored `docs/evidence-private/details-chapter-tools-20261116/`.

## What the reader sees

The sticky chapter bar now carries, left to right: `Chapters 349`, a **Go to ch.** box, a
`All 349 · Unread 349 · Downloaded 0` segmented filter and the existing `Oldest` / `Newest` toggle.

| Control | Behaviour |
| --- | --- |
| All / Unread | Filters the rendered rows. The count beside the header becomes `249 of 349` when a filter is on. |
| Downloaded | **Inert** — disabled, with `Downloads arrive in Stage 5` as its tooltip, because Stage 5 owns the download store (FR-DET-11 says so explicitly). Pressing it changes nothing: `aria-pressed` stayed on Unread. |
| Go to ch. | Takes the first number in the box (`12`, `12.5`, `ch. 240`), picks the exact chapter or the **nearest** one, clears the box, scrolls the row to the middle and rings it for 2.4 s. Non-numbers answer a toast, `No chapter with that number`. |
| Row kebab | One item: **Mark previous as read**, with `N chapters before this one` (or `This is the first chapter.`). |

"Mark previous" writes one finished history entry per chapter before the target **in reading order**
— oldest first, unnumbered chapters last — regardless of whether the list is sorted newest-first.
The target row itself is not marked, and the last-read pointer is untouched, so `Continue Ch 296`
keeps pointing where the reader actually was.

## Readings

**Filters.** `All 349`, `Unread 349`, `Downloaded 0`, the last disabled with
`Downloads arrive in Stage 5`. With Unread pressed the list still held 349 rows (nothing had been
read yet), `aria-pressed` moved to the Unread chip, and pressing Downloaded left Unread pressed.

**Mark previous, then Undo.** Opened the kebab on **Chapter 100 - Kingmaker** (`100 chapters before
this one`), pressed the item. Result: toast `100 chapters marked read` / `Everything before Chapter
100 - Kingmaker.` with **Undo**, `Unread 249`, 100 rows at `opacity-60` with a `Read` chip, and
Chapter 100 itself still undimmed. Undo restored `Unread 349`, 0 dimmed rows, 0 `Read` chips.

**Jump.** Each entry typed into the real input and submitted through the form:

| Typed | Landed on | Row top | Scroll top | Note |
| --- | --- | --- | --- | --- |
| `1` | `10618` (Chapter 1) | 345 px | 445 px | Centred; 445 is the list's own offset from the window top. |
| `240` | `10857` (Chapter 240) | 361 px | 16,202 px | Centred |
| `12.5` | `10629` | 361 px | 1,154 px | Decimal chapter found exactly |
| `349` | `10965` (last row) | 634 px | 23,057 px | Clamped at the bottom; ringed and visible |
| `zzz` | — | — | unchanged | No ring, no scroll; toast `No chapter with that number` |

The ring disappears after 2.4 s (`ring-2` count back to 0).

## Two bugs the measurements found

**1. Skipped rows were 30 px taller than rendered ones.** The rows use
`content-visibility: auto` with `contain-intrinsic-size: auto 68px`. That hint is a **content-box**
size, and Chromium adds the row's 12 px padding on each side — so an offscreen row measured
**92 px** while a rendered row measured **62 px**, and the list slid under the pointer on every
scroll (349 rows: 33,500 px of scroll height). The hint is now `auto 38px` (title line + meta line),
which measures 62 px both ways: 349 rows, scroll height **23,713 px** (= 349 × 62 + 348 × 4 gap),
matching the 2026-11-02 baseline of 23,480 px for 347 rows.

**2. A smooth jump never moved.** `scrollIntoView({ block: 'center', behavior: 'smooth' })` left the
list at `scrollTop 0` for the whole first half-second: rows above the target leave
`content-visibility` as they come into view, and that relayout cancels the animation before it
starts. The jump now assigns the scroll container's `scrollTop` directly — computed from the row's
rect, the container's rect and its current scroll — and recomputes once in `requestAnimationFrame`.
Every jump in the table above landed first try.

## Virtualisation, re-measured

Twenty jumps across the list's full height, one `requestAnimationFrame` each, run twice.

| | 349 real rows | 1,500 cloned rows |
| --- | --- | --- |
| Scroll height | 23,713 px | 99,679 px |
| Rows in the DOM | 349 | 1,500 |
| Rows visible at mid-list | 12 | 12 |
| Median frame | 16.7 ms (~60 fps) | 16.7–16.9 ms |
| Warm frames | 16.6–16.7 ms | several at 33.3 ms |
| Worst frame | 299.7–399.6 ms (one per run) | 50–249.7 ms |
| Forced layout of every row | 0.9–1.9 ms | 3.3–4.5 ms |
| `content-visibility` | `auto` | `auto` |

The honest reading: **the 1,500-row list still holds ~60 fps**, as it did on 2026-11-02 (median
16.5 ms, worst 59.3 ms, forced layout 3.2 ms), but the first pass into never-rendered rows now
costs one long frame (≈300–400 ms) and the clones show more 33.3 ms frames than the baseline did.
That is the price of `auto 38px`: a row that renders taller than its hint reflows the list once.
It is a first-scroll cost, not a steady-state one, and it is stated rather than hidden.

## Not measured

- A **real 1,500-chapter title**: none is installed (the longest is 367). The clones carry the same
  markup, `content-visibility` and CSS but skip React reconciliation, as on 2026-11-02.
- The **Downloaded filter doing anything**: there is nothing to download until Stage 5.

## Gates

`npm run typecheck` clean; eslint 0 errors on the four touched files; `npx vitest run` **853 passed /
1 skipped** (14 new in `chapterTools.test.ts`); `npm run build` OK.

Reading state after the pass: shelf empty, **15 chapters / 10 pointers**. The probes had opened
Overgeared Ch 296 once (one chapter entry and one pointer); both were removed afterwards. One older
unfinished Overgeared entry (Ch 0, page 2) predates this pass and was left alone.
