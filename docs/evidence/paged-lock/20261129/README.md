# Paged reader: one page at a time, and auto-hide that still works

Owner, 2026-11-28/29: "put a limit for that rtl and ltr that you can't pass that page unless you
click those left and right buttons", after a screenshot showing the reader drifting into the gap
between two pages.

## What changed

- `src/shared/reader/pageWindow.ts` — pure `clampToSpan(span, scrollTop, viewport)`: a page that
  fits is pinned at `span.start`; a taller page can be panned inside `[start, end - viewport]` but
  cannot spill into the next one. 3 new tests.
- `src/renderer/src/features/reader/Reader.tsx` — a paged reader holds the current page in
  `lockedPageRef`; every scroll frame clamps `scrollTop` to **that** span (so even a fast scrollbar
  drag cannot cross into the next page). Wheel edge detection uses the locked span's edges instead
  of the whole chapter's `scrollHeight`, so wheel page-turn still works at the page boundary.
  `navigatePage` (buttons, arrow keys, wheel) and `jumpToPage` set the lock to the target page; a
  new chapter clears it. Webtoon / horizontal strip modes are untouched.
- `src/shared/reader/autoHide.ts` — new `pageTurns` input. A forward page turn arms the 1.5 s
  hide even when a fitted page produces no scroll at all (the owner's LTR/RTL report). Explicit
  intents — Always mode, focus, busy, auto-scroll, top-edge pointer, upward travel — still win;
  `pageTurns` is checked before the chapter-top rule, which would otherwise always say "show"
  when a fitted page sits at `scrollTop 0`.
- `Reader.tsx` — `armHideTimer()` is shared by scroll and page turns; a forward turn increments the
  counter and arms the timer, a backward turn reveals the chrome.

The spans are chapter order, so the clamp is identical for LTR and RTL — only the meaning of the
left/right buttons flips (`actionForSide`), which was already in place.

## Gates

- `npx vitest run src/shared/reader src/renderer/src/features/reader` → 23 files, **192 passed**.
- Full suite → **1272 passed / 1 skipped** (141 files + 1 skipped).
- `npx eslint` on the five touched source files → exit 0.
- `npx tsc --noEmit -p tsconfig.web.json` → 0 errors.

## Not claimed

A live A/B of the clamp and the fade. The shared dev window was being driven by the owner during
the measurement attempts (it navigated from `#/read` to `#/manga/242` and `#/library` between
probes), and the chapter that did load had `scrollHeight === clientHeight`, so there was no
scrollable page to clamp. One instrumented run **did** capture `turns: 1, armed: 1` on a real
ArrowRight page turn, proving the new arm path executes, but navigation interrupted the run before
the bar's `data-chrome-visible` could be read after the idle delay. The clamp's boundary values and
the decision precedence are therefore covered by unit tests, not by a live stopwatch.
