# Favourites heart + Library filter (FR-DET-03, Stage 4 Done-when), 2026-11-23

The `favourites` table shipped with migration v1 but had no writer and no surface: the Details
page had no heart and the Library had no Favourites chip. Now the details page has a heart that
toggles one local row, and the shelf has a chip that filters to those titles. The key is the same
`source:manga` string progress and events use, so a title on another source is a different
favourite.

Measured on the running app (engine v2.4.2366, 1280 × 720):
- Details route `#/manga/236`: `details-favourite` started `aria-pressed=false`, tooltip
  "Add to favourites"; one click moved it to `true` / "Remove from favourites" and
  `favouritesList()` returned one key; a second click moved it back to `false` with an empty list.
- The Library chip read `Favourites 1` and the heading became "Favourite titles"; pressing it
  showed `1 of 7` and exactly `library-open-236` in the grid (1 card); All restored `7 titles`
  and 7 cards.
- A full reload kept the one key; the row in `favourites` is `2900023289777642714:236` /
  "Mercenary Enrollment" — the same key the progress row uses.
- One `favourited` event was written for that key; toggling off then on in quick succession
  produced no spurious pair (event rows: 1).
- The favourite was left on in the local database; no reader progress was changed.

## Implementation

- `src/main/library/favourites.ts` owns the table: `list()` and `toggle(key, title)`, returning
  the state the store confirmed. `ipc/index.ts` validates the payload, calls it, and writes a
  `favourited` / `unfavourited` event through the same settings check as the stats channels, so
  incognito never produces one.
- `src/shared/libraryView.ts` gained `favouriteKey(sourceId, id)`, `libraryMangaKey(entry)`, the
  `favourites` chip/heading/empty copy and an optional `favouriteKeys` set on the filter/count
  functions; the UI prefs registry gained the `favourites` value.
- `src/renderer/src/lib/useFavourites.ts` loads and toggles keys once per mounted screen;
  `DetailsScreen` uses it for the heart and `LibraryScreen` passes the set to the filter.

## Gates

31 tests passed across the favourites service, library-view rules and LibraryControls;
typecheck clean apart from the pre-existing foreign `ReaderSettingsPanel.tsx` TS6133;
eslint 0 on eleven touched files; build green.
