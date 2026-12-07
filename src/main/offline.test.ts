import { afterEach, describe, expect, it, vi } from 'vitest'

import { isOfflineSimulation, offlineFetch, setOfflineSimulation } from './offline'

afterEach(() => {
  setOfflineSimulation(false)
})

describe('offline simulation', () => {
  it('delegates untouched while the switch is off', async () => {
    const inner = vi.fn(async () => new Response('ok'))
    const wrapped = offlineFetch(inner as unknown as typeof fetch)
    const response = await wrapped('https://example.com/data')
    expect(await response.text()).toBe('ok')
    expect(inner).toHaveBeenCalledWith('https://example.com/data', undefined)
    expect(isOfflineSimulation()).toBe(false)
  })

  it('fails every request while the switch is on, before anything reaches the network', async () => {
    const inner = vi.fn(async () => new Response('ok'))
    const wrapped = offlineFetch(inner as unknown as typeof fetch)
    setOfflineSimulation(true)
    await expect(wrapped('https://example.com/data')).rejects.toThrow(TypeError)
    await expect(wrapped('https://example.com/data')).rejects.toThrow(/offline simulation is on/i)
    expect(inner).not.toHaveBeenCalled()
    expect(isOfflineSimulation()).toBe(true)
  })

  it('starts working again when the switch is turned off', async () => {
    const inner = vi.fn(async () => new Response('back'))
    const wrapped = offlineFetch(inner as unknown as typeof fetch)
    setOfflineSimulation(true)
    await expect(wrapped('https://example.com/data')).rejects.toThrow(TypeError)
    setOfflineSimulation(false)
    expect(await (await wrapped('https://example.com/data')).text()).toBe('back')
  })
})
