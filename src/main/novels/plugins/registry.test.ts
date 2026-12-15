import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { NovelPluginInstallProgress } from '@shared/novel'

import { createPluginRegistry, type PluginRegistry } from './registry'
import { BUILTIN_NOVEL_REPO_URL } from './store'

const REPO = 'https://repo.test/plugins.min.json'
const BUNDLE = 'https://repo.test/demo.js'
const BAD_BUNDLE = 'https://repo.test/bad.js'

const entries = [
  {
    id: 'demo',
    name: 'Demo',
    site: 'https://site.test/',
    lang: 'English',
    version: '1.0.0',
    url: BUNDLE,
    iconUrl: null
  },
  {
    id: 'bad',
    name: 'Bad',
    site: 'https://bad.test/',
    lang: 'English',
    version: '1.0.0',
    url: BAD_BUNDLE,
    iconUrl: null
  }
]

const bundle = `
  var p = {
    id: 'demo', name: 'Demo', site: 'https://site.test',
    filters: { genre: { label: 'Genre', value: 'all', options: [] } },
    popularNovels: function (page, options) {
      return [{ name: 'Book One', path: '/book/1', cover: '/c1.jpg', author: options.filters.genre.value }]
    },
    searchNovels: function (q) { return [{ name: 'Found ' + q, path: '/book/2' }] },
    parseNovel: function () {
      return {
        name: 'Book One', cover: '/c1.jpg', summary: 'A summary', author: 'Ann',
        status: 'Ongoing', genres: ['Fantasy'],
        chapters: [{ name: 'Chapter 1', path: '/book/1/1', chapterNumber: 1 }]
      }
    },
    parseChapter: function () { return 'Hello chapter' }
  }
  exports.default = p
`

let dir = ''
let registry: PluginRegistry
const added: string[] = []
const removed: string[] = []

function fakeFetch(url: string | URL | Request): Promise<Response> {
  const target = String(url)
  if (target === REPO) {
    return Promise.resolve(new Response(JSON.stringify(entries), { status: 200 }))
  }
  if (target === BUNDLE) return Promise.resolve(new Response(bundle, { status: 200 }))
  if (target === BAD_BUNDLE) {
    return Promise.resolve(new Response(`require('fs')`, { status: 200 }))
  }
  return Promise.resolve(new Response('not found', { status: 404 }))
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yomu-plugins-'))
  added.length = 0
  removed.length = 0
  registry = createPluginRegistry({
    novelsDir: dir,
    sources: {
      add: (id, name) => {
        added.push(`${id}:${name}`)
      },
      remove: (id) => {
        removed.push(id)
      },
      ids: () => added.map((entry) => entry.split(':')[0]).filter((id) => !removed.includes(id))
    },
    fetchImpl: fakeFetch as unknown as typeof fetch
  })
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('repos', () => {
  it('adds a repo and lists its plugins', async () => {
    const catalogue = await registry.addRepo(REPO)
    expect(catalogue.repos).toHaveLength(2)
    expect(catalogue.repos.find((repo) => repo.url === REPO)).toMatchObject({
      pluginCount: 2,
      error: null,
      enabled: true,
      builtin: false
    })
    expect(catalogue.repos.find((repo) => repo.url === BUILTIN_NOVEL_REPO_URL)).toMatchObject({
      pluginCount: 0,
      enabled: true,
      builtin: true
    })
    expect(catalogue.plugins.map((plugin) => plugin.id).sort()).toEqual(['bad', 'demo'])
    expect(catalogue.plugins[0].repo).toBe(REPO)
    expect(catalogue.installed).toEqual([])
  })

  it('does not store the same repo twice', async () => {
    await registry.addRepo(REPO)
    const catalogue = await registry.addRepo(REPO)
    expect(catalogue.repos).toHaveLength(2)
  })

  it('removes a repo and its cached list, but keeps the built-in one', async () => {
    await registry.addRepo(REPO)
    const catalogue = await registry.removeRepo(REPO)
    expect(catalogue.repos.map((repo) => repo.url)).toEqual([BUILTIN_NOVEL_REPO_URL])
    expect(catalogue.plugins).toEqual([])
  })

  it('refuses to remove the built-in repo', async () => {
    await expect(registry.removeRepo(BUILTIN_NOVEL_REPO_URL)).rejects.toThrow(/cannot be removed/)
    const catalogue = await registry.catalogue()
    expect(catalogue.repos.some((repo) => repo.url === BUILTIN_NOVEL_REPO_URL)).toBe(true)
  })

  it('hides a disabled repo’s plugins without disabling its installed sources', async () => {
    await registry.addRepo(REPO)
    await registry.install(REPO, 'demo')
    const disabled = await registry.setRepoEnabled(REPO, false)
    expect(disabled.plugins).toEqual([])
    expect(disabled.installed).toEqual(['demo'])
    expect(disabled.repos.find((repo) => repo.url === REPO)?.enabled).toBe(false)
    const enabled = await registry.setRepoEnabled(REPO, true)
    expect(enabled.plugins.map((plugin) => plugin.id).sort()).toEqual(['bad', 'demo'])
  })

  it('refuses a repo that is not an https .json link', async () => {
    await expect(registry.addRepo('http://repo.test/plugins.min.json')).rejects.toThrow(/https/)
  })
})

describe('install', () => {
  it('saves the bundle and records the source only after it compiles', async () => {
    await registry.addRepo(REPO)
    const entry = await registry.install(REPO, 'demo')
    expect(entry.name).toBe('Demo')
    expect(added).toEqual(['demo:Demo'])
    const code = await readFile(join(dir, 'plugins', 'code', 'demo.js'), 'utf8')
    expect(code).toContain('popularNovels')
    const catalogue = await registry.catalogue()
    expect(catalogue.installed).toEqual(['demo'])
  })

  it('refuses a plugin that is not in the repo', async () => {
    await registry.addRepo(REPO)
    await expect(registry.install(REPO, 'ghost')).rejects.toThrow(/not in this repo/)
  })

  it('refuses a bundle that needs a module outside the sandbox', async () => {
    await registry.addRepo(REPO)
    await expect(registry.install(REPO, 'bad')).rejects.toThrow(/did not load/)
    expect(added).toEqual([])
  })
})

describe('calls', () => {
  beforeEach(async () => {
    await registry.addRepo(REPO)
    await registry.install(REPO, 'demo')
  })

  it('lists popular novels with absolute covers and the filter defaults', async () => {
    const popular = await registry.popular('demo', 1)
    expect(popular).toEqual([
      { name: 'Book One', path: '/book/1', cover: 'https://site.test/c1.jpg', author: 'all' }
    ])
  })

  it('searches by title', async () => {
    const found = await registry.search('demo', 'dragon', 1)
    expect(found[0].name).toBe('Found dragon')
  })

  it('maps a detail, its status and its chapters', async () => {
    const detail = await registry.detail('demo', '/book/1')
    expect(detail).toMatchObject({
      name: 'Book One',
      author: 'Ann',
      status: 'ONGOING',
      cover: 'https://site.test/c1.jpg',
      genres: ['Fantasy']
    })
    expect(detail.chapters).toEqual([
      { name: 'Chapter 1', path: '/book/1/1', number: 1, releaseTime: null }
    ])
  })

  it('fetches a chapter once and serves it from disk after that', async () => {
    const first = await registry.chapterHtml('demo', '/book/1/1')
    expect(first).toContain('Hello chapter')
    // Removing the bundle proves the second read comes from the cache, not the plugin.
    await rm(join(dir, 'plugins', 'code', 'demo.js'), { force: true })
    const second = await registry.chapterHtml('demo', '/book/1/1')
    expect(second).toBe(first)
  })
})

describe('uninstall', () => {
  it('drops the source, the bundle and the plugin storage', async () => {
    await registry.addRepo(REPO)
    await registry.install(REPO, 'demo')
    await registry.uninstall('demo')
    expect(removed).toEqual(['demo'])
    const code = await readFile(join(dir, 'plugins', 'code', 'demo.js'), 'utf8').catch(() => null)
    expect(code).toBeNull()
  })
})

describe('installBatch', () => {
  /** A second registry on the same folder proves what reached disk, not just memory. */
  function reopen(): PluginRegistry {
    return createPluginRegistry({
      novelsDir: dir,
      sources: { add: () => {}, remove: () => {}, ids: () => [] },
      fetchImpl: fakeFetch as unknown as typeof fetch
    })
  }

  it('skips plugins that are already installed unless the run reinstalls them', async () => {
    await registry.addRepo(REPO)
    await registry.install(REPO, 'demo')

    const skipped = await registry.installBatch(['demo'], { batchId: 'b1' })
    expect(skipped).toEqual({ batchId: 'b1', outcomes: [], cancelled: false })
    expect(added).toEqual(['demo:Demo'])

    const reinstalled = await registry.installBatch(['demo'], { batchId: 'b2', reinstall: true })
    expect(reinstalled.outcomes).toEqual([{ pluginId: 'demo', name: 'Demo', ok: true }])
    expect(added).toEqual(['demo:Demo', 'demo:Demo'])
  })

  it('reports one failure without stopping the rest of the run', async () => {
    await registry.addRepo(REPO)
    const result = await registry.installBatch(['bad', 'demo'], { batchId: 'b' })
    expect(result.cancelled).toBe(false)
    const byId = new Map(result.outcomes.map((outcome) => [outcome.pluginId, outcome]))
    expect(byId.get('demo')).toEqual({ pluginId: 'demo', name: 'Demo', ok: true })
    expect(byId.get('bad')).toMatchObject({ pluginId: 'bad', name: 'Bad', ok: false })
    expect(byId.get('bad')?.error).toMatch(/did not load/)
    // The failed bundle must not have become a source.
    expect(added).toEqual(['demo:Demo'])
  })

  it('fails an id that no enabled repo offers any more', async () => {
    await registry.addRepo(REPO)
    await registry.setRepoEnabled(REPO, false)
    const result = await registry.installBatch(['demo'], { batchId: 'b' })
    expect(result.outcomes).toEqual([
      {
        pluginId: 'demo',
        name: 'demo',
        ok: false,
        error: 'That plugin is not in an enabled repo any more.'
      }
    ])
    expect(added).toEqual([])
  })

  it('stops the queue on cancel and keeps the items already finished', async () => {
    await registry.addRepo(REPO)
    let seen = 0
    const result = await registry.installBatch(['demo', 'bad', 'demo', 'bad', 'demo', 'bad'], {
      batchId: 'b',
      shouldCancel: () => seen > 0,
      onProgress: (progress) => {
        if (progress.state === 'progress') seen += 1
      }
    })
    expect(result.cancelled).toBe(true)
    // The workers already in flight finish; the tail of the queue never starts.
    expect(result.outcomes.length).toBeGreaterThan(0)
    expect(result.outcomes.length).toBeLessThan(6)
    expect(added).toHaveLength(result.outcomes.filter((outcome) => outcome.ok).length)
  })

  it('reports started, one event per item and a terminal done event', async () => {
    await registry.addRepo(REPO)
    const events: NovelPluginInstallProgress[] = []
    await registry.installBatch(['demo', 'bad'], {
      batchId: 'b',
      onProgress: (progress) => events.push(progress)
    })
    expect(events[0]).toMatchObject({
      batchId: 'b',
      state: 'started',
      completed: 0,
      total: 2,
      installed: 0,
      failed: 0
    })
    expect(events.filter((event) => event.state === 'progress')).toHaveLength(2)
    expect(events.at(-1)).toMatchObject({
      state: 'done',
      completed: 2,
      installed: 1,
      failed: 1
    })
  })

  it('records installed versions on disk and forgets them on uninstall', async () => {
    await registry.addRepo(REPO)
    await registry.installBatch(['demo'], { batchId: 'b' })
    expect((await registry.catalogue()).installedVersions).toEqual({ demo: '1.0.0' })
    expect((await reopen().catalogue()).installedVersions).toEqual({ demo: '1.0.0' })

    await registry.uninstall('demo')
    expect((await registry.catalogue()).installedVersions).toEqual({})
    expect((await reopen().catalogue()).installedVersions).toEqual({})
  })
})
