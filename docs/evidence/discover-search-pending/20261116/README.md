# Search stops guessing: a term is never "no matches" before it is answered (2026-11-16)

Owner report: searching a title showed the *couldn't find* state, and the titles appeared later —
true, but the screen had said the opposite for a few seconds first.

## What was actually wrong

`DiscoverScreen` carried search as two loose pieces of state: a `results` array and a `loading`
flag. `loading` meant **first paint** and was only ever set to `false`; nothing recorded that a
*particular term* was still being fetched. So between the debounce settling (400 ms) and AniList's
answer (three to twelve seconds), the render had `results.length === 0` and painted the empty
state, `No matches / Nothing matched “overgeared”`. When the titles arrived it replaced the empty
state with them, which is exactly the "it says it found nothing, then it shows them" the owner saw.

The same hole had a second face: when a previous search already had results, the new term's
heading printed over the *old* titles until the new answer landed.

A third, smaller one: Retry worked by appending a space to the settled term so the effect would
run again — a trick that is invisible to the reader and to the next person reading the code.

## The rule now

`src/shared/discover/search.ts` (new, pure) makes the answer carry the term it belongs to:

```ts
type SearchAnswer =
  | { kind: 'idle' }
  | { kind: 'ready';  term: string; results: readonly DiscoverTitle[] }
  | { kind: 'failed'; term: string; error: unknown }
```

`searchView({ term, answer, matches })` turns that into what the panel shows, with one invariant:
**a finished answer is only shown under the term it answered.** Anything else is `searching`,
never `empty`. The four outcomes:

| state | what the reader sees |
| --- | --- |
| no search | the rows, as before |
| asked, not answered | a spinner and `Searching AniList for “<term>”…`, plus four poster placeholders — or, if an earlier search has results, those results under **their** heading and `Still showing results for “<term>” while the new search runs.` |
| answered with titles | `Results for “<term>”` |
| answered with nothing | `No matches` + Clear search — only now |
| failed | `Search didn't finish` with AniList's own wording and Retry |

Search failure is also local to the panel now; it no longer replaces the whole page. Retry bumps an
`attempt` counter that the fetch effect depends on, so the old space-appending trick is gone.

## Readings

Live app, engine v2.4.2366, 1280 × 720 CSS, real AniList through the main process. The probe typed
into the real input (native setter + `input` event) and sampled the DOM every 150 ms.

**A term that has results.** At 300 ms the screen showed the searching panel: spinner,
`Searching AniList for “overgeared”…`, four placeholders, no empty state, no error. At 3,900 ms the
answer landed and the heading became `Results for “overgeared”`. **No frame in between read
“No matches”.**

**A term that has none.** At 300 ms: searching, with the previous term's results still up under
their own heading and the *still showing* line. At 6,600 ms the genuine empty state appeared.
3.6 s and 6.3 s of waiting, and at no point was the reader told the search had failed.

**Changing the term with results on screen.** Status `Searching AniList for “solo leveling”…`,
heading still `Results for “overgeared”`, the explanatory line under the row, no empty state.

Before the change the same two probes read `No matches` from ~300 ms in both cases.

## Not captured

The failure panel needs AniList to time out or rate-limit (12 s timeout, 429 worded as "AniList is
busy right now. Retry in a minute."); it was reviewed in code and covered by the pure rules
instead of being provoked. Screenshots use real titles and covers, so they stay in the git-ignored
`docs/evidence-private/search-pending-20261116/`; this record keeps timings and labels only.

## Gates

`npm run typecheck` clean; eslint 0 errors on the three touched files; `npx vitest run` 839 passed /
1 skipped (8 new); `npm run build` OK. Change-log row 0.75, decision D-83.
