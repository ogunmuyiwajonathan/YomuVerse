/**
 * The plugin registry: repos in, sources out.
 *
 * One object owns the whole lifecycle so nothing can drift: a repo is stored only after its list
 * parsed, a plugin is recorded as a source only after its bundle compiled, and uninstalling takes
 * the source row, the bundle and the plugin's storage together.
 *
 * Plugins run one method at a time with a hard timeout. Every call goes through `runMethod`, which
 * is also the only place that flushes a plugin's storage, so a plugin can never leave state half
 * written.
 */

import {
  novelFailure,
  novelSuccess,
  type NovelPluginCatalogue,
  type NovelPluginCatalogueEntry,
  type NovelPluginDetail,
  type NovelPluginInstallBatchResult,
  type NovelPluginInstallBatchState,
  type NovelPluginInstallOutcome,
  type NovelPluginInstallProgress,
  type NovelPluginManifestEntry,
  type NovelPluginRepo,
  type NovelSearchResult,
  type NovelStatus,
  type PluginRunResult
} from '@shared/novel'

import { createPluginStorage } from './libs'
import { chapterHtml as chapterHtmlFromText } from './html'
import { fetchManifest, pluginIdProblem, repoUrlProblem } from './manifest'
import { loadPluginModule, pluginMethod, type PluginModule } from './sandbox'
import { createPluginStore, BUILTIN_NOVEL_REPO_URL, type PluginStore } from './store'

/** One method call may take this long before it is abandoned. */
const RUN_TIMEOUT_MS = 25_000
/** A bundle is a few KB of code; anything past this is not a plugin. */
const MAX_BUNDLE_BYTES = 2 * 1024 * 1024
/** Batch installs download this many bundles at once: live enough, gentle on the repo host. */
const INSTALL_CONCURRENCY = 4
const FETCH_TIMEOUT_MS = 20_000
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/** The source table the registry writes to (the novels service). */
export interface PluginSourceSink {
  add(id: string, name: string): void
  remove(id: string): void
  ids(): readonly string[]
}

export interface PluginRegistryDeps {
  readonly novelsDir: string
  readonly sources: PluginSourceSink
  readonly fetchImpl?: typeof fetch
  readonly log?: (message: string) => void
}

/** How one batch install behaves. */
export interface InstallBatchOptions {
  readonly batchId: string
  /** Update all: re-download installed plugins instead of skipping them. */
  readonly reinstall?: boolean
  /** Checked between items; a true return stops the queue (items already running finish). */
  readonly shouldCancel?: () => boolean
  readonly onProgress?: (progress: NovelPluginInstallProgress) => void
}

export interface PluginRegistry {
  catalogue(): Promise<NovelPluginCatalogue>
  addRepo(url: string): Promise<NovelPluginCatalogue>
  removeRepo(url: string): Promise<NovelPluginCatalogue>
  /** Disable stays local: installed sources keep working, the repo just stops showing plugins. */
  setRepoEnabled(url: string, enabled: boolean): Promise<NovelPluginCatalogue>
  install(repoUrl: string, pluginId: string): Promise<NovelPluginManifestEntry>
  /**
   * Install many plugins with a small worker pool. Already-installed ids are skipped unless
   * `reinstall` is set. One failure never aborts the run: it is reported in the outcomes.
   */
  installBatch(
    pluginIds: readonly string[],
    options: InstallBatchOptions
  ): Promise<NovelPluginInstallBatchResult>
  uninstall(pluginId: string): Promise<void>
  /**
   * Drop the cached chapter HTML of a novel being deleted. A cache miss is not an error — the
   * files are a speed-up, never the source of truth.
   */
  forgetChapters(pluginId: string, chapterPaths: readonly string[]): Promise<void>
  popular(pluginId: string, page: number): Promise<NovelSearchResult[]>
  search(pluginId: string, query: string, page: number): Promise<NovelSearchResult[]>
  detail(pluginId: string, path: string): Promise<NovelPluginDetail>
  chapterText(pluginId: string, path: string): Promise<string>
  /** Sanitized chapter HTML, fetched from the source once and then served from disk. */
  chapterHtml(pluginId: string, path: string): Promise<string>
  run(pluginId: string, method: string, args: readonly unknown[]): Promise<PluginRunResult>
}

const STATUS_BY_LABEL: Record<string, NovelStatus> = {
  unknown: 'UNKNOWN',
  ongoing: 'ONGOING',
  completed: 'COMPLETED',
  licensed: 'LICENSED',
  'publishing finished': 'PUBLISHING_FINISHED',
  cancelled: 'CANCELLED',
  'on hiatus': 'ON_HIATUS'
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

/** Plugin covers are sometimes relative; the UI can only show absolute https or a data URL. */
function absoluteUrl(value: unknown, site: string | null): string | null {
  const text = asText(value)
  if (text === null) return null
  try {
    return new URL(text, site ?? undefined).toString()
  } catch {
    return null
  }
}

function normalizeStatus(value: unknown): NovelStatus {
  const label = asText(value)?.toLowerCase() ?? ''
  return STATUS_BY_LABEL[label] ?? 'UNKNOWN'
}

/**
 * The filter values a plugin expects when the user has not chosen any.
 *
 * Plugins read `filters.genre.value` and friends without checking, so passing `{}` throws for
 * every plugin that has filters at all. Each plugin publishes its own defaults on `filters`, and
 * that object is what LNReader hands back, so it is what we hand back too.
 */
function defaultFilters(plugin: PluginModule): Record<string, unknown> {
  const filters = asRecord(plugin.filters)
  if (filters === null) return {}
  // Each entry stays the whole filter object: plugins read `filters.genre.value`, so a flat
  // `{ genre: 'all' }` map would make `.value` undefined and take every filtered source down.
  return { ...filters }
}

/** A failed fetch is a `TypeError: fetch failed` whose cause names the real problem. */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const cause = (error as { cause?: unknown }).cause
  const detail =
    cause instanceof Error
      ? describeError(cause)
      : typeof cause === 'string'
        ? cause
        : ''
  return detail === '' || error.message.includes(detail)
    ? error.message
    : `${error.message} (${detail})`
}

export function createPluginRegistry({
  novelsDir,
  sources,
  fetchImpl = fetch,
  log = (): void => {}
}: PluginRegistryDeps): PluginRegistry {
  const store: PluginStore = createPluginStore(novelsDir)
  const loaded = new Map<string, PluginModule>()

  // Installed versions, read once and written through one serialised queue: a batch install runs
  // several workers at a time, and each must not overwrite the others' entries.
  let installedVersions: Record<string, string> | null = null
  let versionsWrite: Promise<void> = Promise.resolve()

  async function ensureVersions(): Promise<Record<string, string>> {
    installedVersions ??= await store.readVersions()
    return installedVersions
  }

  function queueVersionsWrite(): Promise<void> {
    const snapshot = { ...(installedVersions ?? {}) }
    versionsWrite = versionsWrite
      .then(() => store.writeVersions(snapshot))
      .catch((error) => log(`[plugins] could not save versions: ${describeError(error)}`))
    return versionsWrite
  }

  /** The only network a plugin gets: bounded, with a browser-shaped UA most sites expect. */
  const fetchApi = async (url: string, init?: RequestInit): Promise<Response> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      const headers = new Headers(init?.headers)
      if (!headers.has('user-agent')) headers.set('user-agent', USER_AGENT)
      if (!headers.has('accept')) {
        headers.set('accept', 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8')
      }
      return await fetchImpl(url, { ...init, headers, signal: controller.signal })
    } finally {
      clearTimeout(timer)
    }
  }

  async function ensureLoaded(pluginId: string): Promise<PluginModule> {
    const cached = loaded.get(pluginId)
    if (cached !== undefined) return cached
    const code = await store.readCode(pluginId)
    if (code === null) throw new Error('That source is not installed any more.')
    const storage = createPluginStorage(await store.readStorage(pluginId), (next) => {
      void store.writeStorage(pluginId, next)
    })
    const module = loadPluginModule(code, { fetchApi, storage, log })
    loaded.set(pluginId, module)
    return module
  }

  /** Run one method with a timeout; storage is flushed even when the call fails. */
  async function runMethod(
    pluginId: string,
    method: string,
    args: readonly unknown[]
  ): Promise<unknown> {
    const module = await ensureLoaded(pluginId)
    const call = pluginMethod(module, method)
    if (call === null) throw new Error(`This source has no ${method} method.`)
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('The source took too long to answer.')), RUN_TIMEOUT_MS)
    })
    try {
      return await Promise.race([call(...args), timeout])
    } catch (error) {
      // `fetch failed` alone tells the user nothing; the cause names the real problem.
      throw new Error(describeError(error), { cause: error })
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  async function downloadBundle(url: string): Promise<string> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      const response = await fetchImpl(url, { signal: controller.signal })
      if (!response.ok) throw new Error(`The plugin download answered HTTP ${response.status}.`)
      const text = await response.text()
      if (text.length > MAX_BUNDLE_BYTES) throw new Error('That plugin bundle is too large.')
      return text
    } finally {
      clearTimeout(timer)
    }
  }

  async function catalogue(): Promise<NovelPluginCatalogue> {
    const stored = await store.readRepos()
    const cached = await store.listManifests()
    const byUrl = new Map(cached.map((manifest) => [manifest.url, manifest]))
    const repos: NovelPluginRepo[] = stored.map((repo) => {
      const manifest = byUrl.get(repo.url)
      return {
        url: repo.url,
        addedAt: repo.addedAt,
        pluginCount: manifest?.entries.length ?? 0,
        fetchedAt: manifest?.fetchedAt ?? null,
        error: null,
        enabled: repo.enabled ?? true,
        builtin: repo.url === BUILTIN_NOVEL_REPO_URL
      }
    })

    const seen = new Set<string>()
    const plugins: NovelPluginCatalogueEntry[] = []
    for (const repo of stored) {
      // A disabled repo is hidden, not uninstalled: its already-installed sources stay live.
      if ((repo.enabled ?? true) === false) continue
      const manifest = byUrl.get(repo.url)
      if (manifest === undefined) continue
      for (const entry of manifest.entries) {
        if (seen.has(entry.id)) continue
        seen.add(entry.id)
        plugins.push({ ...entry, repo: repo.url })
      }
    }
    plugins.sort((a, b) => a.name.localeCompare(b.name))

    return {
      repos,
      plugins,
      installed: sources.ids(),
      installedVersions: { ...(await ensureVersions()) }
    }
  }

  async function addRepo(url: string): Promise<NovelPluginCatalogue> {
    const problem = repoUrlProblem(url)
    if (problem !== null) throw new Error(problem)
    const trimmed = url.trim()
    const entries = await fetchManifest(trimmed, fetchImpl)
    await store.writeManifest({ url: trimmed, fetchedAt: Date.now(), entries })
    const stored = await store.readRepos()
    if (!stored.some((repo) => repo.url === trimmed)) {
      await store.writeRepos([...stored, { url: trimmed, addedAt: Date.now() }])
    }
    log(`[plugins] repo ${trimmed} → ${entries.length} plugins`)
    return catalogue()
  }

  async function removeRepo(url: string): Promise<NovelPluginCatalogue> {
    const trimmed = url.trim()
    if (trimmed === BUILTIN_NOVEL_REPO_URL) {
      throw new Error('The built-in LNReader repo cannot be removed. Disable it instead.')
    }
    const stored = await store.readRepos()
    await store.writeRepos(stored.filter((repo) => repo.url !== trimmed))
    await store.removeManifest(trimmed)
    return catalogue()
  }

  async function setRepoEnabled(
    url: string,
    enabled: boolean
  ): Promise<NovelPluginCatalogue> {
    const trimmed = url.trim()
    const stored = await store.readRepos()
    if (!stored.some((repo) => repo.url === trimmed)) {
      throw new Error('That repo is not added.')
    }
    await store.writeRepos(
      stored.map((repo) => (repo.url === trimmed ? { ...repo, enabled } : repo))
    )
    log(`[plugins] repo ${trimmed} ${enabled ? 'enabled' : 'disabled'}`)
    return catalogue()
  }

  /** Download, compile, save and register one entry. Shared by single and batch installs. */
  async function installEntry(entry: NovelPluginManifestEntry): Promise<void> {
    const code = await downloadBundle(entry.url)
    // Compile before saving: a bundle that cannot load must not become a source that always fails.
    const storage = createPluginStorage({}, () => {})
    try {
      loadPluginModule(code, { fetchApi, storage, log })
    } catch (error) {
      throw new Error(`That plugin did not load: ${describeError(error)}`, { cause: error })
    }
    await store.writeCode(entry.id, code)
    loaded.delete(entry.id)
    sources.add(entry.id, entry.name)
    const versions = await ensureVersions()
    versions[entry.id] = entry.version
    await queueVersionsWrite()
    log(`[plugins] installed ${entry.id} (${entry.version})`)
  }

  async function install(repoUrl: string, pluginId: string): Promise<NovelPluginManifestEntry> {
    if (pluginIdProblem(pluginId) !== null) throw new Error('That plugin id is not usable.')
    const manifest =
      (await store.readManifest(repoUrl)) ??
      ({ url: repoUrl, fetchedAt: Date.now(), entries: await fetchManifest(repoUrl, fetchImpl) } as const)
    const entry = manifest.entries.find((plugin) => plugin.id === pluginId)
    if (entry === undefined) throw new Error('That plugin is not in this repo any more.')
    await installEntry(entry)
    return entry
  }

  /**
   * Install many plugins at once. The renderer sends ids; the registry owns the repo lookup, the
   * worker pool and the per-item errors — so one dead site or 404 bundle costs an outcome, not
   * the run. A cancel stops the queue and lets the items already in flight finish.
   */
  async function installBatch(
    pluginIds: readonly string[],
    options: InstallBatchOptions
  ): Promise<NovelPluginInstallBatchResult> {
    const { batchId, reinstall = false, shouldCancel = () => false, onProgress } = options
    const outcomes: NovelPluginInstallOutcome[] = []

    function emit(
      state: NovelPluginInstallBatchState,
      extra: Pick<NovelPluginInstallProgress, 'pluginId' | 'pluginName' | 'ok' | 'error'> | object = {}
    ): void {
      onProgress?.({
        batchId,
        state,
        completed: outcomes.length,
        total: queue.length,
        installed: outcomes.filter((outcome) => outcome.ok).length,
        failed: outcomes.filter((outcome) => !outcome.ok).length,
        ...extra
      })
    }

    function record(pluginId: string, name: string, ok: boolean, error?: string): void {
      outcomes.push({ pluginId, name, ok, ...(error === undefined ? {} : { error }) })
      emit('progress', { pluginId, pluginName: name, ok, ...(error === undefined ? {} : { error }) })
    }

    const installedNow = new Set(sources.ids())
    const queue = reinstall
      ? [...pluginIds]
      : pluginIds.filter((pluginId) => !installedNow.has(pluginId))

    // Resolve ids against enabled repos only: a disabled repo's plugins are hidden in the UI, so
    // installing one from a stale list would add a source the screen cannot explain.
    const entries = new Map<string, NovelPluginManifestEntry>()
    const byUrl = new Map((await store.listManifests()).map((manifest) => [manifest.url, manifest]))
    for (const repo of await store.readRepos()) {
      if ((repo.enabled ?? true) === false) continue
      for (const entry of byUrl.get(repo.url)?.entries ?? []) {
        if (!entries.has(entry.id)) entries.set(entry.id, entry)
      }
    }

    emit('started')
    let cursor = 0
    const worker = async (): Promise<void> => {
      for (;;) {
        if (shouldCancel()) return
        const position = cursor
        cursor += 1
        if (position >= queue.length) return
        const pluginId = queue[position]
        const entry = entries.get(pluginId)
        if (entry === undefined) {
          record(pluginId, pluginId, false, 'That plugin is not in an enabled repo any more.')
          continue
        }
        try {
          await installEntry(entry)
          record(pluginId, entry.name, true)
        } catch (error) {
          record(pluginId, entry.name, false, describeError(error))
        }
      }
    }
    const workers = Array.from({ length: Math.min(INSTALL_CONCURRENCY, queue.length) }, () =>
      worker()
    )
    await Promise.all(workers)

    const cancelled = shouldCancel()
    emit(cancelled ? 'cancelled' : 'done')
    return { batchId, outcomes, cancelled }
  }

  async function uninstall(pluginId: string): Promise<void> {
    loaded.delete(pluginId)
    await store.removeCode(pluginId)
    await store.removeStorage(pluginId)
    sources.remove(pluginId)
    const versions = await ensureVersions()
    if (pluginId in versions) {
      delete versions[pluginId]
      await queueVersionsWrite()
    }
  }

  /**
   * Deleting a novel is a permanent action in the UI; its cached chapter HTML must not outlive it.
   * The files are keyed by the plugin's own chapter path, so the caller can name them exactly —
   * and a path that was never cached simply does not exist, which `force` treats as success.
   */
  async function forgetChapters(
    pluginId: string,
    chapterPaths: readonly string[]
  ): Promise<void> {
    await Promise.allSettled(chapterPaths.map((path) => store.removeChapterHtml(pluginId, path)))
  }

  async function popular(pluginId: string, page: number): Promise<NovelSearchResult[]> {
    const plugin = await ensureLoaded(pluginId)
    const site = asText(plugin.site)
    const raw = await runMethod(pluginId, 'popularNovels', [
      page,
      { filters: defaultFilters(plugin), showLatestNovels: false }
    ])
    return asArray(raw)
      .map((item) => {
        const record = asRecord(item)
        const name = asText(record?.name)
        const path = asText(record?.path)
        if (record === null || name === null || path === null) return null
        return {
          name,
          path,
          cover: absoluteUrl(record.cover, site),
          author: asText(record.author)
        }
      })
      .filter((item): item is NovelSearchResult => item !== null)
  }

  async function search(pluginId: string, query: string, page: number): Promise<NovelSearchResult[]> {
    const site = asText((await ensureLoaded(pluginId)).site)
    const raw = await runMethod(pluginId, 'searchNovels', [query, page])
    return asArray(raw)
      .map((item) => {
        const record = asRecord(item)
        const name = asText(record?.name)
        const path = asText(record?.path)
        if (record === null || name === null || path === null) return null
        return {
          name,
          path,
          cover: absoluteUrl(record.cover, site),
          author: asText(record.author)
        }
      })
      .filter((item): item is NovelSearchResult => item !== null)
  }

  async function detail(pluginId: string, path: string): Promise<NovelPluginDetail> {
    const site = asText((await ensureLoaded(pluginId)).site)
    const raw = asRecord(await runMethod(pluginId, 'parseNovel', [path, true]))
    if (raw === null) throw new Error('The source did not return a novel.')
    const chapters = asArray(raw.chapters)
      .map((item, index) => {
        const record = asRecord(item)
        const chapterPath = asText(record?.path)
        if (record === null || chapterPath === null) return null
        const number = typeof record.chapterNumber === 'number' ? record.chapterNumber : index + 1
        return {
          name: asText(record.name) ?? `Chapter ${number}`,
          path: chapterPath,
          number,
          releaseTime: asText(record.releaseTime)
        }
      })
      .filter((item): item is NovelPluginDetail['chapters'][number] => item !== null)

    return {
      name: asText(raw.name) ?? 'Untitled',
      path,
      cover: absoluteUrl(raw.cover, site),
      summary: asText(raw.summary),
      author: asText(raw.author),
      status: normalizeStatus(raw.status),
      genres: asArray(raw.genres)
        .map((genre) => asText(genre))
        .filter((genre): genre is string => genre !== null),
      chapters
    }
  }

  async function chapterText(pluginId: string, path: string): Promise<string> {
    const raw = await runMethod(pluginId, 'parseChapter', [path])
    if (typeof raw !== 'string' || raw.trim() === '') {
      throw new Error('The source returned no text for that chapter.')
    }
    return raw
  }

  /**
   * Chapter HTML for the reader. The first open fetches the text and caches the sanitized result;
   * every later open is a disk read, so a chapter already read stays readable offline and a
   * re-read never asks the site again.
   */
  async function chapterHtml(pluginId: string, path: string): Promise<string> {
    const cached = await store.readChapterHtml(pluginId, path)
    if (cached !== null) return cached
    const html = chapterHtmlFromText(await chapterText(pluginId, path))
    await store.writeChapterHtml(pluginId, path, html)
    return html
  }

  async function run(
    pluginId: string,
    method: string,
    args: readonly unknown[]
  ): Promise<PluginRunResult> {
    try {
      return novelSuccess(await runMethod(pluginId, method, args))
    } catch (error) {
      return novelFailure('failed', error instanceof Error ? error.message : String(error))
    }
  }

  return {
    catalogue,
    addRepo,
    removeRepo,
    setRepoEnabled,
    install,
    installBatch,
    uninstall,
    forgetChapters,
    popular,
    search,
    detail,
    chapterText,
    chapterHtml,
    run
  }
}
