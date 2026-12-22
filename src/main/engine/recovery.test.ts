import { describe, expect, it } from 'vitest'
import { decideEngineRecovery } from './recovery'

describe('decideEngineRecovery', () => {
  it('keeps a ready engine whose ping answers', () => {
    expect(decideEngineRecovery('ready', true)).toBe('keep')
  })

  it('restarts a ready engine whose ping misses', () => {
    expect(decideEngineRecovery('ready', false)).toBe('restart')
  })

  it.each(['starting', 'restarting'] as const)('waits while the engine is %s', (status) => {
    expect(decideEngineRecovery(status, false)).toBe('wait')
    expect(decideEngineRecovery(status, true)).toBe('wait')
  })

  it.each(['stopped', 'failed'] as const)('restarts when the engine is %s', (status) => {
    expect(decideEngineRecovery(status, false)).toBe('restart')
    expect(decideEngineRecovery(status, true)).toBe('restart')
  })
})
