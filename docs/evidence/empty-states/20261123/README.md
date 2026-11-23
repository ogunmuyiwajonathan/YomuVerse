# Shared empty states (FR-UI-05), 2026-11-23

The six screens named in the Stage 4 planned addition — Library, Recent, Categories, Updates,
Downloads and Statistics — all render the single `EmptyState` component with copy from one shared
module (`features/empty-states.ts`) and exactly one action. `Comments` of the component type show a
single optional `action` slot, so a second call-to-action cannot creep in without changing the
component.

Measured on the running app (engine v2.4.2366, 1280 × 720) on the empty Downloads screen:
- one `data-testid="empty-state"` node;
- title "Nothing downloaded";
- description "Downloads will appear here and stay readable offline. Grab chapters from any manga
  you open.";
- exactly **one** button, "Discover manga", and one button in the whole `main` region.

The existing `empty-states.test.tsx` suite (run with the focused vitest target) covers all six
copy objects: short title/message, one action label, no engine/GraphQL/repo jargon, five actions
routed to `/browse`, and Categories' "Add a category" action with no fake route.

No code changed in this slice: evidence README + STAGES box only.
