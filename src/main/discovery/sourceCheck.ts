/**
 * The real "Where to read it" check (FR-DSC-19): ask **one installed source** whether it has a
 * title, and answer in the panel's vocabulary.
 *
 * The renderer drives one call per source, so results stream in as each answers and a slow source
 * never blocks the others. Search runs across the title and its alternate names, and the best
 * match wins: an exact normalised title beats a prefix/contains match, which beats whatever the
 * source happened to list first. A source that errors says so; it is never reported as "not found".
 */
import {
  EngineNetworkError,
  EngineStaleSourceError,
  EngineTimeoutError,
  type EngineClient
} from '@main/engine/client'
import { failure, success, type DiscoveryResult } from '@shared/discovery'
import type { SourceCandidate, SourceMatchResult } from '@shared/discover/types'

export interface SourceCheckRequest {
  readonly sourceId: string
  readonly sourceName: string
  readonly titles: readonly string[]
}

export interface SourceCheckOptions {
  withClient<T>(work: (client: EngineClient) => Promise<T>): Promise<T>
}

export interface SourceCheckService {
  check(request: SourceCheckRequest): Promise<DiscoveryResult<SourceMatchResult>>
}

/** Case, punctuation, spacing and diacritics folded away; the source's own punctuation kept out. */
export function normaliseTitle(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** 3 = same title, 2 = one contains the other, 1 = the source's first row, 0 = no use. */
export function matchScore(query: string, candidate: string): number {
  const a = normaliseTitle(query)
  const b = normaliseTitle(candidate)
  if (a === '' || b === '') return 0
  if (a === b) return 3
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  if (long.includes(short) && short.length >= Math.max(3, Math.ceil(long.length * 0.6))) return 2
  return 0
}

/** The only two fields the check needs from a search row; browse rows and details both fit. */
interface SearchRow {
  readonly id: number
  readonly title: string
}

function bestMatch(
  titles: readonly string[],
  rows: readonly SearchRow[]
): { manga: SearchRow; score: number } | null {
  let best: { manga: SearchRow; score: number } | null = null
  for (const row of rows) {
    for (const title of titles) {
      const score = matchScore(title, row.title)
      if (score > (best?.score ?? 0)) best = { manga: row, score }
    }
  }
  // A search that returned rows but none close enough is still a likely match — the source's
  // title often differs in punctuation or an added subtitle. Take its first row at score 1.
  if (!best && rows.length > 0) return { manga: rows[0], score: 1 }
  return best
}

function failureMessage(error: unknown): string {
  if (error instanceof EngineTimeoutError) return 'This source took too long to answer.'
  if (error instanceof EngineNetworkError) return 'This source could not be reached.'
  if (error instanceof EngineStaleSourceError) return 'This source is no longer installed.'
  return 'This source could not be checked.'
}

export function createSourceCheckService(options: SourceCheckOptions): SourceCheckService {
  return {
    async check(request: SourceCheckRequest): Promise<DiscoveryResult<SourceMatchResult>> {
      const titles = request.titles
        .map((title) => title.trim())
        .filter((title) => title !== '')
        .slice(0, 8)
      if (titles.length === 0) {
        return failure('failed', 'That title has no name to search with.')
      }

      try {
        const result = await options.withClient(async (client) => {
          let best: { manga: SearchRow; score: number } | null = null
          for (const title of titles) {
            const page = await client.fetchSourceManga({
              source: request.sourceId,
              type: 'SEARCH',
              page: 1,
              query: title
            })
            const candidate = bestMatch([title], page.mangas)
            if (candidate && candidate.score > (best?.score ?? 0)) best = candidate
            if (best && best.score === 3) break
          }
          return best
        })

        if (!result) {
          return success({
            sourceId: request.sourceId,
            sourceName: request.sourceName,
            status: 'not-found',
            candidates: []
          })
        }

        const candidate: SourceCandidate = {
          sourceId: request.sourceId,
          sourceName: request.sourceName,
          sourceMangaKey: String(result.manga.id),
          mangaId: result.manga.id,
          title: result.manga.title,
          chapterCount: 0,
          progressChapter: null
        }
        return success({
          sourceId: request.sourceId,
          sourceName: request.sourceName,
          status: 'found',
          candidates: [candidate]
        })
      } catch (error) {
        return success({
          sourceId: request.sourceId,
          sourceName: request.sourceName,
          status: 'error',
          candidates: [],
          message: failureMessage(error)
        })
      }
    }
  }
}
