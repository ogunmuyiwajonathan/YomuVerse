/**
 * Novels Sources.
 *
 * Two things live here: the plugin repos the user added (one JSON manifest each) and the sources
 * those repos offer. Installing a source is the only way a novel can come from the web — the app
 * ships no novels, covers or repos.
 *
 * The screen always shows the whole catalogue at once, so adding, installing and uninstalling all
 * return the same shape and the list can never drift from what is on disk.
 */

import { AlertCircle, Download, Plus, RefreshCw, ShieldAlert, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { toast } from '@/store/toasts'
import type { NovelPluginCatalogue, NovelPluginCatalogueEntry, NovelSource } from '@shared/novel'

const NOVEL_SOURCE_LOCAL = 'local'
/** The catalogue has hundreds of entries; the list shows a slice and asks for a narrower search. */
const VISIBLE_PLUGINS = 60

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function NovelsSourcesScreen() {
  const [sources, setSources] = useState<NovelSource[]>([])
  const [catalogue, setCatalogue] = useState<NovelPluginCatalogue | null>(null)
  const [loading, setLoading] = useState(true)
  const [repoFormOpen, setRepoFormOpen] = useState(false)
  const [repoUrl, setRepoUrl] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const refresh = useCallback(async (): Promise<void> => {
    const [sourceResult, catalogueResult] = await Promise.all([
      window.api.novelsSources(),
      window.api.novelPluginsCatalogue()
    ])
    if (sourceResult.ok) setSources([...sourceResult.data])
    else toast.error('Sources didn’t load', sourceResult.error.message)
    if (catalogueResult.ok) setCatalogue(catalogueResult.data)
    else toast.error('Plugin repos didn’t load', catalogueResult.error.message)
  }, [])

  useEffect(() => {
    let active = true
    // Load inside an async body: a synchronous setState in the effect body would cascade
    // renders (react-hooks/set-state-in-effect).
    ;(async () => {
      await refresh()
      if (active) setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [refresh])

  const addRepo = useCallback(async (): Promise<void> => {
    const url = repoUrl.trim()
    if (url === '') return
    setBusy('repo')
    try {
      const result = await window.api.novelPluginRepoAdd({ url })
      if (!result.ok) {
        toast.error('That repo wasn’t added', result.error.message)
        return
      }
      setCatalogue(result.data)
      setRepoFormOpen(false)
      setRepoUrl('')
      toast.success('Repo added', `${result.data.plugins.length.toLocaleString()} plugins available`)
    } finally {
      setBusy(null)
    }
  }, [repoUrl])

  const removeRepo = useCallback(async (url: string): Promise<void> => {
    setBusy(url)
    try {
      const result = await window.api.novelPluginRepoRemove({ url })
      if (!result.ok) {
        toast.error('That repo wasn’t removed', result.error.message)
        return
      }
      setCatalogue(result.data)
      toast.success('Repo removed')
    } finally {
      setBusy(null)
    }
  }, [])

  const refreshRepo = useCallback(async (url: string): Promise<void> => {
    setBusy(url)
    try {
      const result = await window.api.novelPluginRepoAdd({ url })
      if (!result.ok) {
        toast.error('Repo didn’t refresh', result.error.message)
        return
      }
      setCatalogue(result.data)
      toast.success('Repo refreshed')
    } finally {
      setBusy(null)
    }
  }, [])

  const setRepoEnabled = useCallback(async (url: string, enabled: boolean): Promise<void> => {
    setBusy(url)
    try {
      const result = await window.api.novelPluginRepoSetEnabled({ url, enabled })
      if (!result.ok) {
        toast.error('That repo wasn’t updated', result.error.message)
        return
      }
      setCatalogue(result.data)
      toast.success(enabled ? 'Repo enabled' : 'Repo disabled', 'Installed sources are unaffected.')
    } finally {
      setBusy(null)
    }
  }, [])

  const install = useCallback(async (plugin: NovelPluginCatalogueEntry): Promise<void> => {
    setBusy(plugin.id)
    try {
      const result = await window.api.novelPluginInstall({
        repoUrl: plugin.repo,
        pluginId: plugin.id
      })
      if (!result.ok) {
        toast.error(`“${plugin.name}” wasn’t installed`, result.error.message)
        return
      }
      setCatalogue(result.data)
      await refresh()
      toast.success(`${plugin.name} installed`, 'It is on in Browse now.')
    } finally {
      setBusy(null)
    }
  }, [refresh])

  const uninstall = useCallback(
    async (plugin: NovelPluginCatalogueEntry): Promise<void> => {
      setBusy(plugin.id)
      try {
        const result = await window.api.novelPluginUninstall({ pluginId: plugin.id })
        if (!result.ok) {
          toast.error(`“${plugin.name}” wasn’t removed`, result.error.message)
          return
        }
        setCatalogue(result.data)
        await refresh()
        toast.success(`${plugin.name} removed`)
      } finally {
        setBusy(null)
      }
    },
    [refresh]
  )

  const setSourceEnabled = useCallback(
    async (source: NovelSource, enabled: boolean): Promise<void> => {
      const result = await window.api.novelsSourceToggle({ id: source.id, enabled })
      if (!result.ok) {
        toast.error("Source wasn't updated", result.error.message)
        return
      }
      setSources((prev) => prev.map((s) => (s.id === source.id ? { ...s, enabled } : s)))
      toast.success(enabled ? `“${source.name}” enabled` : `“${source.name}” disabled`)
    },
    []
  )

  const pluginSources = sources.filter((s) => s.id !== NOVEL_SOURCE_LOCAL)
  const localSource = sources.find((s) => s.id === NOVEL_SOURCE_LOCAL)
  const repos = catalogue?.repos ?? []
  const installed = useMemo(() => new Set(catalogue?.installed ?? []), [catalogue])

  const filtered = useMemo(() => {
    const all = catalogue?.plugins ?? []
    const needle = query.trim().toLowerCase()
    if (needle === '') return all
    return all.filter(
      (plugin) =>
        plugin.name.toLowerCase().includes(needle) ||
        plugin.lang.toLowerCase().includes(needle) ||
        plugin.site.toLowerCase().includes(needle)
    )
  }, [catalogue, query])

  const available = filtered.filter((plugin) => !installed.has(plugin.id))
  const shown = available.slice(0, VISIBLE_PLUGINS)

  if (loading) {
    return (
      <div
        className="flex items-center justify-center py-24 text-sm text-text-subtle"
        data-testid="novels-sources-loading"
      >
        Loading…
      </div>
    )
  }

  return (
    <div className="pb-10" data-testid="novels-sources">
      {/* The frameless window's caption buttons float over the top-right; reserve their width so
          Add repo/Cancel never sits under the X when this pane is scrolled up. */}
      <div className="flex items-center justify-between gap-4 pr-40">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold text-text" data-testid="novels-sources-title">
            Sources
          </h2>
          <p className="mt-1 text-sm text-text-subtle">
            Add a plugin repo, then install the sources you want. Installed sources appear in
            Browse.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setRepoFormOpen((open) => !open)}
            data-testid="novels-repo-add-toggle"
            aria-expanded={repoFormOpen}
            aria-label={repoFormOpen ? 'Cancel adding a repo' : 'Add repo'}
            className="hit-target flex shrink-0 cursor-pointer items-center gap-1.5 rounded-pill border border-border px-4 text-sm font-medium text-text transition-colors hover:border-accent"
          >
            {repoFormOpen ? (
              <X aria-hidden="true" className="size-3.5" />
            ) : (
              <Plus aria-hidden="true" className="size-3.5" />
            )}
            {repoFormOpen ? 'Cancel' : 'Add repo'}
          </button>
        </div>
      </div>

      <div className="mt-6 rounded-card border border-white/5 bg-surface-raised p-4" data-testid="novels-sources-disclaimer">
        <ShieldAlert aria-hidden="true" className="mr-2 inline size-4 text-accent" />
        <span className="text-sm text-text-muted">
          The app ships no novels or covers. Sources come from the built-in LNReader plugin list
          and any repos you add yourself.
        </span>
      </div>

      {repoFormOpen ? (
        <form
          className="mt-4 flex flex-col gap-2 rounded-card border border-white/5 bg-surface-raised p-4 sm:flex-row sm:items-center"
          onSubmit={(event) => {
            event.preventDefault()
            void addRepo()
          }}
        >
          <input
            value={repoUrl}
            onChange={(event) => setRepoUrl(event.target.value)}
            placeholder="https://raw.githubusercontent.com/…/plugins.min.json"
            aria-label="Plugin repo URL"
            autoFocus
            data-testid="novels-repo-url-input"
            className="hit-target min-w-0 flex-1 rounded-md bg-bg px-3 py-2 text-sm text-text ring-1 ring-white/10 placeholder:text-text-subtle focus:outline-none focus:ring-accent/60"
          />
          <button
            type="submit"
            disabled={busy !== null || repoUrl.trim() === ''}
            data-testid="novels-repo-add-submit"
            className="hit-target shrink-0 cursor-pointer rounded-pill btn-primary px-4 text-sm font-semibold disabled:cursor-default disabled:opacity-60"
          >
            {busy === 'repo' ? 'Checking…' : 'Add repo'}
          </button>
        </form>
      ) : null}

      {repos.length > 0 ? (
        <section className="mt-6" aria-label="Plugin repos">
          <h3 className="border-b border-white/5 pb-2 text-sm font-semibold text-text">Plugin repos</h3>
          <ul className="mt-2 divide-y divide-white/5" data-testid="novels-repo-list">
            {repos.map((repo) => (
              <li
                key={repo.url}
                className="flex flex-wrap items-center justify-between gap-3 px-2 py-3"
                data-testid={`novels-repo-${hostOf(repo.url)}`}
              >
                <div className="min-w-0 flex-1 pr-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="block truncate text-sm text-text" title={repo.url}>
                      {hostOf(repo.url)}
                    </span>
                    {repo.builtin ? (
                      <span
                        className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium tracking-wide text-text-subtle uppercase"
                        data-testid="novels-repo-builtin"
                      >
                        Built in
                      </span>
                    ) : null}
                    {repo.enabled ? null : (
                      <span className="text-[11px] font-medium text-text-subtle">Disabled</span>
                    )}
                  </div>
                  <span className="text-xs text-text-subtle">
                    {repo.error === null
                      ? `${repo.pluginCount.toLocaleString()} plugins${
                          repo.fetchedAt === null ? ' · not fetched yet' : ''
                        }`
                      : `Last refresh failed: ${repo.error}`}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3 whitespace-nowrap pl-2">
                  {/* The button is only the hit target; the pill is the fixed 36×20 track inside it.
                      A knob translated inside the button itself would paint over the label beside
                      it, because the track would be exactly as wide as the knob. */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={repo.enabled}
                    aria-label={repo.enabled ? `Disable ${hostOf(repo.url)}` : `Enable ${hostOf(repo.url)}`}
                    onClick={() => void setRepoEnabled(repo.url, !repo.enabled)}
                    disabled={busy !== null}
                    className="hit-target inline-flex shrink-0 cursor-pointer items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-default disabled:opacity-50"
                    data-testid={`novels-repo-toggle-${hostOf(repo.url)}`}
                  >
                      <span
                        aria-hidden="true"
                        className={`relative block h-5 w-9 rounded-full border transition-colors ${
                          repo.enabled ? 'border-accent bg-accent/70' : 'border-white/20 bg-white/10'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-sm transition-transform ${
                            repo.enabled ? 'translate-x-4' : ''
                          }`}
                        />
                      </span>
                  </button>
                  {repo.enabled ? (
                    <button
                      type="button"
                      onClick={() => void refreshRepo(repo.url)}
                      disabled={busy !== null}
                      aria-label={`Refresh ${hostOf(repo.url)}`}
                      className="hit-target cursor-pointer rounded-md p-1.5 text-text-subtle transition-colors hover:bg-white/5 hover:text-text disabled:cursor-default disabled:opacity-50"
                      data-testid={`novels-repo-refresh-${hostOf(repo.url)}`}
                    >
                      <RefreshCw aria-hidden="true" className="size-4" />
                    </button>
                  ) : null}
                  {repo.builtin ? null : (
                    <button
                      type="button"
                      onClick={() => void removeRepo(repo.url)}
                      disabled={busy !== null}
                      aria-label="Remove repo"
                      className="hit-target cursor-pointer rounded-md p-1.5 text-text-subtle transition-colors hover:bg-white/5 hover:text-danger disabled:cursor-default disabled:opacity-50"
                      data-testid="novels-repo-remove"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {repos.length > 0 ? (
        <section className="mt-6" aria-label="Available sources">
          <div className="flex items-baseline justify-between gap-3 border-b border-white/5 pb-2">
            <h3 className="text-sm font-semibold text-text">Available sources</h3>
            <span className="text-xs text-text-subtle" data-testid="novels-plugin-count">
              {available.length.toLocaleString()} to install
            </span>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, language or site"
              aria-label="Search available sources"
              data-testid="novels-plugin-search"
              className="hit-target min-w-0 flex-1 rounded-md bg-bg px-3 py-2 text-sm text-text ring-1 ring-white/10 placeholder:text-text-subtle focus:outline-none focus:ring-accent/60"
            />
            {query !== '' ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="hit-target shrink-0 cursor-pointer rounded-md p-1.5 text-text-subtle hover:bg-white/5 hover:text-text"
                aria-label="Clear search"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : null}
          </div>

          {available.length === 0 ? (
            <p className="mt-3 text-sm text-text-subtle" data-testid="novels-plugins-none">
              {query !== ''
                ? 'No source matches that search.'
                : repos.every((repo) => !repo.enabled)
                  ? 'Every repo is disabled. Enable one above to see its sources.'
                  : repos.some((repo) => repo.enabled && repo.fetchedAt === null)
                    ? 'A repo has not been fetched yet. Press Refresh on it to load its source list.'
                    : 'Everything in these repos is installed.'}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-white/5" data-testid="novels-plugin-list">
              {shown.map((plugin) => (
                <li
                  key={plugin.id}
                  className="flex items-center justify-between gap-3 px-2 py-2.5"
                  data-testid={`novels-plugin-${plugin.id}`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-text">{plugin.name}</span>
                    <span className="text-xs text-text-subtle">
                      {[plugin.lang, hostOf(plugin.site)].filter((part) => part !== '').join(' · ')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void install(plugin)}
                    disabled={busy !== null}
                    data-testid={`novels-plugin-install-${plugin.id}`}
                    className="hit-target flex shrink-0 cursor-pointer items-center gap-1.5 rounded-pill border border-border px-3 text-xs font-medium text-text transition-colors hover:border-accent disabled:cursor-default disabled:opacity-60"
                  >
                    {busy === plugin.id ? (
                      <RefreshCw aria-hidden="true" className="size-3 animate-spin" />
                    ) : (
                      <Download aria-hidden="true" className="size-3" />
                    )}
                    {busy === plugin.id ? 'Installing…' : 'Install'}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {available.length > shown.length ? (
            <p className="mt-2 px-2 text-xs text-text-subtle">
              Showing {shown.length} of {available.length.toLocaleString()} — refine the search to
              see the rest.
            </p>
          ) : null}
        </section>
      ) : (
        <div
          className="mt-6 flex items-start gap-2 rounded-card border border-white/5 bg-surface-raised px-4 py-3"
          data-testid="novels-sources-no-repos"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-subtle" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-text-muted">
              Plugin repos didn’t load, so their lists are unavailable right now.
            </p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="hit-target mt-1 cursor-pointer rounded-md px-2 text-xs font-medium text-accent hover:bg-white/5"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      <section className="mt-8" aria-label="Installed sources">
        <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
          <h3 className="text-sm font-semibold text-text">Installed sources</h3>
        </div>
        <ul className="mt-2 divide-y divide-white/5" data-testid="novels-sources-list">
          {localSource ? (
            <li
              key="local"
              className="group flex items-center justify-between px-2 py-3 transition-colors hover:bg-white/5"
            >
              <div className="min-w-0 flex-1 pr-3">
                <span className="block truncate text-sm text-text">{localSource.name}</span>
                <span className="text-xs text-text-subtle">Built-in import source</span>
              </div>
              {/* Same three-slot cluster as the plugin rows below — switch, status, action slot — so
                  every row's switch sits in one column. Local cannot be switched off, so its switch is
                  shown checked and disabled and the status says why. */}
              <div className="flex shrink-0 items-center gap-3 whitespace-nowrap">
                <button
                  type="button"
                  role="switch"
                  aria-checked={true}
                  disabled
                  aria-label={`${localSource.name} is always enabled`}
                  title="Always on"
                  data-testid="novels-sources-toggle-local"
                  className="hit-target inline-flex shrink-0 items-center rounded-full disabled:cursor-default disabled:opacity-60"
                >
                  <span
                    aria-hidden="true"
                    className="relative block h-5 w-9 rounded-full border border-accent bg-accent/70"
                  >
                    <span className="absolute top-0.5 left-0.5 size-4 translate-x-4 rounded-full bg-white shadow-sm" />
                  </span>
                </button>
                <span
                  className="w-16 text-right text-xs font-medium text-text-muted"
                  data-testid="novels-sources-local-fixed"
                >
                  Always on
                </span>
                <span aria-hidden="true" className="w-[22px]" />
              </div>
            </li>
          ) : null}

          {pluginSources.length === 0 ? (
            <li className="px-2 py-4 text-center text-sm text-text-subtle">
              No plugin sources installed yet.
            </li>
          ) : (
            pluginSources.map((source) => {
              const entry = catalogue?.plugins.find((plugin) => plugin.id === source.id)
              return (
                <li
                  key={source.id}
                  className="group flex items-center justify-between px-2 py-3 transition-colors hover:bg-white/5"
                  data-testid={`novels-sources-source-${source.id}`}
                >
                  <div className="min-w-0 flex-1 pr-3">
                    <span className="block truncate text-sm text-text">{source.name}</span>
                    <span className="text-xs text-text-subtle">
                      {entry ? [entry.lang, hostOf(entry.site)].filter((p) => p !== '').join(' · ') : 'Plugin source'}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 whitespace-nowrap">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={source.enabled}
                      onClick={() => void setSourceEnabled(source, !source.enabled)}
                      disabled={busy !== null}
                      className="hit-target inline-flex shrink-0 cursor-pointer items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-default disabled:opacity-50"
                      data-testid={`novels-sources-toggle-${source.id}`}
                      aria-label={source.enabled ? `Disable ${source.name}` : `Enable ${source.name}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`relative block h-5 w-9 rounded-full border transition-colors ${
                          source.enabled ? 'border-accent bg-accent/70' : 'border-white/20 bg-white/10'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-sm transition-transform ${
                            source.enabled ? 'translate-x-4' : ''
                          }`}
                          data-testid={`novels-sources-toggle-knob-${source.id}`}
                        />
                      </span>
                    </button>
                    <span
                      className={`w-16 text-right text-xs font-medium ${source.enabled ? 'text-accent' : 'text-text-muted'}`}
                    >
                      {source.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                    {entry ? (
                      <button
                        type="button"
                        onClick={() => void uninstall(entry)}
                        disabled={busy !== null}
                        aria-label={`Uninstall ${source.name}`}
                        data-testid={`novels-plugin-uninstall-${source.id}`}
                        className="cursor-pointer rounded-md p-1 text-text-subtle transition-colors hover:bg-white/5 hover:text-danger disabled:cursor-default disabled:opacity-50"
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      </button>
                    ) : (
                      <span aria-hidden="true" className="w-[22px]" />
                    )}
                  </div>
                </li>
              )
            })
          )}
        </ul>
      </section>
    </div>
  )
}
