import { describe, expect, it } from 'vitest'
import {
  APP_NAME,
  ADULT_DEFAULT,
  ENGINE_SHA256,
  ENGINE_VERSION,
  FEATURE_COMMUNITY,
  FEATURE_DISCOVER
} from '@shared/config'

/**
 * Trivial test proving the Vitest runner is wired (NFR-15). Real tests land in the stage
 * that owns the code: migrations in 1b, auto-scroll math in Stage 3, folder moves in Stage 7.
 */
describe('build flags (SRS 8.4)', () => {
  it('uses the product name from the SRS', () => {
    expect(APP_NAME).toBe('YomuVerse')
  })

  it('ships with Community off and adult content off', () => {
    expect(FEATURE_COMMUNITY).toBe(false)
    expect(ADULT_DEFAULT).toBe(false)
  })

  it('ships with Discover off, so Browse is unchanged until the owner approves the demo', () => {
    expect(FEATURE_DISCOVER).toBe(false)
  })

  it('pins the engine to the version the spike verified', () => {
    expect(ENGINE_VERSION).toBe('v2.4.2366')
    // SYS-14: the hash must match docs/engine-api-notes.md.
    expect(ENGINE_SHA256).toBe('af9feb20af9d7ebe9e30769e6c6ebc7fc7ab1c447388d42e0280b1da5fe07bfd')
  })
})
