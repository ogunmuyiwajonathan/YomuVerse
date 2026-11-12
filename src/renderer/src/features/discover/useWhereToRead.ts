import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { isAdultLocked, type DiscoverySource } from '@shared/discovery'
import {
  applyResult,
  startCheck,
  type CheckState
} from '@shared/discover/panel'
import type { DiscoverTitle, SourceMatchResult } from '@shared/discover/types'
import { lastKey } from '@shared/reading'
import { useSettings } from '@/store/settings'

/**
 * FR-DSC-19: check the **installed** sources for one title, one source at a time.
 *
 * Each source is a separate IPC call, so the panel paints an answer the moment it lands and a slow
 * source never holds the others back. Three calls run at once — enough to feel quick without
 * turning a ten-extension install into ten simultaneous site requests. Results are cached for the
 * session so going back and forth between the title page and Discover does not re-search.
 *
 * Only installed sources are ever asked. The extension catalogue lists extensions, not their
 * titles, so nothing here can name a source the user has not installed (FR-DSC-19/22).
 */

const CONCURRENCY = 3
const SOURCE_TIMEOUT_MS = 20_000
const resultCache = new Map<string, SourceMatchResult>()

export type SourcesState = 'loading' | 'ready' | 'failed' | 'none'

export interface WhereToRead {
  readonly state: CheckState
  readonly sources: readonly DiscoverySource[]
  readonly sourcesState: SourcesState
  /** Sources that answered with a failure, re-runnable on their own. */
  retry(): void
}

function withTimeout<T>(work: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), SOURCE_TIMEOUT_MS)
    void work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(fallback)
      }
    )
  })
}

export function useWhereToRead(title: DiscoverTitle | null, adult: boolean): WhereToRead {
  const reading = useSettings((state) => state.reading)
  const [sources, setSources] = useState<readonly DiscoverySource[]>([])
  const [sourcesState, setSourcesState] = useState<SourcesState>('loading')
  /** The title whose source list is already loaded; anything else is still "loading" by derivation. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [state, setState] = useState<CheckState>({ status: 'idle', results: [], pending: 0 })
  const generation = useRef(0)

  const titles = useMemo(() => {
    if (!title) return []
    return [title.title, ...title.altTitles]
      .map((value) => value.trim())
      .filter((value) => value !== '')
      .slice(0, 8)
  }, [title])

  const decorate = useCallback(
    (result: SourceMatchResult): SourceMatchResult => {
      if (result.status !== 'found') return result
      return {
        ...result,
        candidates: result.candidates.map((candidate) => {
          const chapterNumber =
            candidate.mangaId === undefined
              ? null
              : (reading.lastByManga[lastKey(candidate.sourceId, candidate.mangaId)]?.chapterNumber ??
                null)
          return { ...candidate, progressChapter: chapterNumber }
        })
      }
    },
    [reading]
  )

  const run = useCallback(
    (list: readonly DiscoverySource[]) => {
      if (!title || list.length === 0) {
        setState({ status: 'done', results: [], pending: 0 })
        return
      }
      const gen = ++generation.current
      const keyOf = (source: DiscoverySource) => `${title.id}|${source.id}|${titles.join('|')}`

      // Seed answers already known this session, then ask only the rest.
      let seeded = startCheck(list.map((source) => source.id))
      for (const source of list) {
        const cached = resultCache.get(keyOf(source))
        if (cached) seeded = applyResult(seeded, decorate(cached))
      }
      setState(seeded)

      const todo = list.filter((source) => !resultCache.has(keyOf(source)))
      let next = 0

      const worker = async (): Promise<void> => {
        while (next < todo.length) {
          const source = todo[next++]
          const response = await withTimeout<SourceMatchResult>(
            window.api
              .discoveryCheckSource({
                sourceId: source.id,
                sourceName: source.displayName,
                titles
              })
              .then((result) =>
                result.ok
                  ? result.data
                  : {
                      sourceId: source.id,
                      sourceName: source.displayName,
                      status: 'error' as const,
                      candidates: [],
                      message: result.error.message
                    }
              )
              .catch(() => ({
                sourceId: source.id,
                sourceName: source.displayName,
                status: 'error' as const,
                candidates: [],
                message: 'This source could not be checked.'
              })),
            {
              sourceId: source.id,
              sourceName: source.displayName,
              status: 'error',
              candidates: [],
              message: 'This source took too long to answer.'
            }
          )
          if (gen !== generation.current) return
          const decorated = decorate(response)
          if (decorated.status !== 'error') resultCache.set(keyOf(source), decorated)
          setState((current) => applyResult(current, decorated))
        }
      }

      void Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, todo.length) }, () => worker())
      )
    },
    [title, titles, decorate]
  )

  useEffect(() => {
    if (!title) return
    let cancelled = false
    const titleId = title.id
    void window.api
      .discoverySources()
      .then((result) => {
        if (cancelled) return
        setLoadedFor(titleId)
        if (!result.ok) {
          setSourcesState('failed')
          return
        }
        const visible = result.data
          .filter((source) => !isAdultLocked(source.contentWarning, adult))
          .sort((a, b) => a.displayName.localeCompare(b.displayName))
        setSources(visible)
        setSourcesState(visible.length === 0 ? 'none' : 'ready')
        run(visible)
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedFor(titleId)
          setSourcesState('failed')
        }
      })
    return () => {
      cancelled = true
      generation.current += 1
    }
  }, [title, adult, run])

  const retry = useCallback(() => {
    if (!title) return
    const failed = state.results.filter((result) => result.status === 'error')
    for (const result of failed) {
      const source = sources.find((row) => row.id === result.sourceId)
      if (source) resultCache.delete(`${title.id}|${source.id}|${titles.join('|')}`)
    }
    run(sources)
  }, [title, state.results, sources, titles, run])

  return {
    state,
    sources,
    sourcesState: title !== null && loadedFor !== title.id ? 'loading' : sourcesState,
    retry
  }
}
