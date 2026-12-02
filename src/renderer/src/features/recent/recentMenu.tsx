import { BookOpen, Info, Trash2 } from 'lucide-react'

import type { ItemContextMenuItem } from '@/components/ItemContextMenu'
import type { ContinueTarget, RecentEntry } from '@shared/recent'

export interface RecentMenuActions {
  /** Continue at the saved position — the same handler the card's click uses. */
  readonly open: (entry: RecentEntry, target: ContinueTarget) => void
  /** Open the title page, remembering that it was reached from Recent. */
  readonly openDetails: (entry: RecentEntry) => void
  /** Remove the row (reversible: the screen shows an Undo toast). */
  readonly remove: (entry: RecentEntry) => void
}

/**
 * The menu one Recent card offers. Built as a pure list so the pointer menu, the kebab button and
 * Shift+F10 all feed from the same source, and so the labels and the handlers they call can be
 * tested without a DOM.
 *
 * Every row reuses an action the screen already had — nothing here navigates, writes or toasts on
 * its own.
 */
export function recentMenuItems(
  entry: RecentEntry,
  target: ContinueTarget,
  actions: RecentMenuActions
): readonly ItemContextMenuItem[] {
  return [
    {
      id: 'continue',
      label: target.label,
      icon: <BookOpen />,
      onSelect: () => actions.open(entry, target)
    },
    {
      id: 'details',
      label: 'Open details',
      icon: <Info />,
      onSelect: () => actions.openDetails(entry)
    },
    {
      id: 'remove',
      label: 'Remove from Recent',
      icon: <Trash2 />,
      danger: true,
      onSelect: () => actions.remove(entry)
    }
  ]
}
