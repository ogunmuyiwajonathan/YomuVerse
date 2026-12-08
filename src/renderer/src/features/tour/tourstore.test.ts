import { beforeEach, describe, expect, it } from 'vitest'

import { useTour } from './tourstore'
import { APP_TOUR_STEPS, stepsFor } from './steps'

function reset() {
  useTour.setState({ activeTour: null, stepIndex: 0, completed: false, celebrate: false })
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
    expect(useTour.getState().stepIndex).toBe(stepsFor('app').length - 1)
  })

  it('next advances the welcome card and info steps, never an action step', () => {
    useTour.getState().start('app') // 0 welcome
    useTour.getState().next()
    expect(useTour.getState().stepIndex).toBe(1) // sidebar = info
    useTour.getState().next()
    expect(useTour.getState().stepIndex).toBe(2) // open-discover = click
    useTour.getState().next()
    expect(useTour.getState().stepIndex).toBe(2)
    expect(useTour.getState().activeTour).toBe('app')
  })

  it('next on the finish card never ends the tour by accident', () => {
    useTour.getState().start('app', 7)
    useTour.getState().next()
    expect(useTour.getState().activeTour).toBe('app')
    expect(useTour.getState().completed).toBe(false)
  })

  it('a real action holds the step on its success beat instead of advancing', () => {
    const repoAt = APP_TOUR_STEPS.findIndex((s) => s.id === 'add-repo')
    useTour.getState().start('app', repoAt) // add-repo, completion repo-added
    useTour.getState().completeAction('library-added') // wrong event
    expect(useTour.getState().stepIndex).toBe(repoAt)
    expect(useTour.getState().celebrate).toBe(false)

    useTour.getState().completeAction('repo-added')
    expect(useTour.getState().stepIndex).toBe(repoAt)
    expect(useTour.getState().celebrate).toBe(true)
    expect(useTour.getState().activeTour).toBe('app')

    // A second identical event must not double-fire the beat.
    useTour.getState().completeAction('repo-added')
    expect(useTour.getState().celebrate).toBe(true)

    // The host advances after the beat; celebrate clears with the step.
    useTour.getState().skipStep()
    expect(useTour.getState().stepIndex).toBe(repoAt + 1)
    expect(useTour.getState().celebrate).toBe(false)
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
