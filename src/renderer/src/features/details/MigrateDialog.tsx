import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, LoaderCircle, Search, TriangleAlert } from 'lucide-react'

import type { BrowseManga, DiscoverySource, MangaDetails } from '@shared/discovery'
import { favouriteKey } from '@shared/libraryView'
import { migrationCounts, planMigration, type MigrationPlan } from '@shared/migrate'
import { chapterKey, lastKey, type ReadingState } from '@shared/reading'

import { ErrorState } from '@/components/ErrorState'
import { describeFailure } from '@/lib/errors'
import { useFavourites } from '@/lib/useFavourites'
import { useSettings } from '@/store/settings'
import { toast } from '@/store/toasts'

/**
 * FR-DET-12: move one library title from its source to another.
 *
 * The flow is the SRS's: pick the target source, search for the matching title, then a preview
 * of the chapter mapping before anything is written. The preview and the apply step share one
 * `planMigration` result, so what the dialog promises is exactly what it does.
 *
 * Nothing here needs a new bridge call: read state and library membership are the existing
 * `updatesMarkRead` / `librarySet` / `categoriesSet` / `favouritesToggle` calls, and the resume
 * point is written through the settings store like every other reading write.
 */

interface MigrateDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  /** The title being migrated, with its chapters. */
  readonly details: MangaDetails
  /** Called after the source entry is removed, so the screen can refetch. */
  readonly onMigrated: () => void
}

type Step = 'source' | 'candidate' | 'preview'

type ApplyState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'running'; readonly label: string }
  | { readonly phase: 'error'; readonly label: string; readonly message: string }

interface ApplyStep {
  readonly key: string
  readonly label: string
  run(): Promise<{ ok: true } | { ok: false; message: string }>
}

/** How long the candidate search waits after the last keystroke (same 400 ms as Browse). */
const SEARCH_DEBOUNCE_MS = 400

function failureMessage(cause: unknown): string {
  return describeFailure(cause).message
}

export function MigrateDialog({ open, onOpenChange, details, onMigrated }: MigrateDialogProps) {
  const api = window.api
  const source = details.manga.source
  const sourceId = source?.id ?? ''
  const mangaId = details.manga.id

  const reading = useSettings((state) => state.reading)
  const replaceReading = useSettings((state) => state.replaceReading)
  const favourites = useFavourites()
  const favouriteSourceKey = favouriteKey(source?.id ?? null, mangaId)
  const sourceIsFavourite = favourites.keys.has(favouriteSourceKey)

  const [step, setStep] = useState<Step>('source')
  const [sources, setSources] = useState<readonly DiscoverySource[]>([])
  const [sourcesError, setSourcesError] = useState<string | null>(null)
  const [target, setTarget] = useState<DiscoverySource | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly BrowseManga[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [targetDetails, setTargetDetails] = useState<MangaDetails | null>(null)
  const [loadingTarget, setLoadingTarget] = useState(false)
  const [apply, setApply] = useState<ApplyState>({ phase: 'idle' })
  const [sourcesReload, setSourcesReload] = useState(0)

  const dialogRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const doneSteps = useRef(new Set<string>())

  const close = useCallback(() => {
    if (apply.phase === 'running') return
    onOpenChange(false)
  }, [apply.phase, onOpenChange])

  // The parent unmounts this dialog when it closes, so every open starts from the initial
  // state above: nothing from the last title survives.

  // The installed sources, minus the one the title is already on.
  useEffect(() => {
    if (!open) return undefined
    let active = true
    void api
      .discoverySources()
      .then((result) => {
        if (!active) return
        if (!result.ok) {
          setSourcesError(result.error.message)
          return
        }
        setSources(result.data.filter((entry) => entry.id !== sourceId))
      })
      .catch((cause: unknown) => {
        if (active) setSourcesError(failureMessage(cause))
      })
    return () => {
      active = false
    }
  }, [api, open, sourceId, sourcesReload])

  // Debounced candidate search against the chosen source (the 400 ms Browse already uses).
  // An empty query asks nothing; the box's own copy says to type, and the onChange handler
  // clears any previous answer so an old result list is never shown as this query's.
  useEffect(() => {
    if (!open || step !== 'candidate' || target === null) return undefined
    const text = query.trim()
    if (text === '') return undefined
    let active = true
    const timer = window.setTimeout(() => {
      setSearching(true)
      setSearchError(null)
      void api
        .discoveryBrowse({ sourceId: target.id, kind: 'SEARCH', page: 1, query: text })
        .then((result) => {
          if (!active) return
          if (!result.ok) {
            setSearchError(result.error.message)
            setResults([])
            return
          }
          setResults(result.data.mangas)
        })
        .catch((cause: unknown) => {
          if (!active) return
          setSearchError(failureMessage(cause))
          setResults([])
        })
        .finally(() => {
          if (active) setSearching(false)
        })
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [api, open, step, target, query])

  // Where the reader left off, from the same settings store the reader writes.
  const resume = useMemo(() => {
    if (sourceId === '') return null
    const last = reading.lastByManga[lastKey(sourceId, mangaId)]
    if (last === undefined) return null
    const progress = reading.chapters[chapterKey(sourceId, mangaId, last.chapterId)]
    return {
      chapterId: last.chapterId,
      pageIndex: progress?.pageIndex ?? 0,
      totalPages: progress?.totalPages ?? 0
    }
  }, [reading, sourceId, mangaId])

  // Read chapters: the engine's flag plus anything the local progress marks finished.
  const readFromIds = useMemo(() => {
    const ids = new Set(details.chapters.filter((chapter) => chapter.isRead).map((c) => c.id))
    if (sourceId !== '') {
      for (const chapter of details.chapters) {
        const progress = reading.chapters[chapterKey(sourceId, mangaId, chapter.id)]
        if (progress?.finished === true) ids.add(chapter.id)
      }
    }
    return [...ids]
  }, [details.chapters, reading, sourceId, mangaId])

  const plan: MigrationPlan | null = useMemo(
    () =>
      targetDetails === null
        ? null
        : planMigration({
            from: details.chapters,
            to: targetDetails.chapters,
            readFromIds,
            resume
          }),
    [targetDetails, details.chapters, readFromIds, resume]
  )

  // A different target is a different migration: earlier steps no longer count. Reset in the
  // picker below, which is the event that changes the target.

  const pickCandidate = useCallback(
    (candidate: BrowseManga) => {
      setLoadingTarget(true)
      setSearchError(null)
      void api
        .discoveryDetails(candidate.id)
        .then((result) => {
          if (!result.ok) {
            setSearchError(result.error.message)
            return
          }
          doneSteps.current = new Set()
          setApply({ phase: 'idle' })
          setTargetDetails(result.data)
          setStep('preview')
        })
        .catch((cause: unknown) => setSearchError(failureMessage(cause)))
        .finally(() => setLoadingTarget(false))
    },
    [api]
  )

  /** The writes in order: nothing destructive until the new entry is complete. */
  const applySteps = useMemo((): readonly ApplyStep[] => {
    if (plan === null || targetDetails === null || target === null) return []
    const from = details.manga
    const to = targetDetails.manga
    const steps: ApplyStep[] = []

    if (plan.readToMark.length > 0) {
      steps.push({
        key: 'read',
        label: `Copying read state (${plan.readToMark.length} chapters)`,
        run: async () => {
          const result = await api.updatesMarkRead(plan.readToMark, true)
          return result.ok ? { ok: true } : { ok: false, message: result.error.message }
        }
      })
    }

    steps.push({
      key: 'library-add',
      label: 'Adding the new source to your library',
      run: async () => {
        const result = await api.librarySet({ mangaId: to.id, inLibrary: true })
        return result.ok ? { ok: true } : { ok: false, message: result.error.message }
      }
    })

    if (from.categories.length > 0) {
      const categoryIds = from.categories.map((category) => category.id)
      steps.push({
        key: 'categories',
        label: `Filing it under ${categoryIds.length === 1 ? 'its category' : `${categoryIds.length} categories`}`,
        run: async () => {
          const result = await api.categoriesSet({
            mangaId: to.id,
            add: categoryIds,
            remove: []
          })
          return result.ok ? { ok: true } : { ok: false, message: result.error.message }
        }
      })
    }

    const favouriteTargetKey = favouriteKey(to.source?.id ?? null, to.id)
    if (sourceIsFavourite && !favourites.keys.has(favouriteTargetKey)) {
      steps.push({
        key: 'favourite',
        label: 'Moving the favourite',
        run: async () => {
          const result = await api.favouritesToggle({
            mangaKey: favouriteTargetKey,
            title: to.title
          })
          return result.ok ? { ok: true } : { ok: false, message: result.error.message }
        }
      })
    }

    if (plan.resume !== null && to.source !== null) {
      const resumePlan = plan.resume
      steps.push({
        key: 'resume',
        label: 'Writing the resume point',
        run: async () => {
          const next: ReadingState = {
            chapters: { ...reading.chapters },
            lastByManga: { ...reading.lastByManga }
          }
          const targetChapter = targetDetails.chapters.find(
            (chapter) => chapter.id === resumePlan.toChapterId
          )
          // Every matched chapter that had a local position gets the counterpart entry.
          for (const pair of plan.pairs) {
            const entry = reading.chapters[chapterKey(from.source?.id ?? '', from.id, pair.fromId)]
            if (entry === undefined) continue
            const chapter = targetDetails.chapters.find((row) => row.id === pair.toId)
            next.chapters[chapterKey(to.source?.id ?? '', to.id, pair.toId)] = {
              ...entry,
              sourceId: to.source?.id ?? '',
              mangaId: to.id,
              chapterId: pair.toId,
              chapterNumber: chapter?.chapterNumber ?? null
            }
          }
          next.chapters[chapterKey(to.source?.id ?? '', to.id, resumePlan.toChapterId)] = {
            sourceId: to.source?.id ?? '',
            mangaId: to.id,
            chapterId: resumePlan.toChapterId,
            chapterNumber: targetChapter?.chapterNumber ?? null,
            pageIndex: resumePlan.pageIndex,
            totalPages: resumePlan.totalPages || (targetChapter?.pageCount ?? 0),
            updatedAt: new Date().toISOString(),
            finished: false
          }
          next.lastByManga[lastKey(to.source?.id ?? '', to.id)] = {
            sourceId: to.source?.id ?? '',
            mangaId: to.id,
            chapterId: resumePlan.toChapterId,
            chapterNumber: targetChapter?.chapterNumber ?? null,
            title: to.title,
            sourceName: to.source?.displayName || to.source?.name
          }
          await replaceReading(next)
          return { ok: true }
        }
      })
    }

    steps.push({
      key: 'library-remove',
      label: `Removing ${from.title} from the old source`,
      run: async () => {
        const result = await api.librarySet({ mangaId: from.id, inLibrary: false })
        return result.ok ? { ok: true } : { ok: false, message: result.error.message }
      }
    })

    return steps
  }, [
    api,
    details.manga,
    favourites.keys,
    plan,
    reading,
    replaceReading,
    sourceIsFavourite,
    target,
    targetDetails
  ])

  const runApply = useCallback(async () => {
    if (target === null || targetDetails === null) return
    setApply({ phase: 'running', label: '' })
    for (const step of applySteps) {
      if (doneSteps.current.has(step.key)) continue
      setApply({ phase: 'running', label: step.label })
      let outcome: { ok: true } | { ok: false; message: string }
      try {
        outcome = await step.run()
      } catch (cause) {
        // A bridge call that rejects must not leave the dialog stuck on "running".
        outcome = { ok: false, message: failureMessage(cause) }
      }
      if (!outcome.ok) {
        setApply({ phase: 'error', label: step.label, message: failureMessage(outcome.message) })
        return
      }
      doneSteps.current.add(step.key)
    }
    toast.success(`Migrated to ${targetDetails.manga.title}`, `Now on ${target.name}.`)
    onMigrated()
    onOpenChange(false)
  }, [applySteps, onMigrated, onOpenChange, target, targetDetails])

  // Esc closes (never while applying); the first control gets focus on open.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  useEffect(() => {
    if (!open) return
    if (step === 'candidate') searchRef.current?.focus()
    else dialogRef.current?.focus()
  }, [open, step])

  if (!open) return null

  const targetTitle = targetDetails?.manga.title ?? ''
  const busy = apply.phase === 'running'

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6"
      onClick={close}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="migrate-title"
        tabIndex={-1}
        data-testid="migrate-dialog"
        className="card flex max-h-[85vh] w-full max-w-2xl flex-col p-5 shadow-2xl outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3">
          <h2 id="migrate-title" className="text-base font-semibold">
            Migrate source
          </h2>
          <span className="text-xs text-text-muted">
            {step === 'source'
              ? '1 · Pick the new source'
              : step === 'candidate'
                ? '2 · Find the title there'
                : '3 · Review and confirm'}
          </span>
        </header>
        <p className="mt-1 text-xs text-text-muted">
          Moving <span className="text-text">{details.manga.title}</span> off{' '}
          {source?.displayName || source?.name || 'its source'}.
        </p>

        {sourcesError !== null && step === 'source' ? (
          <div className="mt-4">
            <ErrorState
              cause={sourcesError}
              onRetry={() => {
                setSourcesError(null)
                setSourcesReload((count) => count + 1)
              }}
            />
          </div>
        ) : null}

        {step === 'source' ? (
          <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
            {sources.length === 0 && sourcesError === null ? (
              <p className="py-6 text-center text-sm text-text-muted">
                No other source is installed. Add one in Extensions first.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {sources.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      data-testid={`migrate-source-${entry.id}`}
                      onClick={() => {
                        setTarget(entry)
                        setQuery('')
                        setResults([])
                        setStep('candidate')
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-card px-3 py-2 text-left text-sm transition-colors hover:bg-surface-raised"
                    >
                      <span className="truncate">{entry.displayName || entry.name}</span>
                      <span className="shrink-0 text-xs text-text-muted">{entry.lang}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : step === 'candidate' ? (
          <div className="mt-4 flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep('source')}
                aria-label="Back to source list"
                className="hit-target flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-card border border-border text-text-muted transition-colors hover:text-text"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
              </button>
              <label className="sr-only" htmlFor="migrate-search">
                Search {target?.displayName || target?.name}
              </label>
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={searchRef}
                  id="migrate-search"
                  data-testid="migrate-search"
                  value={query}
                  onChange={(event) => {
                    const next = event.target.value
                    setQuery(next)
                    if (next.trim() === '') {
                      setResults([])
                      setSearchError(null)
                    }
                  }}
                  placeholder={`Search ${target?.displayName || target?.name || 'the source'}…`}
                  className="field w-full pl-9"
                />
              </div>
            </div>
            {searchError !== null ? (
              <div className="mt-3">
                <ErrorState cause={searchError} onRetry={() => setQuery((text) => text)} />
              </div>
            ) : null}
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
              {searching || loadingTarget ? (
                <p role="status" className="flex items-center gap-2 py-6 text-sm text-text-muted">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  {loadingTarget ? 'Loading chapters…' : 'Searching…'}
                </p>
              ) : results.length === 0 ? (
                <p className="py-6 text-center text-sm text-text-muted">
                  {query.trim() === ''
                    ? 'Type a title to search this source.'
                    : 'No matches. Try another spelling.'}
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {results.map((candidate) => (
                    <li key={candidate.id}>
                      <button
                        type="button"
                        data-testid={`migrate-candidate-${candidate.id}`}
                        onClick={() => pickCandidate(candidate)}
                        className="w-full cursor-pointer rounded-card px-3 py-2 text-left text-sm transition-colors hover:bg-surface-raised"
                      >
                        <span className="block truncate">{candidate.title}</span>
                        {candidate.inLibrary ? (
                          <span className="text-xs text-text-muted">Already in your library</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : plan !== null && targetDetails !== null ? (
          <div className="mt-4 flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto text-sm">
              <p className="font-medium">
                {targetTitle}{' '}
                <span className="font-normal text-text-muted">
                  on {target?.displayName || target?.name}
                </span>
              </p>
              <p className="mt-1 text-text-muted" data-testid="migrate-counts">
                {migrationCounts(plan)}
              </p>

              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
                <dt className="text-text-muted">Read state</dt>
                <dd>
                  {plan.readToMark.length === 0
                    ? 'Nothing read to copy.'
                    : `${plan.readToMark.length} chapters will be marked read.`}
                </dd>
                <dt className="text-text-muted">Resume</dt>
                <dd data-testid="migrate-resume">
                  {plan.resume === null
                    ? 'No resume point to move.'
                    : plan.resume.exact
                      ? `Chapter ${plan.resume.chapterNumber ?? ''} at page ${plan.resume.pageIndex + 1} moves exactly.`
                      : `No exact match for the last chapter; the nearest mapped chapter (${plan.resume.chapterNumber ?? '?'}) is used instead.`}
                </dd>
                <dt className="text-text-muted">Categories</dt>
                <dd>
                  {details.manga.categories.length === 0
                    ? 'None to move.'
                    : details.manga.categories.map((category) => category.name).join(', ')}
                </dd>
                <dt className="text-text-muted">Favourite</dt>
                <dd>{sourceIsFavourite ? 'Moves to the new entry.' : 'Not a favourite.'}</dd>
              </dl>

              {plan.unmatchedFrom.length > 0 ? (
                <p className="mt-4 text-xs text-text-muted">
                  Only here: {plan.unmatchedFrom.length} chapters have no counterpart and keep no
                  state.
                </p>
              ) : null}

              <p className="mt-4 flex items-start gap-2 rounded-card border border-border px-3 py-2 text-xs text-text-muted">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                The last step removes this title from its old source. Cancel keeps everything as it
                is; a failed step can be retried without repeating the ones already done.
              </p>

              {apply.phase === 'error' ? (
                <p role="alert" className="mt-3 text-xs text-danger">
                  {apply.label}: {apply.message}
                </p>
              ) : null}
            </div>

            <footer className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep('candidate')}
                disabled={busy}
                className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="button"
                data-testid="migrate-confirm"
                onClick={() => void runApply()}
                disabled={busy}
                className="btn-primary hit-target flex cursor-pointer items-center gap-2 rounded-pill px-4 text-sm font-semibold disabled:opacity-60"
              >
                {busy ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : apply.phase === 'error' ? null : (
                  <Check className="size-4" aria-hidden="true" />
                )}
                {busy ? apply.label : apply.phase === 'error' ? 'Retry' : 'Migrate'}
              </button>
            </footer>
          </div>
        ) : null}

        <footer className={step === 'preview' ? 'sr-only' : 'mt-4 flex justify-end'}>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
          >
            Cancel
          </button>
        </footer>
      </div>
    </div>
  )
}
