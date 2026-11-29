/**
 * Reading an LNReader plugin repository.
 *
 * A repo is one JSON file — the LNReader project publishes
 * `plugins/<tag>/.dist/plugins.min.json` on a branch of `LNReader/lnreader-plugins`, and any
 * fork that keeps the same shape works. Each entry names a plugin and the URL of its bundle:
 *
 *   { id, name, site, lang, version, url, iconUrl }
 *
 * Nothing here executes plugin code; this file only turns bytes into a validated list. The
 * bundle is downloaded later, when the user installs that one plugin.
 */

import type { NovelPluginManifestEntry } from '@shared/novel'

/** A manifest is a list of names and URLs; anything past this is not a plugin repo. */
const MAX_MANIFEST_BYTES = 5 * 1024 * 1024
const MAX_PLUGINS = 2_000
const FETCH_TIMEOUT_MS = 15_000

/** Plugin ids become file names, so they may not contain separators or dots-only names. */
const PLUGIN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u

/** Why a URL cannot be used as a plugin repo, or null when it can. */
export function repoUrlProblem(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    return 'That is not a URL.'
  }
  if (parsed.protocol !== 'https:') return 'The repo URL must start with https://'
  if (!parsed.pathname.toLowerCase().endsWith('.json')) {
    return 'The repo URL should point at the plugin list, a .json file.'
  }
  return null
}

/** Why a plugin id cannot be installed, or null when it can. */
export function pluginIdProblem(id: string): string | null {
  return PLUGIN_ID.test(id) ? null : 'That plugin id is not usable as a folder name.'
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function httpsOrNull(value: unknown): string | null {
  const text = readString(value)
  if (text === null) return null
  try {
    return new URL(text).protocol === 'https:' ? text : null
  } catch {
    return null
  }
}

/** One manifest entry, or null when it is not usable. */
export function parseManifestEntry(value: unknown): NovelPluginManifestEntry | null {
  if (value === null || typeof value !== 'object') return null
  const entry = value as Record<string, unknown>
  const id = readString(entry.id)
  const name = readString(entry.name)
  const url = httpsOrNull(entry.url)
  if (id === null || name === null || url === null) return null
  if (pluginIdProblem(id) !== null) return null
  return {
    id,
    name,
    site: httpsOrNull(entry.site) ?? '',
    lang: readString(entry.lang) ?? '',
    version: readString(entry.version) ?? '',
    url,
    iconUrl: httpsOrNull(entry.iconUrl)
  }
}

/**
 * Validate a manifest. Accepts the bare array LNReader publishes and an object with a `plugins`
 * key, because forks differ on that detail.
 */
export function parseManifest(input: string | unknown): NovelPluginManifestEntry[] {
  let parsed: unknown = input
  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input)
    } catch {
      throw new Error('That repo did not return JSON.')
    }
  }
  const list = Array.isArray(parsed)
    ? parsed
    : parsed !== null && typeof parsed === 'object' && Array.isArray((parsed as { plugins?: unknown }).plugins)
      ? ((parsed as { plugins: unknown[] }).plugins)
      : null
  if (list === null) throw new Error('That JSON is not a plugin list.')

  const seen = new Set<string>()
  const entries: NovelPluginManifestEntry[] = []
  for (const item of list) {
    if (entries.length >= MAX_PLUGINS) break
    const entry = parseManifestEntry(item)
    if (entry === null || seen.has(entry.id)) continue
    seen.add(entry.id)
    entries.push(entry)
  }
  if (entries.length === 0) throw new Error('That plugin list is empty.')
  return entries.sort((a, b) => a.name.localeCompare(b.name))
}

/** Download and validate one repo's plugin list. */
export async function fetchManifest(
  url: string,
  fetchImpl: typeof fetch = fetch
): Promise<NovelPluginManifestEntry[]> {
  const problem = repoUrlProblem(url)
  if (problem !== null) throw new Error(problem)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetchImpl(url.trim(), {
      signal: controller.signal,
      headers: { accept: 'application/json' }
    })
    if (!response.ok) throw new Error(`The repo answered HTTP ${response.status}.`)
    const declared = Number(response.headers.get('content-length') ?? '0')
    if (declared > MAX_MANIFEST_BYTES) throw new Error('That repo list is too large.')
    const text = await response.text()
    if (text.length > MAX_MANIFEST_BYTES) throw new Error('That repo list is too large.')
    return parseManifest(text)
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The repo took too long to answer.', { cause: error })
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}
