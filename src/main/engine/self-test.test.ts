import { describe, expect, it } from 'vitest'

import { isLoopbackAddress, parseNetstatListeners, runSelfTest } from './self-test'

const line = (local: string, state: string, pid: string): string =>
  `  TCP    ${local}          0.0.0.0:0              ${state}       ${pid}`

describe('isLoopbackAddress', () => {
  it('accepts loopback v4/v6 and localhost', () => {
    expect(isLoopbackAddress('127.0.0.1')).toBe(true)
    expect(isLoopbackAddress('127.0.0.53')).toBe(true)
    expect(isLoopbackAddress('::1')).toBe(true)
    expect(isLoopbackAddress('[::1]')).toBe(true)
    expect(isLoopbackAddress('localhost')).toBe(true)
  })

  it('rejects wildcard and routable addresses', () => {
    expect(isLoopbackAddress('0.0.0.0')).toBe(false)
    expect(isLoopbackAddress('::')).toBe(false)
    expect(isLoopbackAddress('[::]')).toBe(false)
    expect(isLoopbackAddress('192.168.1.20')).toBe(false)
  })
})

describe('parseNetstatListeners', () => {
  it('finds only LISTENING sockets on the requested port', () => {
    const output = [
      line('127.0.0.1:4571', 'LISTENING', '24000'),
      line('0.0.0.0:4571', 'LISTENING', '24001'),
      line('127.0.0.1:4572', 'LISTENING', '24002'),
      line('127.0.0.1:4571', 'ESTABLISHED', '24003')
    ].join('\r\n')

    expect(parseNetstatListeners(output, 4571)).toEqual([
      { address: '127.0.0.1', pid: 24000 },
      { address: '0.0.0.0', pid: 24001 }
    ])
  })

  it('returns nothing for foreign output instead of guessing', () => {
    expect(parseNetstatListeners('no table here', 4571)).toEqual([])
    expect(parseNetstatListeners(line('127.0.0.1:4571', 'LISTENING', '1'), 9999)).toEqual([])
  })
})

describe('runSelfTest', () => {
  const okProbe = async (): Promise<number> => 401
  const loopback = [{ address: '127.0.0.1', pid: 1234 }]

  it('passes when auth is enforced and the socket is loopback', async () => {
    const result = await runSelfTest({
      port: 4571,
      probeUnauthenticated: okProbe,
      listListeners: async () => loopback
    })
    expect(result).toEqual({ ok: true, failures: [] })
  })

  it('fails when the engine answers without auth', async () => {
    const result = await runSelfTest({
      port: 4571,
      probeUnauthenticated: async () => 200,
      listListeners: async () => loopback
    })
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('expected 401')
  })

  it('fails when the engine is bound to the LAN', async () => {
    const result = await runSelfTest({
      port: 4571,
      probeUnauthenticated: okProbe,
      listListeners: async () => [{ address: '0.0.0.0', pid: 1234 }]
    })
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('not loopback')
  })

  it('fails closed when the socket cannot be inspected', async () => {
    const result = await runSelfTest({
      port: 4571,
      probeUnauthenticated: okProbe,
      listListeners: async () => {
        throw new Error('netstat missing')
      }
    })
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('listener inspection failed')
  })
})
