import { beforeEach, describe, expect, it } from 'vitest'

import { useTour } from './tourstore'

function reset() {
  useTour.setState({ activeTour: null, stepIndex: 0 })
}

describe('tour store', () => {
  beforeEach(reset)

  it('starts at step 0', () => {
    useTour.getState().start('app')
    expect(useTour.getState().activeTour).toBe('app')
    expect(useTour.getState().stepIndex).toBe(0)
  })

  it('next advances only on next-mode steps', () => {
    useTour.getState().start('app') // step 0 sidebar = next
    useTour.getState().next()
    expect(useTour.getState().stepIndex).toBe(1)
    // step 1 add-repo = action → next is a no-op
    useTour.getState().next()
    expect(useTour.getState().stepIndex).toBe(1)
  })

  it('completeAction advances only the matching action step', () => {
    useTour.getState().start('app')
    useTour.getState().next() // to add-repo
    useTour.getState().completeAction('sidebar') // wrong id
    expect(useTour.getState().stepIndex).toBe(1)
    useTour.getState().completeAction('add-repo')
    expect(useTour.getState().stepIndex).toBe(2)
  })

  it('skipStep always advances and finishes on the last step', () => {
    useTour.getState().start('reader')
    for (let i = 0; i < 5; i += 1) useTour.getState().skipStep()
    expect(useTour.getState().activeTour).toBeNull()
    expect(useTour.getState().stepIndex).toBe(0)
  })

  it('back does not go before step 0; cancel clears the tour', () => {
    useTour.getState().start('app')
    useTour.getState().back()
    expect(useTour.getState().stepIndex).toBe(0)
    useTour.getState().cancel()
    expect(useTour.getState().activeTour).toBeNull()
  })

  it('next on the last next-mode step finishes the tour', () => {
    useTour.getState().start('reader')
    useTour.setState({ stepIndex: 4 })
    useTour.getState().next()
    expect(useTour.getState().activeTour).toBeNull()
  })
})
