import { describe, expect, it } from 'vitest'
import { SOURCE_QUERY_ROOTS, invalidateSourceQueries } from './sourceQueries'

describe('invalidateSourceQueries', () => {
  it('marks every source-keyed root stale', async () => {
    const seen: unknown[] = []
    await invalidateSourceQueries({
      invalidateQueries: async ({ queryKey }) => {
        seen.push(queryKey)
      }
    })

    expect(seen).toEqual(SOURCE_QUERY_ROOTS.map((root) => [root]))
  })

  it('waits for every root instead of firing and forgetting', async () => {
    let finished = 0
    await invalidateSourceQueries({
      invalidateQueries: () =>
        new Promise<void>((resolve) => {
          setTimeout(() => {
            finished += 1
            resolve()
          }, 1)
        })
    })

    expect(finished).toBe(SOURCE_QUERY_ROOTS.length)
  })
})
