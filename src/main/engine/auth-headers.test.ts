import { describe, expect, it } from 'vitest'

import {
  engineAuthHeader,
  installEngineAuthHeaders,
  isEngineUrl,
  type EngineAuthTarget,
  type RequestDetails,
  type WebRequestLike
} from './auth-headers.js'

const TARGET: EngineAuthTarget = { port: 45678, username: 'yomu', password: 's3cr3t' }

/** A fake `webRequest` that records the listener so the test can call it. */
function harness(target: EngineAuthTarget | null = TARGET): {
  request: (url: string, headers?: Record<string, string>) => Record<string, string>
  filter: () => { urls: string[] }
} {
  let listener:
    | ((details: RequestDetails, callback: (response: { requestHeaders?: Record<string, string> }) => void) => void)
    | null = null
  let filter: { urls: string[] } = { urls: [] }

  const webRequest: WebRequestLike = {
    onBeforeSendHeaders(nextFilter, nextListener) {
      filter = nextFilter
      listener = nextListener
    }
  }

  installEngineAuthHeaders(webRequest, () => target)

  return {
    filter: () => filter,
    request(url, headers = {}) {
      let result: Record<string, string> = {}
      if (listener === null) throw new Error('the injector was never installed')
      listener({ url, requestHeaders: headers }, (response) => {
        result = response.requestHeaders ?? {}
      })
      return result
    }
  }
}

describe('isEngineUrl', () => {
  it('accepts only the engine origin: loopback host and the live port', () => {
    expect(isEngineUrl('http://127.0.0.1:45678/api/v1/series/x/1.jpg', 45678)).toBe(true)
    expect(isEngineUrl('http://127.0.0.1:45679/api/v1/series/x/1.jpg', 45678)).toBe(false)
    expect(isEngineUrl('http://localhost:45678/api/v1/series/x/1.jpg', 45678)).toBe(false)
    expect(isEngineUrl('https://127.0.0.1:45678/api/v1/series/x/1.jpg', 45678)).toBe(false)
    expect(isEngineUrl('not a url', 45678)).toBe(false)
  })
})

describe('engineAuthHeader', () => {
  it('is the Basic header for the launch credentials', () => {
    const header = engineAuthHeader(TARGET)
    expect(header.startsWith('Basic ')).toBe(true)
    const decoded = Buffer.from(header.slice('Basic '.length), 'base64').toString('utf8')
    expect(decoded).toBe('yomu:s3cr3t')
  })
})

describe('installEngineAuthHeaders', () => {
  it('adds the credential to the engine origin', () => {
    const { request } = harness()
    const headers = request('http://127.0.0.1:45678/api/v1/series/x/1.jpg', { accept: 'image/*' })
    expect(headers['authorization']).toBe(engineAuthHeader(TARGET))
    expect(headers['accept']).toBe('image/*')
  })

  it('leaves another loopback port alone', () => {
    const { request } = harness()
    const headers = request('http://127.0.0.1:45679/api/v1/series/x/1.jpg')
    expect(headers['authorization']).toBeUndefined()
  })

  it('leaves a remote host alone', () => {
    const { request } = harness()
    const headers = request('https://cdn.example.test/cover.jpg')
    expect(headers['authorization']).toBeUndefined()
  })

  it('adds nothing while the engine has no port', () => {
    const { request } = harness(null)
    const headers = request('http://127.0.0.1:45678/api/v1/series/x/1.jpg')
    expect(headers['authorization']).toBeUndefined()
  })

  it('replaces an existing authorization header instead of duplicating it', () => {
    const { request } = harness()
    const headers = request('http://127.0.0.1:45678/api/v1/series/x/1.jpg', {
      Authorization: 'Basic stale',
      authorization: 'Basic stale'
    })
    const names = Object.keys(headers).filter((name) => name.toLowerCase() === 'authorization')
    expect(names).toEqual(['authorization'])
    expect(headers['authorization']).toBe(engineAuthHeader(TARGET))
  })

  it('only asks Chromium about loopback URLs', () => {
    const { filter } = harness()
    expect(filter().urls).toEqual(['http://127.0.0.1/*'])
  })
})
