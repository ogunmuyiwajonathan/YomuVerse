import { describe, expect, it } from 'vitest'

import { fetchManifest, parseManifest, parseManifestEntry, pluginIdProblem, repoUrlProblem } from './manifest'

const entry = {
  id: 'allnovel',
  name: 'AllNovel',
  site: 'https://allnovel.test/',
  lang: 'English',
  version: '3.0.1',
  url: 'https://raw.test/allnovel.js',
  iconUrl: 'https://raw.test/allnovel.png'
}

describe('repoUrlProblem', () => {
  it('accepts an https link to a .json file', () => {
    expect(repoUrlProblem('https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json')).toBeNull()
  })

  it('rejects http, non-json links and junk', () => {
    expect(repoUrlProblem('http://raw.test/plugins.min.json')).toMatch(/https/)
    expect(repoUrlProblem('https://raw.test/plugins')).toMatch(/\.json/)
    expect(repoUrlProblem('not a url')).toMatch(/not a URL/)
  })
})

describe('pluginIdProblem', () => {
  it('accepts real ids', () => {
    expect(pluginIdProblem('allnovel')).toBeNull()
    expect(pluginIdProblem('author.today')).toBeNull()
    expect(pluginIdProblem('1stkissnovel')).toBeNull()
  })

  it('refuses anything that could escape a folder', () => {
    expect(pluginIdProblem('../evil')).not.toBeNull()
    expect(pluginIdProblem('a/b')).not.toBeNull()
    expect(pluginIdProblem('')).not.toBeNull()
    expect(pluginIdProblem('has space')).not.toBeNull()
  })
})

describe('parseManifestEntry', () => {
  it('keeps a complete entry', () => {
    expect(parseManifestEntry(entry)).toEqual(entry)
  })

  it('drops an entry without an https bundle url', () => {
    expect(parseManifestEntry({ ...entry, url: 'http://raw.test/allnovel.js' })).toBeNull()
    expect(parseManifestEntry({ ...entry, url: undefined })).toBeNull()
  })

  it('drops an entry with an unusable id', () => {
    expect(parseManifestEntry({ ...entry, id: '../x' })).toBeNull()
  })

  it('fills what a repo may omit', () => {
    const minimal = parseManifestEntry({ id: 'x', name: 'X', url: 'https://raw.test/x.js' })
    expect(minimal).toMatchObject({ site: '', lang: '', version: '', iconUrl: null })
  })
})

describe('parseManifest', () => {
  it('reads a bare array and sorts by name', () => {
    const list = parseManifest([{ ...entry, id: 'b', name: 'Beta' }, { ...entry, id: 'a', name: 'Alpha' }])
    expect(list.map((item) => item.name)).toEqual(['Alpha', 'Beta'])
  })

  it('reads the { plugins: [...] } shape some forks use', () => {
    expect(parseManifest({ plugins: [entry] })).toHaveLength(1)
  })

  it('drops duplicates and unusable rows', () => {
    const list = parseManifest([entry, entry, { ...entry, id: 'bad id' }, null])
    expect(list).toHaveLength(1)
  })

  it('refuses text that is not a list', () => {
    expect(() => parseManifest('{"nope":1}')).toThrow(/not a plugin list/)
    expect(() => parseManifest('{oops')).toThrow(/did not return JSON/)
    expect(() => parseManifest([])).toThrow(/empty/)
  })
})

describe('fetchManifest', () => {
  const ok = (body: string): typeof fetch =>
    (async () => new Response(body, { status: 200 })) as unknown as typeof fetch

  it('returns the validated list', async () => {
    const list = await fetchManifest('https://repo.test/list.json', ok(JSON.stringify([entry])))
    expect(list).toHaveLength(1)
  })

  it('reports a non-200 answer', async () => {
    const failing = (async () => new Response('', { status: 503 })) as unknown as typeof fetch
    await expect(fetchManifest('https://repo.test/list.json', failing)).rejects.toThrow(/HTTP 503/)
  })

  it('rejects a repo url before it fetches anything', async () => {
    const never = (async () => {
      throw new Error('should not fetch')
    }) as unknown as typeof fetch
    await expect(fetchManifest('http://repo.test/list.json', never)).rejects.toThrow(/https/)
  })
})
