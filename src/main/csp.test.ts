import { describe, expect, it } from 'vitest'

import { buildCsp } from './csp'

const ENGINE = 'http://127.0.0.1:4571'

/** Pull one directive's value out of a `;`-joined policy string. */
function directive(policy: string, name: string): string {
  const found = policy
    .split('; ')
    .map((part) => part.trim())
    .find((part) => part === name || part.startsWith(`${name} `))
  return found ? found.slice(name.length).trim() : ''
}

const prod = buildCsp({ isDev: false, engineOrigin: ENGINE })
const dev = buildCsp({ isDev: true, engineOrigin: ENGINE })

describe('buildCsp (SYS-06a)', () => {
  it('never ships an inline-SCRIPT escape hatch in a build', () => {
    // This is the one that must never regress: inline scripts blocked everywhere in production.
    expect(directive(prod, 'script-src')).toBe("'self'")
    expect(directive(prod, 'script-src')).not.toContain('unsafe-inline')
  })

  it('never ships a dev-server source in a build', () => {
    expect(prod).not.toContain('localhost')
    expect(prod).not.toContain('ws:')
  })

  it('allows self and the engine origin to connect in production', () => {
    expect(directive(prod, 'connect-src')).toBe(`'self' ${ENGINE}`)
    expect(directive(prod, 'img-src')).toBe(`'self' data: blob: ${ENGINE}`)
  })

  it('never allows inline style ELEMENTS in a build (Tailwind emits a real stylesheet)', () => {
    expect(directive(prod, 'style-src')).toBe("'self'")
    expect(directive(prod, 'style-src')).not.toContain('unsafe-inline')
  })

  it('still allows inline style ATTRIBUTES, because Framer Motion animates via style=""', () => {
    // Recorded debt (D-38): if Framer Motion is ever removed or replaced, drop this too.
    expect(directive(prod, 'style-src-attr')).toBe("'unsafe-inline'")
  })

  it('only relaxes style-src in dev, for the React Fast Refresh preamble <style>', () => {
    expect(directive(dev, 'style-src')).toBe("'self' 'unsafe-inline'")
  })

  it('relaxes script-src for the dev server only', () => {
    // Without this the Fast Refresh preamble is blocked and the window is blank.
    expect(directive(dev, 'script-src')).toBe("'self' 'unsafe-inline'")
  })

  it('allows the dev server, including the HMR websocket, to connect in dev', () => {
    expect(directive(dev, 'connect-src')).toBe(
      `'self' ${ENGINE} ws://localhost:* http://localhost:*`
    )
  })

  it('keeps the hardening directives in both environments', () => {
    for (const policy of [prod, dev]) {
      expect(directive(policy, 'default-src')).toBe("'self'")
      expect(directive(policy, 'object-src')).toBe("'none'")
      expect(directive(policy, 'frame-src')).toBe("'none'")
      expect(directive(policy, 'base-uri')).toBe("'none'")
    }
  })
})
