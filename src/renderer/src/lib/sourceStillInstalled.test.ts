import { describe, expect, it } from 'vitest'
import type { DiscoveryResult, DiscoverySource } from '@shared/discovery'
import { failure, success } from '@shared/discovery'
import { sourceStillInstalled } from './sourceStillInstalled'

/** Only the id matters to the check; the rest of the shape is not read. */
const source = (id: string): DiscoverySource => ({ id }) as DiscoverySource

const list = (...ids: string[]): DiscoveryResult<readonly DiscoverySource[]> =>
  success(ids.map(source))

describe('sourceStillInstalled', () => {
  it('says yes while the engine still lists the id', () => {
    expect(sourceStillInstalled(list('0', '6247824327199706550'), '6247824327199706550')).toBe(
      true
    )
  })

  it('says no once the id is gone, so Retry cannot re-send a dead request', () => {
    expect(sourceStillInstalled(list('0'), '8513894820944573933')).toBe(false)
  })

  it('says nothing when the list itself could not be read', () => {
    // Absence of an answer is not evidence the source was removed.
    expect(sourceStillInstalled(undefined, '0')).toBeNull()
    expect(sourceStillInstalled(failure('engine_unavailable', 'not reachable'), '0')).toBeNull()
  })
})
