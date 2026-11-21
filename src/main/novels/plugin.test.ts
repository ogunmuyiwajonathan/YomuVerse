/**
 * Novel plugin runner tests (Stage B).
 *
 * Plugins run in isolated Node vm sandboxes. Tests use synthetic plugin source
 * written at test time — no real plugin repos fetched, no network calls.
 */
import { describe, expect, it } from 'vitest'
import { createPluginService } from './plugin'

describe('createPluginService', () => {
  it('loads a plugin and runs popularNovels', async () => {
    const service = createPluginService()
    const source = `
      function popularNovels(page, options) {
        return [{ id: 1, title: 'Plugin Novel One', status: 'ONGOING' }]
      }
      function searchNovels(term, page) { return [] }
    `
    service.addPlugin({ id: 'plugin-1', name: 'Test Plugin', source })

    const result = await service.runPluginMethod('plugin-1', 'popularNovels', [1, {}])
    expect(result.ok).toBe(true)
    expect(result.data).toEqual([{ id: 1, title: 'Plugin Novel One', status: 'ONGOING' }])
  })

  it('returns an error for a missing plugin', async () => {
    const service = createPluginService()
    const result = await service.runPluginMethod('nope', 'popularNovels', [1, {}])
    expect(result.ok).toBe(false)
    expect(result.error?.message).toContain('not loaded')
  })

  it('returns an error for a missing method', async () => {
    const service = createPluginService()
    service.addPlugin({ id: 'plugin-1', name: 'Test Plugin', source: '' })
    const result = await service.runPluginMethod('plugin-1', 'nonexistent', [])
    expect(result.ok).toBe(false)
    expect(result.error?.message).toContain('no method nonexistent')
  })

  it('catches plugin errors without crashing', async () => {
    const service = createPluginService()
    const source = `
      function parseChapter(path) {
        throw new Error('boom')
      }
    `
    service.addPlugin({ id: 'plugin-1', name: 'Test Plugin', source })

    const result = await service.runPluginMethod('plugin-1', 'parseChapter', ['/x'])
    expect(result.ok).toBe(false)
    expect(result.error?.message).toContain('boom')
  })

  it('lists loaded plugin ids', () => {
    const service = createPluginService()
    expect(service.listPluginIds()).toEqual([])
    service.addPlugin({ id: 'a', name: 'A', source: '' })
    service.addPlugin({ id: 'b', name: 'B', source: '' })
    expect(service.listPluginIds().sort()).toEqual(['a', 'b'])
  })

  it('removes a plugin', () => {
    const service = createPluginService()
    service.addPlugin({ id: 'a', name: 'A', source: '' })
    expect(service.removePlugin('a')).toBe(true)
    expect(service.removePlugin('a')).toBe(false)
    expect(service.listPluginIds()).toEqual([])
  })
})
