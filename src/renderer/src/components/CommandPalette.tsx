import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, X, type LucideIcon } from 'lucide-react'

import { matchesShortcut, resolveShortcuts } from '@/lib/shortcuts'
import type { AppApi } from '@shared/api'
import {
  buildCommands,
  parseQuery,
  rankCommands,
  type CommandItem,
  type CommandSection,
  type RankedCommand
} from '@/lib/commandPalette'
import { createLatest } from '@/lib/latest'
import { reportFailure } from '@/lib/errors'
import { toast } from '@/store/toasts'
import { useSettings } from '@/store/settings'

/**
 * FR-CMD-01/03/04: Ctrl+K opens one ranked list over screens, shell actions, shelf titles and
 * sources. This component supplies live state, groups the rows, and routes each kind of row to
 * the destination or bridge call that already exists. All ranking is the pure lib module.
 */

/** Session memory (never persisted): the rows just run and the last query type. */
const session = {
  recent: [] as string[],
  prefix: '' as '' | '>' | '/' | '@'
}

const ROW_CAP = 50
const RECENT_MAX = 5

type ShelfResult = Awaited<ReturnType<AppApi['libraryList']>>

function canOpenNow(): boolean {
  if (typeof document === 'undefined') return false
  if (/^#\/setup/.test(window.location.hash)) return false
  if (document.querySelector('[data-testid="splash"], [data-splash]')) return false
  return !document.querySelector('[aria-modal="true"], [role="alertdialog"]')
}

function optionId(item: CommandItem): string {
  return `palette-option-${item.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`
}

function Keycap({ children }: { children: string }): React.ReactElement {
  return (
    <kbd className="rounded border border-border bg-surface px-1.5 font-mono text-[10px] leading-5 text-text-muted">
      {children}
    </kbd>
  )
}

function Keycaps({ shortcut }: { shortcut: string }): React.ReactElement {
  return (
    <span className="flex shrink-0 items-center gap-1">
      {shortcut.split('+').map((key) => (
        <Keycap key={key}>{key}</Keycap>
      ))}
    </span>
  )
}

/** Paints exactly the characters the matcher counted, in the accent colour. */
function Highlight({ text, indices }: { text: string; indices: readonly number[] }): React.ReactElement {
  if (indices.length === 0) return <>{text}</>
  const marked = new Set(indices)
  const runs: { text: string; match: boolean }[] = []
  for (let index = 0; index < text.length; index++) {
    const match = marked.has(index)
    const run = runs[runs.length - 1]
    if (run?.match === match) run.text += text[index]
    else runs.push({ text: text[index] ?? '', match })
  }
  return (
    <>
      {runs.map((run, index) =>
        run.match ? (
          <span key={index} className="text-accent">
            {run.text}
          </span>
        ) : (
          <span key={index}>{run.text}</span>
        )
      )}
    </>
  )
}

interface RenderRow {
  readonly row: RankedCommand
  readonly index: number
}

interface RenderSection {
  readonly group: string
  readonly label: string
  readonly rows: readonly RenderRow[]
  readonly hidden: number
}

function continueReadingItem(): CommandItem | null {
  const { chapters, lastByManga } = useSettings.getState().reading
  const latest = Object.values(chapters)
    .filter((entry) => !entry.finished)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0]
  if (latest === undefined) return null
  const pointer = Object.values(lastByManga).find((entry) => entry.mangaId === latest.mangaId)
  const chapter =
    latest.chapterNumber !== null
      ? `Continue Ch ${latest.chapterNumber}`
      : (pointer?.chapterName ?? 'Continue reading')
  return {
    id: `continue:${latest.mangaId}:${latest.chapterId}`,
    kind: 'manga',
    group: 'titles',
    label: pointer?.title ?? `Manga ${latest.mangaId}`,
    hint: chapter,
    icon: Search,
    keywords: [],
    path: `/read/${latest.mangaId}?chapter=${latest.chapterId}`
  }
}

function lastReadChapterNumbers(): Record<number, number | null> {
  const out: Record<number, number | null> = {}
  for (const pointer of Object.values(useSettings.getState().reading.lastByManga)) {
    out[pointer.mangaId] = pointer.chapterNumber
  }
  return out
}

export function CommandPalette(): React.ReactElement | null {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [shelf, setShelf] = useState<
    { id: number; title: string; sourceName?: string | null; thumbnailUrl?: string | null }[]
  >([])
  const [downloading, setDownloading] = useState<boolean | undefined>(undefined)
  const [shelfLoading, setShelfLoading] = useState(false)
  const [continueItem, setContinueItem] = useState<CommandItem | null>(null)
  const [lastRead, setLastRead] = useState<Record<number, number | null>>({})

  const inputRef = useRef<HTMLInputElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const latestShelf = useRef(createLatest<ShelfResult>())

  const navigate = useNavigate()
  const incognito = useSettings((state) => state.incognito)
  const setIncognito = useSettings((state) => state.setIncognito)
  const sidebarCollapsed = useSettings((state) => state.sidebarCollapsed === true)
  const setSidebarCollapsed = useSettings((state) => state.setSidebarCollapsed)
  // FR-SET-03: the palette opens on the resolved Ctrl+K (or its rebound chord).
  const shortcutOverrides = useSettings((state) => state.shortcuts)
  const shortcuts = useMemo(() => resolveShortcuts(shortcutOverrides), [shortcutOverrides])

  const commands = useMemo(
    () => buildCommands({ incognito, sidebarCollapsed, library: shelf, downloading }),
    [incognito, sidebarCollapsed, shelf, downloading]
  )

  const refreshShelf = useCallback((): void => {
    const bridge = window.api
    if (!bridge?.libraryList) return
    setShelfLoading(true)
    const request = latestShelf.current
    const promise = request.run(bridge.libraryList())
    const mine = request.generation
    void promise
      .then((result) => {
        if (result?.ok) setShelf([...result.data])
      })
      .catch(() => undefined)
      .finally(() => {
        // Only the newest request clears the skeleton; a stale one resolves null first.
        if (request.generation === mine) setShelfLoading(false)
      })
  }, [])

  const close = useCallback((restoreFocus = true): void => {
    setShown(false)
    const opener = openerRef.current
    window.setTimeout(() => {
      setOpen(false)
      if (restoreFocus && opener) opener.focus()
    }, 140)
  }, [])

  const openPalette = useCallback((): void => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setQuery(session.prefix)
    setActiveIndex(0)
    setExpanded(new Set())
    setContinueItem(continueReadingItem())
    setLastRead(lastReadChapterNumbers())
    setOpen(true)
    refreshShelf()
    void window.api
      ?.downloadsStatus()
      .then((result) => {
        if (result.ok) setDownloading(result.data.state !== 'STOPPED' || result.data.queue.length > 0)
      })
      .catch(() => undefined)
  }, [refreshShelf])

  useEffect(() => {
    const quickSearch = shortcuts.find((entry) => entry.id === 'nav.quickSearch')
    const onKey = (event: KeyboardEvent): void => {
      if (quickSearch && matchesShortcut(event, quickSearch)) {
        event.preventDefault()
        if (open) close()
        else if (canOpenNow()) openPalette()
        return
      }
      if (open && event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, shortcuts, close, openPalette])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const frame = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(frame)
  }, [open])

  // Debounced title/source refresh while typing; a stale answer never overwrites a newer one.
  const parsed = parseQuery(query)
  useEffect(() => {
    if (!open || parsed.text.trim().length < 2) return
    const timer = window.setTimeout(refreshShelf, 200)
    return () => window.clearTimeout(timer)
  }, [open, parsed.text, refreshShelf])

  const sections = useMemo<readonly CommandSection[]>(() => {
    if (parsed.text.trim() !== '' || parsed.prefix !== '') {
      return rankCommands(commands, query, { expandedGroups: expanded })
    }
    const byId = new Map(commands.map((item) => [item.id, item]))
    const out: CommandSection[] = []
    const recent = session.recent
      .map((id) => byId.get(id))
      .filter((item): item is CommandItem => item !== undefined)
      .slice(0, RECENT_MAX)
      .map((item) => ({ item, indices: [], score: 0 }))
    if (recent.length > 0) out.push({ group: 'recent', label: 'Recent', items: recent, hidden: 0 })
    if (continueItem !== null) {
      out.push({
        group: 'continue',
        label: 'Continue reading',
        items: [{ item: continueItem, indices: [], score: 0 }],
        hidden: 0
      })
    }
    const suggested = ['screen:library', 'screen:browse', 'action:search-all-sources', 'screen:downloads', 'screen:settings']
      .map((id) => byId.get(id))
      .filter((item): item is CommandItem => item !== undefined)
      .map((item) => ({ item, indices: [], score: 0 }))
    if (suggested.length > 0) out.push({ group: 'suggested', label: 'Suggested', items: suggested, hidden: 0 })
    return out
  }, [commands, query, parsed.text, parsed.prefix, expanded, continueItem])

  const rendered = useMemo<readonly RenderSection[]>(() => {
    let index = 0
    const out: RenderSection[] = []
    for (const section of sections) {
      const rows: RenderRow[] = []
      for (const row of section.items) {
        if (index >= ROW_CAP) break
        rows.push({ row, index: index++ })
      }
      if (rows.length > 0) out.push({ ...section, rows })
      if (index >= ROW_CAP) break
    }
    return out
  }, [sections])

  const typed = parsed.text.trim()
  const searching = typed !== '' || parsed.prefix !== ''
  const noMatch = searching && rendered.length === 0
  const fallback = useMemo<RankedCommand | null>(() => {
    if (!noMatch) return null
    return {
      item: {
        id: 'action:search-live',
        kind: 'action',
        group: 'actions',
        label: `Search all sources for "${typed}"`,
        icon: Search,
        keywords: [],
        run: 'searchAllSources'
      },
      indices: [],
      score: 0
    }
  }, [noMatch, typed])

  const total = rendered.reduce((sum, section) => sum + section.rows.length, 0) + (fallback ? 1 : 0)
  const active = Math.min(activeIndex, Math.max(0, total - 1))
  const activeRow: RankedCommand | undefined =
    fallback !== null && active === total - 1
      ? fallback
      : rendered.flatMap((section) => section.rows).find((entry) => entry.index === active)?.row

  useEffect(() => {
    const id = activeRow ? optionId(activeRow.item) : null
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'nearest' })
  }, [activeRow])

  const remember = useCallback((id: string): void => {
    session.recent = [id, ...session.recent.filter((entry) => entry !== id)].slice(0, RECENT_MAX)
  }, [])

  const run = useCallback(
    (row: RankedCommand | undefined): void => {
      if (!row) return
      const item = row.item
      if (item.disabledReason !== undefined) {
        toast.info(item.disabledReason)
        return
      }
      remember(item.id)
      session.prefix = parsed.prefix
      close(false)
      if (item.path !== undefined) {
        navigate(item.path)
        return
      }
      if (item.mangaId !== undefined) {
        navigate(`/manga/${item.mangaId}`, { state: { from: '/library' } })
        return
      }
      if (item.run === 'toggleSidebar') {
        void setSidebarCollapsed(!sidebarCollapsed)
        toast.info(sidebarCollapsed ? 'Sidebar expanded' : 'Sidebar collapsed')
      } else if (item.run === 'toggleIncognito') {
        void setIncognito(!incognito)
        toast.info(incognito ? 'Incognito off' : 'Incognito on')
      } else if (item.run === 'openLogs') {
        void window.api?.engineOpenLogs().catch(() => undefined)
        toast.info('Opening the data folder')
      } else if (item.run === 'searchAllSources') {
        // FR-BRW-10: land on Browse with All sources on and the query box focused.
        navigate('/browse?scope=all&focus=search')
      } else if (item.run === 'createBackup') {
        void window.api
          ?.backupCreate()
          .then(() => toast.success('Backup created', 'Saved with your other backups.'))
          .catch((cause: unknown) => reportFailure('palette:createBackup', cause))
      } else if (item.run === 'pauseDownloads') {
        void window.api
          ?.downloadsSet(false)
          .then((result) => {
            if (result.ok) toast.info('Downloads paused')
            else reportFailure('palette:pauseDownloads', result.error)
          })
          .catch((cause: unknown) => reportFailure('palette:pauseDownloads', cause))
      }
    },
    [
      close,
      incognito,
      navigate,
      parsed.prefix,
      remember,
      setIncognito,
      setSidebarCollapsed,
      sidebarCollapsed
    ]
  )

  const move = (delta: number): void => {
    if (total === 0) return
    setActiveIndex((index) => (index + delta + total) % total)
  }

  const expandActive = (): void => {
    const group = activeRow?.item.group
    if (!group) return
    const section = sections.find((entry) => entry.group === group)
    if (section && section.hidden > 0) setExpanded((previous) => new Set(previous).add(group))
  }

  if (!open) return null

  const preview = (() => {
    if (!activeRow) return { title: 'Command palette', body: 'Type to search screens, actions, titles and sources.' }
    const { item } = activeRow
    if (item.kind === 'manga' && item.mangaId !== undefined) {
      const chapter = lastRead[item.mangaId]
      return {
        title: item.label,
        body: `${item.hint ?? 'Library'}${chapter !== undefined && chapter !== null ? ` · last read Ch ${chapter}` : ''}`,
        cover: item.thumbnailUrl ?? null
      }
    }
    if (item.kind === 'screen') return { title: item.label, body: `Screen${item.path ? ` · ${item.path}` : ''}` }
    if (item.kind === 'source') return { title: item.label, body: 'Source · opens the sources list.' }
    return { title: item.label, body: item.disabledReason ?? item.hint ?? 'Action' }
  })()

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/55 pt-[18vh]"
      data-testid="command-palette"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div
        className={`flex max-h-[70vh] w-[640px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[14px] border border-border bg-surface-raised/95 shadow-2xl backdrop-blur-md transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none ${
          shown ? 'scale-100 opacity-100' : 'scale-[0.98] opacity-0'
        }`}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-4">
          <Search className="size-4 shrink-0 text-text-subtle" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                move(1)
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                move(-1)
              } else if (event.key === 'Home') {
                event.preventDefault()
                setActiveIndex(0)
              } else if (event.key === 'End') {
                event.preventDefault()
                setActiveIndex(Math.max(0, total - 1))
              } else if (event.key === 'Enter') {
                event.preventDefault()
                if (event.ctrlKey || event.metaKey) expandActive()
                else run(activeRow)
              } else if (event.key === 'Tab') {
                event.preventDefault()
                expandActive()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                close()
              }
            }}
            placeholder="Search screens, actions and titles"
            aria-label="Search screens, actions and titles"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-listbox"
            aria-autocomplete="list"
            aria-activedescendant={activeRow ? optionId(activeRow.item) : undefined}
            data-testid="command-palette-input"
            className="h-12 min-w-0 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-text-subtle"
            style={{ caretColor: 'var(--color-accent)' }}
          />
          {query !== '' ? (
            <button
              type="button"
              aria-label="Clear search"
              data-testid="command-palette-clear"
              onClick={() => {
                setQuery('')
                setActiveIndex(0)
                inputRef.current?.focus()
              }}
              className="cursor-pointer rounded-pill p-1 text-text-subtle transition-colors hover:text-text"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <p className="sr-only" aria-live="polite">
          {total} results
        </p>

        <div className="flex min-h-0 flex-1">
          <div
            id="palette-listbox"
            role="listbox"
            aria-label="Commands"
            className="min-w-0 flex-1 overflow-y-auto py-1"
          >
            {rendered.map((section) => (
              <section key={section.group} aria-label={section.label} data-testid={`command-group-${section.group}`}>
                <h3 className="sticky top-0 z-10 bg-surface-raised/95 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-subtle backdrop-blur-sm">
                  {section.label}
                </h3>
                {section.rows.map(({ row, index }) => (
                  <Row
                    key={row.item.id}
                    row={row}
                    active={index === active}
                    onHover={() => setActiveIndex(index)}
                    onRun={() => run(row)}
                  />
                ))}
                {section.hidden > 0 ? (
                  <p className="px-3 py-1 text-[11px] text-text-subtle">
                    +{section.hidden} more · Tab to show
                  </p>
                ) : null}
              </section>
            ))}
            {fallback ? (
              <Row
                row={fallback}
                active={active === total - 1}
                onHover={() => setActiveIndex(total - 1)}
                onRun={() => run(fallback)}
              />
            ) : null}
            {shelfLoading && typed !== '' ? (
              <p className="px-3 py-1.5 text-[11px] text-text-subtle" data-testid="command-palette-loading">
                Loading titles…
              </p>
            ) : null}
            {noMatch ? (
              <p
                className="px-4 py-4 text-center text-xs text-text-subtle"
                data-testid="command-palette-empty"
              >
                Nothing matches "{typed}". Try fewer letters, or a screen, an action or a title.
              </p>
            ) : null}
          </div>

          <aside
            className="hidden w-52 shrink-0 border-l border-border p-3 min-[900px]:block"
            data-testid="command-preview"
            aria-hidden="true"
          >
            {preview.cover ? (
              <img
                src={preview.cover}
                alt=""
                className="mb-2 h-24 w-16 rounded object-cover"
              />
            ) : null}
            <p className="truncate text-xs font-medium text-text">{preview.title}</p>
            <p className="mt-1 line-clamp-4 text-[11px] leading-relaxed text-text-subtle">{preview.body}</p>
          </aside>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-3 py-2 text-[11px] text-text-subtle">
          <span className="flex items-center gap-1">
            <Keycap>↑</Keycap>
            <Keycap>↓</Keycap> move
          </span>
          <span className="flex items-center gap-1">
            <Keycap>Enter</Keycap> run
          </span>
          <span className="flex items-center gap-1">
            <Keycap>Tab</Keycap> show more
          </span>
          <span className="flex items-center gap-1">
            <Keycap>Esc</Keycap> close
          </span>
          {parsed.prefix !== '' ? (
            <span className="ml-auto hidden min-[700px]:inline">&gt; actions · / screens · @ sources</span>
          ) : null}
        </div>

        {/* Small windows lose the preview panel; the same line moves into the footer. */}
        <p className="shrink-0 border-t border-border px-3 py-1.5 text-[11px] text-text-subtle min-[900px]:hidden">
          {preview.title}
          {preview.body ? ` · ${preview.body}` : ''}
        </p>
      </div>
    </div>
  )
}

function Row({
  row,
  active,
  onHover,
  onRun
}: {
  row: RankedCommand
  active: boolean
  onHover: () => void
  onRun: () => void
}): React.ReactElement {
  const { item } = row
  const Icon: LucideIcon = item.icon
  return (
    <button
      type="button"
      role="option"
      id={optionId(item)}
      aria-selected={active}
      data-testid="command-item"
      data-command-id={item.id}
      onMouseEnter={onHover}
      onClick={onRun}
      className={`relative flex h-10 w-full cursor-pointer items-center gap-2.5 px-3 text-left text-sm transition-colors duration-75 ${
        active ? 'bg-accent/10 text-text' : 'text-text-muted'
      } ${item.disabledReason !== undefined ? 'opacity-60' : ''}`}
    >
      {active ? (
        <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" aria-hidden="true" />
      ) : null}
      {item.thumbnailUrl ? (
        <img src={item.thumbnailUrl} alt="" className="h-8 w-6 shrink-0 rounded object-cover" />
      ) : (
        <Icon className="size-4 shrink-0 text-text-subtle" aria-hidden="true" />
      )}
      <span className="min-w-0 flex-1 truncate">
        <Highlight text={item.label} indices={row.indices} />
      </span>
      {item.disabledReason !== undefined ? (
        <span className="shrink-0 text-[11px] text-text-subtle">{item.disabledReason}</span>
      ) : item.hint !== undefined ? (
        <span className="shrink-0 truncate text-[11px] text-text-subtle">{item.hint}</span>
      ) : null}
      {item.shortcut !== undefined ? <Keycaps shortcut={item.shortcut} /> : null}
    </button>
  )
}
