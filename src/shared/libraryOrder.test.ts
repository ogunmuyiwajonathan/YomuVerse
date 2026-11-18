/**
 * Hand-arranging the shelf (FR-LIB-15).
 *
 * Every rule here is checked against the grid the reader actually sees: the moves are index
 * arithmetic over a column count, and a filtered drag may only touch the cards the filter shows.
 */
import { describe, expect, it } from 'vitest'

import {
  CARD_MOVES,
  cardMoveTarget,
  dropIndex,
  formatCardOrder,
  moveItem,
  normalizeCardOrder,
  orderedEntries,
  parseCardOrder,
  reorderShelfOrder
} from './libraryOrder.js'

const ids = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]

describe('cardMoveTarget', () => {
  it('walks the flat list with left and right, crossing rows', () => {
    // Landed cards are read in one order, so index 4 → 5 continues on the next row.
    expect(cardMoveTarget(4, 12, 5, 'right')).toBe(5)
    expect(cardMoveTarget(5, 12, 5, 'left')).toBe(4)
  })

  it('steps a whole row with up and down', () => {
    expect(cardMoveTarget(7, 12, 5, 'up')).toBe(2)
    // Index 7 + 5 = 12, one past the shelf: there is no row below, so the move is refused.
    expect(cardMoveTarget(7, 12, 5, 'down')).toBeNull()
    expect(cardMoveTarget(6, 12, 5, 'down')).toBe(11)
  })

  it('disables every move that would leave the grid', () => {
    // The first card cannot go anywhere but forward.
    expect(cardMoveTarget(0, 12, 5, 'top')).toBeNull()
    expect(cardMoveTarget(0, 12, 5, 'up')).toBeNull()
    expect(cardMoveTarget(0, 12, 5, 'left')).toBeNull()
    expect(cardMoveTarget(0, 12, 5, 'right')).toBe(1)
    expect(cardMoveTarget(0, 12, 5, 'down')).toBe(5)
    expect(cardMoveTarget(0, 12, 5, 'end')).toBe(11)

    // The last card is the "you cannot move right" case the owner named.
    expect(cardMoveTarget(11, 12, 5, 'right')).toBeNull()
    expect(cardMoveTarget(11, 12, 5, 'down')).toBeNull()
    expect(cardMoveTarget(11, 12, 5, 'end')).toBeNull()
    expect(cardMoveTarget(11, 12, 5, 'left')).toBe(10)
    expect(cardMoveTarget(11, 12, 5, 'up')).toBe(6)
    expect(cardMoveTarget(11, 12, 5, 'top')).toBe(0)
  })

  it('treats a short last row honestly: down needs a card below, not an empty cell', () => {
    // Twelve cards in five columns: index 10 has nothing below it (11 is beside it, not under).
    expect(cardMoveTarget(10, 12, 5, 'down')).toBeNull()
    expect(cardMoveTarget(9, 12, 5, 'down')).toBeNull()
  })

  it('never returns an index for a missing or malformed grid', () => {
    expect(cardMoveTarget(0, 0, 5, 'right')).toBeNull()
    expect(cardMoveTarget(-1, 12, 5, 'right')).toBeNull()
    expect(cardMoveTarget(12, 12, 5, 'left')).toBeNull()
    expect(cardMoveTarget(2.5, 12, 5, 'left')).toBeNull()
    expect(cardMoveTarget(0, 12, 0, 'down')).toBe(1)
    expect(cardMoveTarget(0, 12, Number.NaN, 'down')).toBe(1)
  })

  it('names every move the Windows-style menu shows', () => {
    expect(CARD_MOVES.map((option) => option.move)).toEqual([
      'top',
      'up',
      'left',
      'right',
      'down',
      'end'
    ])
    expect(CARD_MOVES.map((option) => option.label)).toEqual([
      'Move to top',
      'Move up',
      'Move left',
      'Move right',
      'Move down',
      'Move to end'
    ])
  })
})

describe('moveItem', () => {
  it('places the item at the requested final index in both directions', () => {
    expect(moveItem(ids, 0, 3)).toEqual([12, 13, 14, 11, 15, 16, 17, 18, 19, 20, 21, 22])
    expect(moveItem(ids, 3, 0)).toEqual([14, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22])
  })

  it('is a copy: a no-op or a bad range leaves the input untouched', () => {
    const input = [1, 2, 3]
    expect(moveItem(input, 1, 1)).toEqual([1, 2, 3])
    expect(moveItem(input, -1, 2)).toEqual([1, 2, 3])
    expect(moveItem(input, 0, 3)).toEqual([1, 2, 3])
    expect(input).toEqual([1, 2, 3])
    expect(moveItem(input, 0, 1)).not.toBe(input)
  })
})

describe('dropIndex', () => {
  it('lands before or after the card under the pointer', () => {
    // Card 0 dropped before card 5 ends up where card 5 was, once card 0 is lifted out.
    expect(dropIndex(ids, 0, 5, 'before')).toBe(4)
    expect(dropIndex(ids, 0, 5, 'after')).toBe(5)
  })

  it('compensates for the removed card, so a beside-itself drop moves nothing', () => {
    // Dragging 0 onto the right half of card 1 must not skip past card 1.
    expect(dropIndex(ids, 0, 1, 'after')).toBe(1)
    expect(moveItem(ids, 0, 1)).toEqual([12, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22])
    // Dropping onto either half of itself is the index it already occupies.
    expect(dropIndex(ids, 4, 4, 'before')).toBe(4)
    expect(dropIndex(ids, 4, 4, 'after')).toBe(4)
    // Dragging backwards keeps its natural slot.
    expect(dropIndex(ids, 7, 2, 'before')).toBe(2)
    expect(dropIndex(ids, 7, 2, 'after')).toBe(3)
  })

  it('refuses indexes outside the list', () => {
    expect(dropIndex(ids, 0, 12, 'after')).toBeNull()
    expect(dropIndex(ids, -1, 0, 'after')).toBeNull()
    expect(dropIndex([], 0, 0, 'after')).toBeNull()
  })
})

describe('reorderShelfOrder', () => {
  it('reorders the whole shelf when nothing is filtered', () => {
    const next = reorderShelfOrder({ allIds: ids, visibleIds: ids, from: 0, to: 3 })
    expect(next).toEqual([12, 13, 14, 11, 15, 16, 17, 18, 19, 20, 21, 22])
  })

  it('moves a card only among the visible ones and leaves hidden cards in place', () => {
    const visible = [11, 13, 15, 17]
    const next = reorderShelfOrder({ allIds: ids, visibleIds: visible, from: 0, to: 2 })
    // 11 moves behind 13 (and 15), into the slots the visible cards own; 12, 14, 16 stay put.
    expect(next).toEqual([13, 12, 15, 14, 11, 16, 17, 18, 19, 20, 21, 22])
    expect(next.filter((id) => !visible.includes(id))).toEqual([12, 14, 16, 18, 19, 20, 21, 22])
  })

  it('is a pure copy and ignores out-of-range moves', () => {
    const before = [...ids]
    expect(reorderShelfOrder({ allIds: ids, visibleIds: ids, from: 3, to: 3 })).toEqual(ids)
    expect(reorderShelfOrder({ allIds: ids, visibleIds: ids, from: 0, to: 99 })).toEqual(ids)
    expect(ids).toEqual(before)
  })
})

describe('stored order string', () => {
  it('round-trips an arrangement', () => {
    const order = [18, 11, 22, 13]
    expect(parseCardOrder(formatCardOrder(order))).toEqual(order)
  })

  it('drops anything a hand-edited file could contain', () => {
    expect(parseCardOrder('')).toEqual([])
    expect(parseCardOrder(undefined)).toEqual([])
    expect(parseCardOrder('a,12,-3,0,1.5, ,7')).toEqual([12, 7])
    expect(parseCardOrder('12,12,12')).toEqual([12])
    expect(parseCardOrder('0012')).toEqual([12])
  })

  it('caps nothing else: an empty arrangement writes an empty string', () => {
    expect(formatCardOrder([])).toBe('')
    expect(formatCardOrder([1, 2])).toBe('1,2')
  })
})

describe('orderedEntries', () => {
  const rows = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]

  it('puts known ids in the arrangement and unknown ids after them in arrival order', () => {
    expect(orderedEntries(rows, [4, 2])).toEqual([{ id: 4 }, { id: 2 }, { id: 1 }, { id: 3 }])
  })

  it('falls back to the incoming order when nothing is stored', () => {
    expect(orderedEntries(rows, [])).toEqual(rows)
  })

  it('ignores arrangement ids that are no longer on the shelf', () => {
    expect(orderedEntries(rows, [99, 3])).toEqual([{ id: 3 }, { id: 1 }, { id: 2 }, { id: 4 }])
  })

  it('dedupes a repeated arrangement id instead of duplicating a row', () => {
    expect(orderedEntries(rows, [2, 2, 1])).toEqual([{ id: 2 }, { id: 1 }, { id: 3 }, { id: 4 }])
  })
})

describe('normalizeCardOrder', () => {
  it('prunes removed titles and appends new ones at the end', () => {
    expect(normalizeCardOrder([4, 9, 2], [{ id: 1 }, { id: 2 }, { id: 4 }, { id: 5 }])).toEqual([
      4, 2, 1, 5
    ])
  })

  it('keeps an already-complete arrangement untouched', () => {
    const order = [3, 1, 2]
    expect(normalizeCardOrder(order, [{ id: 1 }, { id: 2 }, { id: 3 }])).toEqual(order)
  })

  it('builds a full arrangement from nothing', () => {
    expect(normalizeCardOrder([], [{ id: 7 }, { id: 8 }])).toEqual([7, 8])
  })
})
