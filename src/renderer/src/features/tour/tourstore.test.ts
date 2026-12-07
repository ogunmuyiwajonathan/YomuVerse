import { beforeEach, describe, expect, it } from 'vitest'

import { useTour } from './tourstore'

function reset() {
  useTour.setState({ activeTour: null, stepIndex: 0, completed: false })
}

describe('tour store', () => {
  beforeEach(reset)

  it('starts at step 0 and can resume at a saved step', () => {
    useTour.getState().start('app')
    expect(useTour.getState().activeTour).toBe('app')
    expect(useTour.getState().stepIndex).toBe(0)
    expect(useTour.getState().completed).toBe(false)

    useTour.getState().start('app', 2)
    expect(useTour.getState().stepIndex).toBe(2)

    // A stale saved index is clamped to the current list, never past the end.
    useTour.getState().start('app', 99)
    expect(useTour.getState().stepIndex).toBe(4)
  })

  it('next advances only on info steps', () => {
    useTour.getState().start('app') // step 0 sidebar = info
    useTour.getState().next()
    expect(useTour.getState().stepIndex).toBe(1)
    // Step 4 add-repo = click → next is a no-op.
    useTour.setState({ stepIndex: 4 })
    useTour.getState().next()
    expect(useTour.getState().stepIndex).toBe(4)
    expect(useTour.getState().activeTour).toBe('app')
  })

  it('completeAction advances only the step that declares that completion', () => {
    useTour.getState().start('app')
    useTour.setState({ stepIndex: 4 }) // add-repo, completion repo-added
    useTour.getState().completeAction('library-added') // wrong event
    expect(useTour.getState().stepIndex).toBe(4)
    useTour.getState().completeAction('repo-added')
    expect(useTour.getState().activeTour).toBeNull()
    expect(useTour.getState().completed).toBe(true)
  })

  it('skipStep always advances and finishes on the last step', () => {
    useTour.getState().start('reader')
    for (let i = 0; i < 5; i += 1) useTour.getState().skipStep()
    expect(useTour.getState().activeTour).toBeNull()
    expect(useTour.getState().completed).toBe(true)
    expect(useTour.getState().stepIndex).toBe(0)
  })

  it('back does not go before step 0', () => {
    useTour.getState().start('app')
    useTour.getState().back()
    expect(useTour.getState().stepIndex).toBe(0)
    useTour.setState({ stepIndex: 2 })
    useTour.getState().back()
    expect(useTour.getState().stepIndex).toBe(1)
  })

  it('pause closes without completing; finish completes', () => {
    useTour.getState().start('app', 3)
    useTour.getState().pause()
    expect(useTour.getState().activeTour).toBeNull()
    expect(useTour.getState().completed).toBe(false)

    useTour.getState().start('app')
    useTour.getState().finish()
    expect(useTour.getState().activeTour).toBeNull()
    expect(useTour.getState().completed).toBe(true)
  })

  it('next on the last info step finishes the tour', () => {
    useTour.getState().start('reader')
    useTour.setState({ stepIndex: 4 })
    useTour.getState().next()
    expect(useTour.getState().activeTour).toBeNull()
    expect(useTour.getState().completed).toBe(true)
  })
})
