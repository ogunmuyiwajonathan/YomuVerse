import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import type { ExtensionAction, ExtensionSummary, ExtensionsView, RepoSummary } from '@shared/extensions'
import { repoUrlProblem } from '@shared/setup'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { TopBar } from '@/components/TopBar'
import { toast } from '@/store/toasts'

/**
 * Stage 2: the catalogue and the repo list (FR-EXT-01..04).
 *
 * Two owners meet here: the engine decides what is installed, `settings.json` remembers the
 * repos the owner chose. Every action answers with a fresh `ExtensionsView`, so the screen
 * never guesses what the engine did. The repo list is editable after setup; removing one warns
 * first because the engine deletes that store's extensions with it (D-57).
 */
export function ExtensionsScreen() {
  const api = window.api
  const queryClient = useQueryClient()

  const [url, setUrl] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmUninstall, setConfirmUninstall] = useState<ExtensionSummary | null>(null)
  const [confirmRepo, setConfirmRepo] = useState<RepoSummary | null>(null)
  const [filter, setFilter] = useState('')
  const [syncing, setSyncing] = useState(false)

  const catalogue = useQuery<ExtensionsView>({
    queryKey: ['extensions'],
    queryFn: () => api.extensionsList(),
    retry: false
  })

  const view = catalogue.data
  const installed = useMemo(
    () => (view?.extensions ?? []).filter((extension) => extension.isInstalled),
    [view]
  )
  const updates = useMemo(() => installed.filter((extension) => extension.hasUpdate).length, [installed])

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    const rows = [...(view?.extensions ?? [])]
    if (needle !== '') {
      return rows.filter(
        (row) =>
          row.name.toLowerCase().includes(needle) ||
          row.pkgName.toLowerCase().includes(needle) ||
          row.lang.toLowerCase().includes(needle)
      )
    }
    return rows
  }, [view, filter])

  function apply(next: ExtensionsView): void {
    queryClient.setQueryData(['extensions'], next)
  }

  /**
   * Refresh is not a re-read: the engine only rebuilds the catalogue when `fetchExtensions`
   * runs, which is where new repos and updates actually arrive. It walks every repo, so the
   * button carries its own visible "Fetching…" state.
   */
  async function sync(): Promise<void> {
    setSyncing(true)
    try {
      apply(await api.extensionsSync())
    } catch (cause) {
      console.error('[extensions] sync failed', cause)
      toast.error('Could not refresh the catalogue', 'Check your connection and try again.')
    } finally {
      setSyncing(false)
    }
  }

  async function runAction(extension: ExtensionSummary, action: ExtensionAction): Promise<void> {
    setBusy(extension.pkgName)
    try {
      const next = await api.extensionsAct(extension.pkgName, action)
      apply(next)
      if (action === 'install') toast.success('Extension installed', extension.name)
      else if (action === 'update') toast.success('Extension updated', extension.name)
      else toast.info('Extension uninstalled', extension.name)
    } catch (cause) {
      toast.error(
        `Could not ${action} ${extension.name}`,
        cause instanceof Error ? cause.message : String(cause)
      )
    } finally {
      setBusy(null)
      setConfirmUninstall(null)
    }
  }

  async function addRepo(): Promise<void> {
    const trimmed = url.trim()
    const problem = repoUrlProblem(trimmed)
    if (problem !== null) {
      setAddError(problem)
      return
    }
    setAdding(true)
    setAddError(null)
    try {
      const next = await api.extensionsAddRepo(trimmed)
      apply(next)
      setUrl('')
      toast.success('Repo added', 'Its extensions are in the catalogue now.')
    } catch (cause) {
      setAddError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setAdding(false)
    }
  }

  async function removeRepo(repo: RepoSummary): Promise<void> {
    setBusy(`repo:${repo.indexUrl}`)
    try {
      const next = await api.extensionsRemoveRepo(repo.indexUrl)
      apply(next)
      toast.info('Repo removed', `${repo.name} and its extensions were removed.`)
    } catch (cause) {
      toast.error(
        `Could not remove ${repo.name}`,
        cause instanceof Error ? cause.message : String(cause)
      )
    } finally {
      setBusy(null)
      setConfirmRepo(null)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Extensions">
        <button
          type="button"
          data-testid="extensions-refresh"
          onClick={() => void sync()}
          disabled={catalogue.isFetching || syncing}
          className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
        >
          {syncing ? 'Fetching…' : catalogue.isFetching ? 'Refreshing…' : 'Refresh'}
        </button>
      </TopBar>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-6 py-6">
          <p className="text-sm text-text-muted">
            A repo is an extension store. Install the sources you read from; updates arrive with the
            next refresh.
          </p>

          {catalogue.isError ? (
            <div
              role="alert"
              data-testid="extensions-error"
              className="mt-5 rounded-card border border-danger/50 bg-danger/10 px-4 py-3 text-sm text-danger"
            >
              <p className="font-medium">The catalogue is not available.</p>
              <p className="mt-1 text-danger/80">
                {catalogue.error instanceof Error ? catalogue.error.message : String(catalogue.error)}
              </p>
              <button
                type="button"
                onClick={() => void catalogue.refetch()}
                className="mt-3 hit-target cursor-pointer rounded-pill border border-danger/60 px-4 text-danger hover:bg-danger/10"
              >
                Try again
              </button>
            </div>
          ) : null}

          {/* --- Repos ------------------------------------------------------------------ */}
          <section className="mt-6" aria-label="Repos">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">Repos</h2>
              <span className="text-xs text-text-subtle">
                {view ? `${view.repos.length} configured` : 'Loading…'}
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {view?.repos.map((repo, index) => (
                <div
                  key={repo.indexUrl}
                  data-testid={`extensions-repo-${index}`}
                  className="flex items-start justify-between gap-3 rounded-card bg-surface-raised p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={repo.name}>
                      {repo.name}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-xs text-text-subtle" title={repo.indexUrl}>
                      {repo.indexUrl}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {repo.extensionCount === 1 ? '1 extension' : `${repo.extensionCount} extensions`}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid={`extensions-repo-remove-${index}`}
                    disabled={busy !== null}
                    onClick={() => setConfirmRepo(repo)}
                    className="hit-target shrink-0 cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-danger hover:text-danger disabled:opacity-50"
                  >
                    {busy === `repo:${repo.indexUrl}` ? 'Removing…' : 'Remove'}
                  </button>
                </div>
              ))}

              {view && view.repos.length === 0 ? (
                <p className="rounded-card border border-dashed border-border px-3 py-4 text-sm text-text-muted">
                  No repos yet. Add one below, or re-run setup.
                </p>
              ) : null}
            </div>

            <form
              className="mt-3 flex flex-col gap-2 sm:flex-row"
              onSubmit={(event) => {
                event.preventDefault()
                void addRepo()
              }}
            >
              <label className="sr-only" htmlFor="extensions-repo-url">
                Repo URL
              </label>
              <input
                id="extensions-repo-url"
                data-testid="extensions-add-input"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value)
                  if (addError !== null) setAddError(null)
                }}
                placeholder="https://example.com/repo/index.min.json"
                spellCheck={false}
                className="min-w-0 flex-1 rounded-pill border border-border bg-surface px-4 py-2 font-mono text-xs text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                data-testid="extensions-add-submit"
                disabled={adding || url.trim() === ''}
                className="btn-primary hit-target cursor-pointer rounded-pill px-5 text-sm font-semibold disabled:opacity-50"
              >
                {adding ? 'Adding…' : 'Add repo'}
              </button>
            </form>
            {addError !== null ? (
              <p data-testid="extensions-add-error" role="alert" className="mt-2 text-xs text-danger">
                {addError}
              </p>
            ) : null}
          </section>

          {/* --- Catalogue --------------------------------------------------------------- */}
          <section className="mt-7" aria-label="Extensions">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">Extensions</h2>
              <span className="text-xs text-text-subtle" data-testid="extensions-counts">
                {view
                  ? `${installed.length} installed · ${updates} ${updates === 1 ? 'update' : 'updates'}`
                  : 'Loading…'}
              </span>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <label className="sr-only" htmlFor="extensions-filter">
                Filter extensions
              </label>
              <input
                id="extensions-filter"
                data-testid="extensions-filter"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Filter by name or language"
                className="w-full max-w-sm rounded-pill border border-border bg-surface px-4 py-2 text-sm text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
              />
            </div>

            {catalogue.isLoading ? (
              <p className="mt-4 text-sm text-text-muted">Loading the catalogue…</p>
            ) : null}

            {!catalogue.isLoading && view && view.extensions.length === 0 ? (
              <p className="mt-4 rounded-card border border-dashed border-border px-4 py-6 text-sm text-text-muted">
                Nothing to install yet. Add a repo above and the engine will fetch its index.
              </p>
            ) : null}

            {!catalogue.isLoading && view && view.extensions.length > 0 && visible.length === 0 ? (
              <p className="mt-4 text-sm text-text-muted">No extension matches “{filter}”.</p>
            ) : null}

            <ul className="mt-3 space-y-2">
              {visible.map((extension) => {
                const pending = busy === extension.pkgName
                return (
                  <li
                    key={extension.pkgName}
                    data-testid={`extensions-row-${extension.pkgName}`}
                    className="flex flex-wrap items-center gap-3 rounded-card bg-surface-raised p-3"
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-card bg-surface text-sm font-semibold text-text-muted"
                    >
                      {extension.name.slice(0, 1).toUpperCase()}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium" title={extension.pkgName}>
                          {extension.name}
                        </p>
                        {extension.isNsfw ? (
                          <span className="chip border border-warning/40 px-2 py-0.5 text-[11px] text-warning">
                            18+
                          </span>
                        ) : null}
                        {extension.isObsolete ? (
                          <span className="chip px-2 py-0.5 text-[11px] text-text-subtle">Obsolete</span>
                        ) : null}
                        {extension.hasUpdate ? (
                          <span className="chip px-2 py-0.5 text-[11px] text-accent">Update</span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-text-muted">
                        {[
                          extension.lang.toUpperCase(),
                          extension.versionName,
                          extension.storeName ?? extension.storeIndexUrl ?? 'Unknown repo'
                        ]
                          .filter((part) => part !== '')
                          .join(' · ')}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {!extension.isInstalled ? (
                        <button
                          type="button"
                          data-testid={`extensions-action-${extension.pkgName}`}
                          disabled={busy !== null}
                          onClick={() => void runAction(extension, 'install')}
                          className="btn-primary hit-target cursor-pointer rounded-pill px-4 text-sm font-semibold disabled:opacity-50"
                        >
                          {pending ? 'Installing…' : 'Install'}
                        </button>
                      ) : (
                        <>
                          {extension.hasUpdate ? (
                            <button
                              type="button"
                              data-testid={`extensions-update-${extension.pkgName}`}
                              disabled={busy !== null}
                              onClick={() => void runAction(extension, 'update')}
                              className="hit-target cursor-pointer rounded-pill border border-accent/60 px-4 text-sm text-accent transition-colors hover:bg-accent/10 disabled:opacity-50"
                            >
                              {pending ? 'Updating…' : 'Update'}
                            </button>
                          ) : (
                            <span className="text-xs text-text-subtle">Installed</span>
                          )}
                          <button
                            type="button"
                            data-testid={`extensions-uninstall-${extension.pkgName}`}
                            disabled={busy !== null}
                            onClick={() => setConfirmUninstall(extension)}
                            className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-danger hover:text-danger disabled:opacity-50"
                          >
                            Uninstall
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmUninstall !== null}
        title={`Uninstall ${confirmUninstall?.name ?? 'this extension'}?`}
        description="The extension is removed from the engine. Chapters you already downloaded stay on disk. You can install it again from this screen."
        confirmLabel="Uninstall"
        destructive
        onCancel={() => setConfirmUninstall(null)}
        onConfirm={() => {
          if (confirmUninstall) void runAction(confirmUninstall, 'uninstall')
        }}
      />

      <ConfirmDialog
        open={confirmRepo !== null}
        title={`Remove ${confirmRepo?.name ?? 'this repo'}?`}
        description="Every extension this repo provides is deleted with it. This cannot be undone; add the repo again to bring them back."
        confirmLabel="Remove repo"
        destructive
        onCancel={() => setConfirmRepo(null)}
        onConfirm={() => {
          if (confirmRepo) void removeRepo(confirmRepo)
        }}
      />
    </div>
  )
}
