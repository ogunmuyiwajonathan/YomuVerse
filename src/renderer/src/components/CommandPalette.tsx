import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { resolveShortcuts, matchesShortcut } from '@/lib/shortcuts'
import { buildCommands, filterCommands, type CommandItem } from '@/lib/commandPalette'
import { reportFailure } from '@/lib/errors'
import { toast } from '@/store/toasts'
import { useSettings } from '@/store/settings'

/**
 * FR-CMD-01/03: Ctrl+K opens one list for screens, shell actions and shelf titles, and Enter runs
 * the selected row. The list itself is a pure module (lib/commandPalette); this component only
 * supplies live state and routes the three kinds of row to their existing destinations.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [shelf, setShelf] = useState<{ id: number; title: string; sourceName?: string | null }[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  const navigate = useNavigate()
  const incognito = useSettings((state) => state.incognito)
  const setIncognito = useSettings((state) => state.setIncognito)
  const sidebarCollapsed = useSettings((state) => state.sidebarCollapsed === true)
  const setSidebarCollapsed = useSettings((state) => state.setSidebarCollapsed)
  // FR-SET-03: the palette opens on the resolved Ctrl+K (or its rebound chord).
  const shortcutOverrides = useSettings((state) => state.shortcuts)
  const shortcuts = useMemo(() => resolveShortcuts(shortcutOverrides), [shortcutOverrides])

  const commands = useMemo(
    () => buildCommands({ incognito, sidebarCollapsed, library: shelf }),
    [incognito, sidebarCollapsed, shelf]
  )
  const results = useMemo(() => filterCommands(commands, query), [commands, query])

  useEffect(() => {
    const quickSearch = shortcuts.find((s) => s.id === 'nav.quickSearch')
    const onKey = (event: KeyboardEvent): void => {
      if (quickSearch && matchesShortcut(event, quickSearch)) {
        event.preventDefault()
        if (open) {
          setOpen(false)
          return
        }
        setQuery('')
        setActive(0)
        void window.api
          ?.libraryList()
          .then((result) => {
            if (result.ok) setShelf([...result.data])
          })
          .catch(() => undefined)
        setOpen(true)
        return
      }
      if (open && event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, shortcuts])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const run = (item: CommandItem | undefined): void => {
    if (!item) return
    setOpen(false)
    if (item.path !== undefined) {
      navigate(item.path)
      return
    }
    if (item.mangaId !== undefined) {
      navigate(`/manga/${item.mangaId}`, { state: { from: '/library' } })
      return
    }
    if (item.run === 'toggleSidebar') void setSidebarCollapsed(!sidebarCollapsed)
    else if (item.run === 'toggleIncognito') void setIncognito(!incognito)
    else if (item.run === 'openLogs') void window.api?.engineOpenLogs().catch(() => undefined)
    // FR-BRW-10: land on Browse with All sources on and the query box focused. The scope lives
    // in the URL, never in a stored preference, so the default Browse mode stays the last-used
    // single source (FR-BRW-06).
    else if (item.run === 'searchAllSources') navigate('/browse?scope=all&focus=search')
    // FR-CMD-04: both reuse the existing bridge calls the screens already use.
    else if (item.run === 'createBackup')
      void window.api
        ?.backupCreate()
        .then(() => toast.success('Backup created', 'Saved with your other backups.'))
        .catch((cause: unknown) => reportFailure('palette:createBackup', cause))
    else if (item.run === 'pauseDownloads')
      void window.api
        ?.downloadsSet(false)
        .then((result) => {
          if (result.ok) toast.info('Downloads paused')
          else reportFailure('palette:pauseDownloads', result.error)
        })
        .catch((cause: unknown) => reportFailure('palette:pauseDownloads', cause))
  }

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/55 pt-[12vh]"
      data-testid="command-palette"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false)
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-2xl">
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              event.stopPropagation()
              setActive((index) => Math.min(index + 1, results.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              event.stopPropagation()
              setActive((index) => Math.max(0, index - 1))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              event.stopPropagation()
              run(results[active])
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
            }
          }}
          placeholder="Search screens, actions and titles…"
          aria-label="Search screens, actions and titles"
          data-testid="command-palette-input"
          className="w-full border-b border-border bg-transparent px-4 py-3 text-sm text-text outline-none placeholder:text-text-subtle"
        />
        <div role="listbox" aria-label="Commands" className="max-h-[55vh] overflow-y-auto py-1">
          {results.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-text-muted" data-testid="command-palette-empty">
              Nothing here. Try a screen, an action or a title on your shelf.
            </p>
          ) : (
            results.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === active}
                data-testid="command-item"
                data-command-id={item.id}
                onMouseEnter={() => setActive(index)}
                onClick={() => run(item)}
                className={`flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-sm transition-colors ${
                  index === active ? 'bg-accent/15 text-accent' : 'text-text hover:bg-white/5'
                }`}
              >
                <span className="w-[68px] shrink-0 text-[10px] font-semibold uppercase tracking-wide text-text-subtle">
                  {item.kind === 'screen' ? 'Screen' : item.kind === 'action' ? 'Action' : 'Library'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.label}</span>
                  <span className="block truncate text-xs text-text-subtle">{item.detail}</span>
                </span>
              </button>
            ))
          )}
        </div>
        <p className="border-t border-border px-4 py-2 text-[11px] text-text-subtle">
          ↑ ↓ to move · Enter to run · Esc to close
        </p>
      </div>
    </div>
  )
}
