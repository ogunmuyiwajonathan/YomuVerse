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
