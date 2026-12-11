import type { BrowseManga, BrowsePage, DiscoveryResult } from '@shared/discovery'

import { createLimiter } from '@/features/discover/lazyQueue'

/**
 * FR-BRW-06: one query, every installed source, at most three answers in flight.
 *
 * The screen owns the request and the state; this module owns the fan-out. It is deliberately
 * framework-free — the same reason `discover/lazyQueue` is — so the three rules the feature is
 * judged on are plain promise tests in Node rather than a mounted component:
 *
 *  - the concurrency cap holds no matter how many sources are installed;
 *  - one source rejecting is a row of its own, never a failed run, and never waits on or blocks
 *    the others (each group is settled by its own promise);
 *  - a retry is just another run over one target, so it can only touch that group.
 */
export const GLOBAL_SEARCH_CONCURRENCY = 3

/** The source names are labels the groups are rendered with; ids are the state keys. */
export interface GlobalSearchTarget {
  readonly id: string
  readonly name: string
}

export type GlobalSearchStatus = 'loading' | 'ok' | 'error'

export interface GlobalSearchGroup {
  readonly sourceId: string
  readonly status: GlobalSearchStatus
  /** Rows for `ok`; every other status keeps an empty list so the shape never changes. */
  readonly mangas: readonly BrowseManga[]
  /** The raw text, for `describeFailure` and the log — never rendered as-is (NFR-05). */
  readonly error: string | null
}

export type GlobalSearchGroups = Record<string, GlobalSearchGroup>

/** The screen's one request per source: same bridge call Browse already makes. */
export type GlobalSearchCall = (
  target: GlobalSearchTarget
) => Promise<DiscoveryResult<BrowsePage>>

/** Every group starts here, and a retry puts exactly one group back here. */
export function loadingGroup(sourceId: string): GlobalSearchGroup {
  return { sourceId, status: 'loading', mangas: [], error: null }
}

/**
 * What a fresh run begins with: one loading group per target, in target order, and nothing from
 * the previous query. The screen replaces its whole record with this before asking anything.
 */
export function initialGroups(targets: readonly GlobalSearchTarget[]): GlobalSearchGroups {
  const groups: GlobalSearchGroups = {}
  for (const target of targets) groups[target.id] = loadingGroup(target.id)
  return groups
}

/** IPC cannot carry error classes, so a thrown cause arrives as text or an Error-shaped object. */
function messageOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message
  if (typeof cause === 'string') return cause
  if (cause !== null && typeof cause === 'object' && 'message' in cause) {
    return String((cause as { message: unknown }).message)
  }
  return String(cause ?? '')
}

/**
 * First row wins: a source that repeats a title inside one answer (paging overlap, a flaky
 * listing) shows it once, in its first place — never as a duplicate row with a colliding key.
 * The same title from *different* sources stays: groups are per-source by design (FR-BRW-06).
 */
export function dedupeMangas(mangas: readonly BrowseManga[]): readonly BrowseManga[] {
  const seen = new Set<number>()
  const out: BrowseManga[] = []
  for (const manga of mangas) {
    if (seen.has(manga.id)) continue
    seen.add(manga.id)
    out.push(manga)
  }
  return out
}

/**
 * Ask `targets` the same question, at most `concurrency` at a time, and report each answer as its
 * own group. Always resolves: a source that rejects or answers `{ok: false}` produces an `error`
 * group while every other group keeps settling on its own schedule.
 *
 * `onGroup` is called once per target, with no ordering guarantee beyond the cap — the screen
 * keys state by `sourceId`, so arrival order does not matter.
 */
export async function runGlobalSearch(
  targets: readonly GlobalSearchTarget[],
  call: GlobalSearchCall,
  onGroup: (group: GlobalSearchGroup) => void,
  concurrency: number = GLOBAL_SEARCH_CONCURRENCY
): Promise<void> {
  const limiter = createLimiter(concurrency)
  await Promise.all(
    targets.map((target) =>
      limiter.run(async () => {
        let group: GlobalSearchGroup
        try {
          const answer = await call(target)
          group = answer.ok
            ? { sourceId: target.id, status: 'ok', mangas: dedupeMangas(answer.data.mangas), error: null }
            : { sourceId: target.id, status: 'error', mangas: [], error: answer.error.message }
        } catch (cause) {
          group = { sourceId: target.id, status: 'error', mangas: [], error: messageOf(cause) }
        }
        onGroup(group)
      })
    )
  )
}
