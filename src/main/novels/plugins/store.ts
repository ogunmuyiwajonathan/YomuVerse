/**
 * Where plugin state lives on disk.
 *
 * Everything sits under `<novelsDir>/plugins/`:
 *
 *   repos.json            the repos the user added, in the order they added them
 *   manifests/<hash>.json the last successful list for each repo, so Sources works offline
 *   code/<id>.js          the installed bundle, one file per plugin
 *   versions.json         the manifest version each installed plugin was installed at
 *   storage/<id>.json     the key/value bag a plugin keeps between calls
 *
 * Writes are atomic (temp file then rename) so a crash mid-write cannot leave a half plugin that
 * fails to compile forever. Nothing outside this folder is touched.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'

import type { NovelPluginManifestEntry } from '@shared/novel'

import { pluginIdProblem } from './manifest'

/** The one repo the app always offers. It can be disabled, but never removed. */
export const BUILTIN_NOVEL_REPO_URL =
  'https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json'

export interface StoredRepo {
  readonly url: string
  readonly addedAt: number
  /** Absent means enabled, so old repos.json files keep working. */
  readonly enabled?: boolean
}

export interface CachedManifest {
  readonly url: string
  readonly fetchedAt: number
  readonly entries: readonly NovelPluginManifestEntry[]
}

interface ReposFile {
  readonly version: 1
  readonly repos: readonly StoredRepo[]
}

interface VersionsFile {
  readonly version: 1
  readonly versions: Record<string, string>
}

export interface PluginStore {
  readRepos(): Promise<StoredRepo[]>
  writeRepos(repos: readonly StoredRepo[]): Promise<void>
  readManifest(url: string): Promise<CachedManifest | null>
  writeManifest(manifest: CachedManifest): Promise<void>
  removeManifest(url: string): Promise<void>
  listManifests(): Promise<CachedManifest[]>
  writeCode(id: string, source: string): Promise<void>
  readCode(id: string): Promise<string | null>
  hasCode(id: string): Promise<boolean>
  removeCode(id: string): Promise<void>
  /** Installed versions, keyed by plugin id. A missing file is an empty map. */
  readVersions(): Promise<Record<string, string>>
  writeVersions(versions: Record<string, string>): Promise<void>
  readStorage(id: string): Promise<Record<string, unknown>>
  writeStorage(id: string, data: Record<string, unknown>): Promise<void>
  removeStorage(id: string): Promise<void>
  /** Chapter HTML a plugin already fetched, keyed by the plugin's own chapter path. */
  readChapterHtml(id: string, chapterPath: string): Promise<string | null>
  writeChapterHtml(id: string, chapterPath: string, html: string): Promise<void>
  /** Drop one cached chapter file; a missing file is not an error. */
  removeChapterHtml(id: string, chapterPath: string): Promise<void>
}

async function writeAtomic(path: string, contents: string): Promise<void> {
  const temporary = `${path}.tmp`
  await writeFile(temporary, contents, 'utf8')
  await rename(temporary, path)
}

function hashOf(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 32)
}

function parseJson<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}

export function createPluginStore(novelsDir: string): PluginStore {
  const root = join(novelsDir, 'plugins')
  const reposFile = join(root, 'repos.json')
  const manifestsDir = join(root, 'manifests')
  const codeDir = join(root, 'code')
  const versionsFile = join(root, 'versions.json')
  const storageDir = join(root, 'storage')
  const chaptersDir = join(root, 'chapters')

  /** Refuse to build a path from an id that could escape the plugins folder. */
  function safePath(dir: string, id: string, extension: string): string {
    if (pluginIdProblem(id) !== null) throw new Error(`Refusing unsafe plugin id "${id}"`)
    const full = resolve(dir, `${id}${extension}`)
    if (!full.startsWith(resolve(dir) + sep)) throw new Error(`Refusing unsafe plugin id "${id}"`)
    return full
  }

  async function readCodeFile(id: string): Promise<string | null> {
    return readFile(safePath(codeDir, id, '.js'), 'utf8').catch(() => null)
  }

  /**
   * One file per chapter, named by a hash of the plugin's own chapter path (a URL, usually).
   * The plugin id decides the folder, so two sources with colliding paths never share a file.
   */
  function chapterFile(id: string, chapterPath: string): string {
    if (pluginIdProblem(id) !== null) throw new Error(`Refusing unsafe plugin id "${id}"`)
    const dir = resolve(chaptersDir, id)
    const name = createHash('sha256').update(chapterPath).digest('hex').slice(0, 40)
    const full = resolve(dir, `${name}.html`)
    if (!full.startsWith(dir + sep)) throw new Error(`Refusing unsafe plugin id "${id}"`)
    return full
  }

  return {
    async readRepos(): Promise<StoredRepo[]> {
      const text = await readFile(reposFile, 'utf8').catch(() => null)
      const parsed = text === null ? null : parseJson<ReposFile>(text)
      const stored: StoredRepo[] = parsed !== null && Array.isArray(parsed.repos)
        ? parsed.repos
            .filter(
              (repo) => typeof repo?.url === 'string' && typeof repo?.addedAt === 'number'
            )
            .map((repo) => ({ ...repo, enabled: repo.enabled ?? true }))
        : []
      // The built-in list is always present, even on a fresh install or after a hand-edited
      // repos.json. Its disabled state, if any, is still read back from disk.
      if (!stored.some((repo) => repo.url === BUILTIN_NOVEL_REPO_URL)) {
        return [{ url: BUILTIN_NOVEL_REPO_URL, addedAt: 0, enabled: true }, ...stored]
      }
      return stored
    },

    async writeRepos(repos): Promise<void> {
      await mkdir(root, { recursive: true })
      const file: ReposFile = { version: 1, repos }
      await writeAtomic(reposFile, JSON.stringify(file, null, 2))
    },

    async readManifest(url): Promise<CachedManifest | null> {
      const text = await readFile(join(manifestsDir, `${hashOf(url)}.json`), 'utf8').catch(() => null)
      if (text === null) return null
      const parsed = parseJson<CachedManifest>(text)
      if (parsed === null || !Array.isArray(parsed.entries)) return null
      return parsed
    },

    async writeManifest(manifest): Promise<void> {
      await mkdir(manifestsDir, { recursive: true })
      await writeAtomic(
        join(manifestsDir, `${hashOf(manifest.url)}.json`),
        JSON.stringify(manifest, null, 2)
      )
    },

    async removeManifest(url: string): Promise<void> {
      await rm(join(manifestsDir, `${hashOf(url)}.json`), { force: true })
    },

    async listManifests(): Promise<CachedManifest[]> {      const names = await readdir(manifestsDir).catch(() => [] as string[])
      const manifests: CachedManifest[] = []
      for (const name of names) {
        if (!name.endsWith('.json')) continue
        const text = await readFile(join(manifestsDir, name), 'utf8').catch(() => null)
        if (text === null) continue
        const parsed = parseJson<CachedManifest>(text)
        if (parsed !== null && Array.isArray(parsed.entries)) manifests.push(parsed)
      }
      return manifests
    },

    async writeCode(id, source): Promise<void> {
      await mkdir(codeDir, { recursive: true })
      await writeAtomic(safePath(codeDir, id, '.js'), source)
    },

    async readCode(id): Promise<string | null> {
      return readCodeFile(id)
    },

    async hasCode(id): Promise<boolean> {
      return (await readCodeFile(id)) !== null
    },

    async removeCode(id): Promise<void> {
      await rm(safePath(codeDir, id, '.js'), { force: true })
    },

    async readVersions(): Promise<Record<string, string>> {
      const text = await readFile(versionsFile, 'utf8').catch(() => null)
      const parsed = text === null ? null : parseJson<VersionsFile>(text)
      if (parsed === null || parsed.versions === null || typeof parsed.versions !== 'object') {
        return {}
      }
      const versions: Record<string, string> = {}
      for (const [id, version] of Object.entries(parsed.versions)) {
        if (typeof version === 'string' && version !== '') versions[id] = version
      }
      return versions
    },

    async writeVersions(versions): Promise<void> {
      await mkdir(root, { recursive: true })
      const file: VersionsFile = { version: 1, versions }
      await writeAtomic(versionsFile, JSON.stringify(file, null, 2))
    },

    async readStorage(id): Promise<Record<string, unknown>> {
      const text = await readFile(safePath(storageDir, id, '.json'), 'utf8').catch(() => null)
      if (text === null) return {}
      const parsed = parseJson<Record<string, unknown>>(text)
      return parsed !== null && typeof parsed === 'object' ? parsed : {}
    },

    async writeStorage(id, data): Promise<void> {
      await mkdir(storageDir, { recursive: true })
      await writeAtomic(safePath(storageDir, id, '.json'), JSON.stringify(data))
    },

    async removeStorage(id): Promise<void> {
      await rm(safePath(storageDir, id, '.json'), { force: true })
    },

    async readChapterHtml(id, chapterPath): Promise<string | null> {
      return readFile(chapterFile(id, chapterPath), 'utf8').catch(() => null)
    },

    async writeChapterHtml(id, chapterPath, html): Promise<void> {
      const file = chapterFile(id, chapterPath)
      await mkdir(dirname(file), { recursive: true })
      await writeAtomic(file, html)
    },

    async removeChapterHtml(id, chapterPath): Promise<void> {
      await rm(chapterFile(id, chapterPath), { force: true })
    }
  }
}
