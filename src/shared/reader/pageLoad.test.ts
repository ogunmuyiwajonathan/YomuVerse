import { describe, expect, it } from 'vitest'

import {
  EMPTY_PAGE_LOAD,
  PAGE_RETRY_DELAY_MS,
  nextStallDeadline,
  pageFailureMessage,
  pageLoadAutoRetry,
  pageLoadFailed,
  pageLoadLoaded,
  pageLoadMark,
  pageLoadRetry,
  pageLoadSrc,
  pageLoadStart,
  stalledPage
} from './pageLoad'

const URL = 'http://127.0.0.1:1234/api/v1/manga/1/chapter/2/page/7?format=image'

describe('per-page loading state (FR-RDR-31 / FR-RDR-48)', () => {
  it('starts every mounted page in loading', () => {
    const map = pageLoadStart(EMPTY_PAGE_LOAD, URL, 1000)
    expect(map[URL].status).toBe('loading')
    expect(pageLoadFailed(map, URL)).toBe(false)
    expect(pageLoadLoaded(map, URL)).toBe(false)
    expect(pageLoadStart(map, URL, 2000)).toBe(map)
  })

  it('shows the ring only until the image answers', () => {
    const loading = pageLoadStart(EMPTY_PAGE_LOAD, URL, 1000)
    expect(nextStallDeadline(loading, 500)).toBe(1500)

    const loaded = pageLoadMark(loading, URL, 'loaded', 1200)
    expect(pageLoadLoaded(loaded, URL)).toBe(true)
    // A loaded page has nothing left to wait for: no watchdog, so it can never re-open.
    expect(nextStallDeadline(loaded, 500)).toBeNull()
    expect(stalledPage(loaded, 9_999_999)).toBeNull()
  })

  it('moves straight to the retry tile on a second error', () => {
    const map = pageLoadMark(pageLoadStart(EMPTY_PAGE_LOAD, URL, 1000), URL, 'failed', 1100)
    expect(pageLoadFailed(map, URL)).toBe(true)
    expect(nextStallDeadline(map, 15_000)).toBeNull()
    expect(stalledPage(map, 1_000_000)).toBeNull()
  })

  it('auto-retries a failed request once, then gives up', () => {
    const loading = pageLoadStart(EMPTY_PAGE_LOAD, URL, 1000)
    const first = pageLoadAutoRetry(loading, URL, 1200, 'error')
    expect(first).not.toBeNull()
    expect(first?.[URL].status).toBe('loading')
    expect(first?.[URL].attempt).toBe(1)
    expect(first?.[URL].retriedOnError).toBe(true)
    expect(pageLoadSrc(URL, first?.[URL])).toContain('yv_retry=1')
    // The watchdog restarts from the retry, so the new attempt still gets its 15 s.
    expect(nextStallDeadline(first ?? loading, PAGE_RETRY_DELAY_MS)).toBe(1200 + PAGE_RETRY_DELAY_MS)

    // The second error spends no further retry; the caller marks the page failed.
    expect(pageLoadAutoRetry(first ?? loading, URL, 1300, 'error')).toBeNull()
    expect(pageLoadFailed(pageLoadMark(first ?? loading, URL, 'failed', 1300), URL)).toBe(true)
  })

  it('auto-retries a silent stall once, independently of the error budget', () => {
    const stalled = pageLoadStart(EMPTY_PAGE_LOAD, URL, 0)
    const first = pageLoadAutoRetry(stalled, URL, PAGE_RETRY_DELAY_MS, 'stall')
    expect(first?.[URL].retriedOnStall).toBe(true)
    expect(first?.[URL].retriedOnError).toBe(false)
    expect(first?.[URL].attempt).toBe(1)

    // A page that errors after its stall retry still has the error retry available.
    const afterError = pageLoadAutoRetry(first ?? stalled, URL, PAGE_RETRY_DELAY_MS + 10, 'error')
    expect(afterError?.[URL].retriedOnError).toBe(true)
    expect(afterError?.[URL].retriedOnStall).toBe(true)

    // Both budgets are now spent: no more automatic fetches.
    expect(pageLoadAutoRetry(afterError ?? stalled, URL, PAGE_RETRY_DELAY_MS + 20, 'stall')).toBeNull()
    expect(pageLoadAutoRetry(afterError ?? stalled, URL, PAGE_RETRY_DELAY_MS + 20, 'error')).toBeNull()
  })

  it('never auto-retries a page that already answered', () => {
    const loaded = pageLoadMark(pageLoadStart(EMPTY_PAGE_LOAD, URL, 0), URL, 'loaded', 50)
    expect(pageLoadAutoRetry(loaded, URL, 60, 'error')).toBeNull()
    expect(pageLoadAutoRetry(loaded, URL, 60, 'stall')).toBeNull()
  })

  it('keeps spent automatic retries spent across a manual retry', () => {
    const first = pageLoadAutoRetry(pageLoadStart(EMPTY_PAGE_LOAD, URL, 0), URL, 10, 'error')
    const manual = pageLoadRetry(first ?? EMPTY_PAGE_LOAD, URL, 20)
    expect(manual[URL].retriedOnError).toBe(true)
    expect(manual[URL].attempt).toBe(2)
    expect(pageLoadAutoRetry(manual, URL, 30, 'error')).toBeNull()
  })

  it('retries the same page and only that page', () => {
    const other = `${URL}#2`
    let map = pageLoadStart(EMPTY_PAGE_LOAD, URL, 0)
    map = pageLoadMark(map, other, 'failed', 10)
    expect(pageLoadFailed(map, other)).toBe(true)

    map = pageLoadRetry(map, URL, 50)
    expect(map[URL].status).toBe('loading')
    expect(map[URL].attempt).toBe(1)
    expect(pageLoadSrc(URL, map[URL])).toContain('yv_retry=1')
    // The retry starts a fresh 15 s window; the failed neighbour is untouched.
    expect(nextStallDeadline(map, PAGE_RETRY_DELAY_MS)).toBe(50 + PAGE_RETRY_DELAY_MS)
    expect(pageLoadFailed(map, other)).toBe(true)
  })

  it('keeps the original URL until the first retry', () => {
    const map = pageLoadStart(EMPTY_PAGE_LOAD, URL, 0)
    expect(pageLoadSrc(URL, map[URL])).toBe(URL)
    expect(pageLoadSrc(URL, undefined)).toBe(URL)
  })

  it('fails the page that stalled the longest, and only after its deadline', () => {
    const fast = 'page-1'
    const slow = 'page-2'
    let map = pageLoadStart(EMPTY_PAGE_LOAD, slow, 1000)
    map = pageLoadStart(map, fast, 1400)
    map = pageLoadMark(map, fast, 'loaded', 1500)

    expect(stalledPage(map, 1000 + PAGE_RETRY_DELAY_MS - 1)).toBeNull()
    expect(stalledPage(map, 1000 + PAGE_RETRY_DELAY_MS)).toBe(slow)
    expect(stalledPage(map, 5_000_000)).toBe(slow)
    expect(nextStallDeadline(map, PAGE_RETRY_DELAY_MS)).toBe(1000 + PAGE_RETRY_DELAY_MS)
  })

  it('words the failure by connectivity', () => {
    expect(pageFailureMessage(7, true)).toBe("Page 7 didn't load")
    expect(pageFailureMessage(7, false)).toContain("You're offline")
  })
})
