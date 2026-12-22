import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useTour } from '@/features/tour/tourstore'
import { toast, useToasts } from './toasts'

describe('toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useTour.setState({ activeTour: null, stepIndex: 0, completed: false, celebrate: false })
    useToasts.setState({ toasts: [] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows a toast outside a tour and auto-dismisses it after 5s', () => {
    toast.success('Backup created')
    expect(useToasts.getState().toasts).toHaveLength(1)
    expect(useToasts.getState().toasts[0]?.title).toBe('Backup created')
    vi.advanceTimersByTime(5000)
    expect(useToasts.getState().toasts).toHaveLength(0)
  })

  it('suppresses toasts while a tour is active', () => {
    useTour.setState({ activeTour: 'app', stepIndex: 1 })
    toast.info('Library synced')
    toast.error('Something failed')
    expect(useToasts.getState().toasts).toHaveLength(0)
  })

  it('clears existing toasts when a tour starts', () => {
    toast.info('Saved')
    toast.success('Downloaded')
    expect(useToasts.getState().toasts).toHaveLength(2)

    useTour.getState().start('app', 0)
    expect(useToasts.getState().toasts).toHaveLength(0)
  })

  it('does not clear unrelated toasts on ordinary tour step changes', () => {
    useTour.getState().start('app', 0)
    useTour.setState({ stepIndex: 1 })
    // Direct push is the store-level path; toast.* still blocks while active.
    useToasts.setState({ toasts: [{ id: 't', tone: 'info', title: 'Existing' }] })
    useTour.setState({ stepIndex: 2 })
    expect(useToasts.getState().toasts).toHaveLength(1)
  })
})
