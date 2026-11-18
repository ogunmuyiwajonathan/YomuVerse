/**
 * Hand-arranging the shelf (FR-LIB-15).
 *
 * The owner asked for Windows-Start-style placement: grab a card anywhere and drop it, or use a
 * right-click menu with `Move to top / up / left / right / down / end`, where a direction that
 * would leave the grid is disabled rather than silently doing nothing.
 *
 * Two things make this module rather than screen code. The moves are geometry — which index a
 * card lands on depends on the column count the grid actually rendered — and the arrangement has
 * to survive a filter: dragging inside an Unread grid may only reorder the cards the reader can
 * see, while the hidden ones keep their places. Both are worth stating without a window.
 *
 * The order is a list of engine manga ids, stored as a `uiPrefs` string. Ids that left the shelf
 * are pruned on the next save; ids that arrive later are appended, so a new title never lands in
 * the middle of an arrangement the reader built.
 */

/** One direction the card menu offers. */
export type CardMove = 'top' | 'up' | 'left' | 'right' | 'down' | 'end'

export interface CardMoveOption {
  readonly move: CardMove
  readonly label: string
}

/**
 * The menu, in the order a Windows tile menu lists them: the two jumps around the four steps.
 * The screen maps each one to an icon; the labels live here so the menu and its tests agree.
 */
export const CARD_MOVES: readonly CardMoveOption[] = [
  { move: 'top', label: 'Move to top' },
  { move: 'up', label: 'Move up' },
  { move: 'left', label: 'Move left' },
  { move: 'right', label: 'Move right' },
  { move: 'down', label: 'Move down' },
  { move: 'end', label: 'Move to end' }
]

/** Labels for the keys the arrangement is written to, so the parser and the writer agree. */
export const CARD_ORDER_SEPARATOR = ','

function wholeColumns(columns: number): number {
  if (!Number.isFinite(columns)) return 1
  return Math.max(1, Math.floor(columns))
}

/**
 * Where `move` would put the card at `index`, or null when the grid edge is already there.
 *
 * Left/right step through the flat list, so they cross a row boundary the way the rows are read;
 * up/down are `columns` away. The very first card has no top/up/left and the very last has no
 * down/right/end — that is exactly the "you cannot move right at the last card" rule.
 */
export function cardMoveTarget(
  index: number,
  count: number,
  columns: number,
  move: CardMove
): number | null {
  if (count <= 0 || !Number.isInteger(index) || index < 0 || index >= count) return null
  const step = wholeColumns(columns)

  switch (move) {
    case 'top':
      return index > 0 ? 0 : null
    case 'end':
      return index < count - 1 ? count - 1 : null
    case 'left':
      return index > 0 ? index - 1 : null
    case 'right':
      return index < count - 1 ? index + 1 : null
    case 'up':
      return index - step >= 0 ? index - step : null
    case 'down':
      return index + step <= count - 1 ? index + step : null
    default:
      return null
  }
}

/** A copy with the item at `from` placed at `to`; a no-op range returns an unchanged copy. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  if (
    from === to ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length
  ) {
    return next
  }
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/**
 * The insertion index a drop produces, expressed for {@link moveItem}.
 *
 * `side` is which half of the target card the pointer was over: dropping on the left half means
 * "before the target", the right half "after it". The dragged card is removed before the anchor is
 * found, so dropping a card onto the gap beside itself is a no-op rather than an off-by-one.
 */
export function dropIndex(
  items: readonly number[],
  from: number,
  target: number,
  side: 'before' | 'after'
): number | null {
  if (from < 0 || target < 0 || from >= items.length || target >= items.length) return null
  // A drop on either half of the dragged card itself is "stay here", not a reinsertion.
  if (from === target) return from
  const anchor = items[target]
  const rest = items.filter((_, index) => index !== from)
  const at = rest.indexOf(anchor)
  if (at < 0) return null
  return side === 'before' ? at : at + 1
}

/**
 * Rebuild the whole shelf order after a move inside the visible grid.
 *
 * `allIds` is the shelf as currently ordered (the sort the grid is showing), `visibleIds` the
 * subset a filter lets through. Only the slots the visible cards occupy are rewritten, so an
 * Unread-only drag leaves the hidden titles exactly where they were.
 */
export function reorderShelfOrder(input: {
  readonly allIds: readonly number[]
  readonly visibleIds: readonly number[]
  readonly from: number
  readonly to: number
}): number[] {
  const { allIds, visibleIds, from, to } = input
  const moved = moveItem(visibleIds, from, to)
  const visible = new Set(visibleIds)
  let cursor = 0
  return allIds.map((id) => {
    if (!visible.has(id)) return id
    const next = moved[cursor]
    cursor += 1
    return next === undefined ? id : next
  })
}

/** Parse the stored `uiPrefs` string. Anything malformed is dropped rather than repaired. */
export function parseCardOrder(raw: string | undefined | null): number[] {
  if (typeof raw !== 'string' || raw.trim() === '') return []
  const seen = new Set<number>()
  const order: number[] = []
  for (const token of raw.split(CARD_ORDER_SEPARATOR)) {
    const trimmed = token.trim()
    if (!/^\d+$/.test(trimmed)) continue
    const id = Number(trimmed)
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue
    seen.add(id)
    order.push(id)
  }
  return order
}

/** Write the arrangement back as the stored string. */
export function formatCardOrder(order: readonly number[]): string {
  return order.join(CARD_ORDER_SEPARATOR)
}

/**
 * Apply a stored arrangement to the rows.
 *
 * Ids the arrangement knows come first in its order; rows it has never seen keep their incoming
 * order after them, which is the engine's date-added order. Sorting is stable by construction.
 */
export function orderedEntries<T extends { readonly id: number }>(
  entries: readonly T[],
  order: readonly number[]
): T[] {
  if (order.length === 0) return [...entries]
  const rank = new Map<number, number>()
  order.forEach((id, index) => {
    if (!rank.has(id)) rank.set(id, index)
  })
  return entries
    .map((entry, index) => ({ entry, index, at: rank.get(entry.id) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map((row) => row.entry)
}

/**
 * The arrangement to store after a drag or a removal: its own ids that are still on the shelf, in
 * order, then every shelf id it did not know, appended in the order the shelf arrived in.
 */
export function normalizeCardOrder(
  order: readonly number[],
  entries: readonly { readonly id: number }[]
): number[] {
  const onShelf = new Set(entries.map((entry) => entry.id))
  const kept: number[] = []
  const seen = new Set<number>()
  for (const id of order) {
    if (!onShelf.has(id) || seen.has(id)) continue
    seen.add(id)
    kept.push(id)
  }
  for (const entry of entries) {
    if (seen.has(entry.id)) continue
    seen.add(entry.id)
    kept.push(entry.id)
  }
  return kept
}
