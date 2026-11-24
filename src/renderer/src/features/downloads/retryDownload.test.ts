import { describe, expect, it } from 'vitest'

import { retryDownload, type RetryBridge } from './retryDownload'

type Call = { op: 'dequeue' | 'enqueue'; id: number }

function bridge(options: {
  dequeue?: { ok: boolean; error?: { message: string } }
  enqueue?: { ok: boolean; error?: { message: string } }
}): { calls: Call[]; api: RetryBridge } {
  const calls: Call[] = []
  return {
    calls,
    api: {
      downloadsDequeue: async (id) => {
        calls.push({ op: 'dequeue', id })
        return options.dequeue ?? { ok: true }
      },
      downloadsEnqueue: async (id) => {
        calls.push({ op: 'enqueue', id })
        return options.enqueue ?? { ok: true }
      }
    }
  }
}

describe('retryDownload (FR-DL-02)', () => {
  it('removes the failed row before queueing it again', async () => {
    const { api, calls } = bridge({})
    await expect(retryDownload(api, 9607)).resolves.toEqual({ ok: true })
    expect(calls).toEqual([
      { op: 'dequeue', id: 9607 },
      { op: 'enqueue', id: 9607 }
    ])
  })

  it('stops when the row cannot be removed, and does not enqueue', async () => {
    const { api, calls } = bridge({ dequeue: { ok: false, error: { message: 'engine said no' } } })
    await expect(retryDownload(api, 42)).resolves.toEqual({ ok: false, message: 'engine said no' })
    expect(calls).toEqual([{ op: 'dequeue', id: 42 }])
  })

  it('names the enqueue failure when the first step succeeded', async () => {
    const { api, calls } = bridge({ enqueue: { ok: false, error: { message: 'queue full' } } })
    await expect(retryDownload(api, 42)).resolves.toEqual({ ok: false, message: 'queue full' })
    expect(calls.map((c) => c.op)).toEqual(['dequeue', 'enqueue'])
  })

  it('falls back to a readable message when the bridge gives none', async () => {
    const { api } = bridge({ dequeue: { ok: false } })
    const result = await retryDownload(api, 1)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.message.length > 0).toBe(true)
  })
})
