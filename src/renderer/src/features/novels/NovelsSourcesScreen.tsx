/**
 * Novels Sources (Stage B - not in this build).
 *
 * Lists known novel sources (plugin repos + the built-in "Local" import source)
 * and lets the user enable/disable each one. Sources are user-installed repos,
 * not bundled — the page shows a short disclaimer. The 18+ gate applies to novel
 * sources and covers the same way as manga (mature genre chips hidden while off).
 *
 * Renders under the shared Novels header — no banner or ScreenHeader of its own.
 */

import { ShieldAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { toast } from '@/store/toasts'
import type { NovelSource } from '@shared/novel'

import { openNovelHubPanel } from './novelEvents'

const NOVEL_SOURCE_LOCAL = 'local'

export function NovelsSourcesScreen() {
  const [sources, setSources] = useState<NovelSource[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    ;(async () => {
      const result = await window.api.novelsSources()
      if (!active) return
      if (result.ok) setSources([...result.data])
      else toast.error('Sources didn’t load', result.error.message)
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [])

  const setSourceEnabled = useCallback(
    async (source: NovelSource, enabled: boolean): Promise<void> => {
      const result = await window.api.novelsSourceToggle({ id: source.id, enabled })
      if (!result.ok) {
        toast.error("Source wasn't updated", result.error.message)
        return
      }
      setSources((prev) =>
        prev.map((s) => (s.id === source.id ? { ...s, enabled } : s))
      )
      toast.success(
        enabled ? `“${source.name}” enabled` : `“${source.name}” disabled`
      )
    },
    []
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-text-subtle" data-testid="novels-sources-loading">
        Loading…
      </div>
    )
  }

  const pluginSources = sources.filter((s) => s.id !== NOVEL_SOURCE_LOCAL)
  const localSource = sources.find((s) => s.id === NOVEL_SOURCE_LOCAL)

  return (
    <div className="pb-10" data-testid="novels-sources">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-text" data-testid="novels-sources-title">
            Sources
          </h2>
          <p className="mt-1 text-sm text-text-subtle">
            Plugin repositories and local import. Sources you add show up in Browse.
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-card border border-white/5 bg-surface-raised p-4" data-testid="novels-sources-disclaimer">
        <ShieldAlert aria-hidden="true" className="mr-2 size-4 text-accent" />
        <span className="text-sm text-text-muted">
          Sources are user-installed repos, not bundled. The app does not ship with any
          novels, covers, or plugin repositories.
        </span>
      </div>

      <section className="mt-6" aria-label="Sources">
        <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
          <h3 className="text-sm font-semibold text-text">Installed sources</h3>
        </div>
        <ul className="mt-2 divide-y divide-white/5" data-testid="novels-sources-list">
          {localSource ? (
            <li key="local" className="group flex items-center justify-between px-2 py-3 transition-colors hover:bg-white/5">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <span className="block text-sm text-text">{localSource.name}</span>
                  <span className="text-xs text-text-subtle">Built-in import source</span>
                </div>
                <span className="rounded-full bg-accent/70 px-2 py-0.5 font-semibold text-bg">
                  Enabled
                </span>
              </div>
              <span className="text-xs text-text-muted" data-testid="novels-sources-local-fixed">
                Always on
              </span>
            </li>
          ) : null}
          {/* NovelHub is built in and always on: it is a lookup by ID, not a plugin to install. */}
          <li
            className="group flex items-center justify-between px-2 py-3 transition-colors hover:bg-white/5"
            data-testid="novels-sources-novelhub"
          >
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <span className="block text-sm text-text">NovelHub</span>
                <span className="text-xs text-text-subtle">Built-in · add novels by ID</span>
              </div>
              <span className="rounded-full bg-accent/70 px-2 py-0.5 font-semibold text-bg">
                Enabled
              </span>
            </div>
            <button
              type="button"
              onClick={openNovelHubPanel}
              data-testid="novels-sources-novelhub-action"
              className="hit-target cursor-pointer text-xs font-medium text-accent hover:underline"
            >
              Add novel
            </button>
          </li>
          {pluginSources.length === 0 ? (
            <li className="px-2 py-4 text-center text-sm text-text-subtle">
              No plugin sources installed yet. Add one from a plugin repo URL.
            </li>
          ) : (
            pluginSources.map((source) => (
              <li
                key={source.id}
                className="group flex items-center justify-between px-2 py-3 transition-colors hover:bg-white/5"
                data-testid={`novels-sources-source-${source.id}`}
              >
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="block text-sm text-text">{source.name}</span>
                    <span className="text-xs text-text-subtle">
                      {source.kind} source
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={source.enabled}
                    onClick={() => void setSourceEnabled(source, !source.enabled)}
                    className={`hit-target cursor-pointer relative inline-flex shrink-0 select-none rounded-full border border-white/20 bg-white/10 p-0.5 transition-colors focus:outline-none focus:ring-accent/60 ${
                      source.enabled ? 'bg-accent after:translate-x-full after:border-accent' : ''
                    }`}
                    data-testid={`novels-sources-toggle-${source.id}`}
                    aria-label={source.enabled ? `Disable ${source.name}` : `Enable ${source.name}`}
                  >
                    <span
                      className={`block size-4 rounded-full bg-white transition-transform ${
                        source.enabled ? 'translate-x-full' : ''
                      }`}
                      data-testid={`novels-sources-toggle-knob-${source.id}`}
                    />
                  </button>
                </div>
                <span className={`text-xs font-medium ${source.enabled ? 'text-accent' : 'text-text-muted'}`}>
                  {source.enabled ? 'Enabled' : 'Disabled'}
                </span>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  )
}
