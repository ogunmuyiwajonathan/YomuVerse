# Undo for reversible actions (FR-UI-06), 2026-11-23

The rule is already implemented across the shelf; this slice measures the visible path and
audits the others instead of adding a second Undo mechanism.

Measured on engine v2.4.2366 at 1280 × 720 on a seven-title shelf:
- right-clicking the card for title 1764 opened `library-card-menu`;
- "Remove from library" wrote the engine change and the shelf dropped to six ids
  (1751, 229, 233, 236, 239, 609);
- the toast read "Removed from library" with an **Undo** action — no confirmation dialog;
- clicking Undo wrote the title back and the shelf returned to all seven ids, including 1764.

## Audit of the other reversible paths

- Add/remove from shelf (`features/details/LibraryToggle.tsx`) and Discover's source bookmark
  use the same Undo toast, never a dialog.
- Filing a title into categories (`CategoryPicker.tsx`) writes one set operation and offers Undo
  back to the exact previous assignment; only **deleting a category**, which orphans titles, uses
  `ConfirmDialog`.
- Bulk chapter marks (`DetailsScreen.tsx`) replace the whole reading map and offer Undo with the
  previous map; a failure writes nothing.
- `ConfirmDialog` remains only where data loss is permanent: category delete, storage deletes,
  extension/repo removal and the setup wizard's destructive paths.

No "mark all read" action exists yet, so there is no unguarded bulk action to fix.

No code changed in this slice: evidence README + STAGES row only.
