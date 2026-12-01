import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LoadingRows } from './DiscoverScreen'
import { EMPTY_ROWS, catalogueRetry, searchRetry } from './retryState'

/**
 * Retry has to *look* like it is working: the click must replace the error panel with the same
 * skeleton the first paint used, before the network answers. These tests pin that transition and
 * the shape of the two waiting states without a DOM or a live provider.
 */
describe('discover retry state', () => {
  it('clears the failure, restores loading, drops stale rows and advances the attempt', () => {
    const next = catalogueRetry(3)
    expect(next.failure).toBeNull()
    expect(next.loading).toBe(true)
    expect(next.rows).toBe(EMPTY_ROWS)
    expect(next.rows.genres).toEqual([])
    expect(next.rows.featured).toEqual([])
    expect(next.attempt).toBe(4)
    // The shared empty rows are never mutated by a retry.
    expect(EMPTY_ROWS.genres).toEqual([])
  })

  it('puts an idle answer back so a retried search reports searching, not failed', () => {
    const next = searchRetry(1)
    expect(next.searchAnswer.kind).toBe('idle')
    expect(next.attempt).toBe(2)
  })

  it('retries start from the current attempt, so two clicks are two requests', () => {
    expect(catalogueRetry(0).attempt).toBe(1)
    expect(catalogueRetry(1).attempt).toBe(2)
    expect(searchRetry(0).attempt).toBe(1)
    expect(searchRetry(1).attempt).toBe(2)
  })
})

describe('discover retry waiting shapes', () => {
  it('paints the first-paint skeleton with an announced busy state', () => {
    const html = renderToStaticMarkup(<LoadingRows />)
    expect(html).toContain('data-testid="discover-loading"')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('role="status"')
    expect(html).toContain('Loading the catalogue…')
    // One hero poster plus three labelled rows of six posters each.
    expect(html.match(/data-testid="row-skeleton"/g)).toHaveLength(3)
    expect(html.match(/data-testid="skeleton"/g)?.length ?? 0).toBeGreaterThanOrEqual(20)
  })
})
