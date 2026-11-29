import { createCipheriv } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { createPluginStorage } from './libs'
import { loadPluginModule, pluginMethod } from './sandbox'

function deps(overrides: Partial<Parameters<typeof loadPluginModule>[1]> = {}) {
  return {
    fetchApi: (async () => new Response('ok')) as unknown as typeof fetch,
    storage: createPluginStorage({}, () => {}),
    ...overrides
  }
}

describe('loadPluginModule', () => {
  it('returns the default export of a v3 bundle', () => {
    const source = `
      var plugin = { id: 'demo', name: 'Demo', popularNovels: function () { return [] } }
      exports.default = plugin
    `
    const plugin = loadPluginModule(source, deps())
    expect(plugin.id).toBe('demo')
    expect(pluginMethod(plugin, 'popularNovels')).toBeTypeOf('function')
  })

  it('falls back to the exports object for older bundles', () => {
    const plugin = loadPluginModule('exports.searchNovels = function () { return [] }', deps())
    expect(pluginMethod(plugin, 'searchNovels')).toBeTypeOf('function')
  })

  it('gives the bundle cheerio and a working selector', () => {
    const source = `
      var $ = require('cheerio')
      exports.default = {
        parseChapter: function (html) { return $('div.text', html).text().trim() }
      }
    `
    const plugin = loadPluginModule(source, deps())
    const parse = pluginMethod(plugin, 'parseChapter')
    expect(parse).not.toBeNull()
    expect(parse?.('<div class="text"> Hello there </div>')).toBe('Hello there')
  })

  it('provides the @libs the plugins ask for', () => {
    const source = `
      var fetchApi = require('@libs/fetch').fetchApi
      var storage = require('@libs/storage').storage
      var NovelStatus = require('@libs/novelStatus').NovelStatus
      var FilterTypes = require('@libs/filterInputs').FilterTypes
      storage.set('seen', NovelStatus.ONGOING)
      exports.default = {
        read: function () { return [typeof fetchApi, storage.get('seen'), FilterTypes.Picker] }
      }
    `
    const plugin = loadPluginModule(source, deps())
    const read = pluginMethod(plugin, 'read')
    expect(read?.()).toEqual(['function', 'Ongoing', 0])
  })

  it('injects fetch as the caller-supplied fetchApi', () => {
    const seen: string[] = []
    const plugin = loadPluginModule(
      `exports.default = { go: function (url) { return fetch(url).then(function (r) { return r.status }) } }`,
      deps({
        fetchApi: (async (url: string | URL | Request) => {
          seen.push(String(url))
          return new Response('hi', { status: 200 })
        }) as unknown as typeof fetch
      })
    )
    expect(pluginMethod(plugin, 'go')?.('https://site.test/a')).toBeInstanceOf(Promise)
    expect(seen).toEqual(['https://site.test/a'])
  })

  it('refuses a module outside the allowlist', () => {
    expect(() => loadPluginModule(`require('fs')`, deps())).toThrow(/does not provide/)
    expect(() => loadPluginModule(`require('child_process')`, deps())).toThrow(/does not provide/)
  })

  it('refuses a bundle that exports nothing', () => {
    expect(() => loadPluginModule('var x = 1', deps())).toThrow(/exported nothing/)
  })

  // The vm timeout is 5 s, so this test must outlive vitest's 5 s default.
  it('stops a bundle that never finishes loading', () => {
    expect(() => loadPluginModule('while (true) {}', deps())).toThrow()
  }, 15_000)

  it('exposes no process, require escape or filesystem', () => {
    const plugin = loadPluginModule(
      `exports.default = { probe: function () { return [typeof process, typeof global, typeof Buffer] } }`,
      deps()
    )
    expect(pluginMethod(plugin, 'probe')?.()).toEqual(['undefined', 'undefined', 'undefined'])
  })
})

describe('pluginMethod', () => {
  // Most bundles are classes: the method lives on the prototype and reads `this.novelList`,
  // `this.site` and friends, so a detached function would throw on the first call.
  it('keeps a prototype method attached to its instance', () => {
    const plugin = loadPluginModule(
      `
      function Plugin() { this.items = ['a', 'b']; this.site = 'https://site.test' }
      Plugin.prototype.popularNovels = function () { return this.items.concat(this.site) }
      exports.default = new Plugin()
      `,
      deps()
    )
    expect(pluginMethod(plugin, 'popularNovels')?.()).toEqual([
      'a',
      'b',
      'https://site.test'
    ])
  })

  it('returns null for a name the plugin does not implement', () => {
    const plugin = loadPluginModule(`exports.default = { id: 'x' }`, deps())
    expect(pluginMethod(plugin, 'parseNovel')).toBeNull()
  })
})

describe('the @libs the rarer plugins import', () => {
  it('answers isAbsoluteUrl the way the plugins ask', () => {
    const plugin = loadPluginModule(
      `exports.default = { probe: function () {
        var abs = require('@libs/isAbsoluteUrl').isUrlAbsolute
        return [abs('https://site.test/a'), abs('//cdn.test/a'), abs('/a'), abs('a/b'), abs('')]
      } }`,
      deps()
    )
    expect(pluginMethod(plugin, 'probe')?.()).toEqual([true, true, false, false, false])
  })

  it('builds a PluginError with a readable message and a code', () => {
    const plugin = loadPluginModule(
      `exports.default = { probe: function () {
        var lib = require('@libs/pluginError')
        var cloudflare = lib.createPluginError(lib.PluginError.Cloudflare)
        var custom = lib.createPluginError('Unknown', { message: 'Nope', url: 'https://x.test' })
        return [cloudflare.name, cloudflare.code, cloudflare.message, custom.message, custom.url]
      } }`,
      deps()
    )
    const result = pluginMethod(plugin, 'probe')?.() as string[]
    expect(result[0]).toBe('PluginError')
    expect(result[1]).toBe('Cloudflare')
    expect(result[2]).toMatch(/Cloudflare/)
    expect(result.slice(3)).toEqual(['Nope', 'https://x.test'])
  })

  it('lets a 404 through a search but not a novel fetch', () => {
    const plugin = loadPluginModule(
      `exports.default = { probe: function () {
        var check = require('@libs/pluginError').checkResponse
        var out = []
        try { check({ ok: false, status: 404 }, { search: true }); out.push('search ok') }
        catch (e) { out.push('search threw ' + e.code) }
        try { check({ ok: false, status: 404 }); out.push('novel ok') }
        catch (e) { out.push(e.code) }
        try { check({ ok: false, status: 503 }); out.push('503 ok') }
        catch (e) { out.push(e.code) }
        try { check({ ok: true, status: 200 }); out.push('200 ok') }
        catch (e) { out.push('200 threw') }
        return out
      } }`,
      deps()
    )
    expect(pluginMethod(plugin, 'probe')?.()).toEqual([
      'search ok',
      'NovelNotFound',
      'Cloudflare',
      '200 ok'
    ])
  })

  it('decrypts the AES-GCM payload the plugins carry', () => {
    const key = 'k'.repeat(32)
    const iv = Buffer.alloc(12, 1)
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'utf8'), iv)
    const body = Buffer.concat([cipher.update('a hidden chapter', 'utf8'), cipher.final()])
    const payload = Buffer.concat([body, cipher.getAuthTag()])

    const plugin = loadPluginModule(
      `exports.default = { go: function (key, iv, data) {
        var out = require('@libs/aes').gcm(key, iv).decrypt(data)
        return new TextDecoder().decode(out)
      } }`,
      deps()
    )
    const go = pluginMethod(plugin, 'go')
    expect(go?.(key, new Uint8Array(iv), new Uint8Array(payload))).toBe('a hidden chapter')
  })

  it('refuses a payload whose tag does not match', () => {
    const key = 'k'.repeat(32)
    const iv = Buffer.alloc(12, 2)
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'utf8'), iv)
    const body = Buffer.concat([cipher.update('text', 'utf8'), cipher.final()])
    const payload = Buffer.concat([body, cipher.getAuthTag()])
    payload[0] = payload[0] ^ 0xff

    const plugin = loadPluginModule(
      `exports.default = { go: function (key, iv, data) {
        return require('@libs/aes').gcm(key, iv).decrypt(data).length
      } }`,
      deps()
    )
    expect(() =>
      pluginMethod(plugin, 'go')?.(key, new Uint8Array(iv), new Uint8Array(payload))
    ).toThrow()
  })
})
