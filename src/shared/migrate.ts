/**
 * FR-DET-12: moving one title from source A to source B.
 *
 * Pure planning only. The dialog fetches both chapter lists (and the local progress), hands them
 * here, and applies the returned plan through the existing bridge calls. Keeping the matching
 * rules here means the preview and the apply step can never disagree: the preview renders exactly
 * what `planMigration` returned, and the apply step consumes that same plan.
 *
 * Matching is deliberately conservative:
 *  1. by chapter number, when both sides publish one (12.5 pairs with 12.5);
 *  2. otherwise by normalised chapter name, exact equality only;
 *  3. everything left over is unmatched and listed as such.
 * A pair is never invented from proximity alone.
 */

import type { DiscoveryChapter } from './discovery'

export interface MigrationPair {
  readonly fromId: number
  readonly toId: number
  /** The number both sides agreed on; null when the match was by name. */
  readonly number: number | null
  readonly how: 'number' | 'name'
}

export interface MigrationResume {
  readonly fromChapterId: number
  readonly toChapterId: number
  readonly pageIndex: number
  readonly totalPages: number
  /** The from-side chapter's number, so the preview can name it. */
  readonly chapterNumber: number | null
  /** False when the exact chapter had no counterpart and the nearest mapped chapter is used. */
  readonly exact: boolean
}

export interface MigrationPlan {
  readonly pairs: readonly MigrationPair[]
  /** From-side chapters with no counterpart on the target. */
  readonly unmatchedFrom: readonly DiscoveryChapter[]
  /** Target chapters the source side does not have. */
  readonly unmatchedTo: readonly DiscoveryChapter[]
  /** Target chapter ids to mark read, in target chapter order. */
  readonly readToMark: readonly number[]
  /** Where to resume on the target, or null when there was no resume point or no pair. */
  readonly resume: MigrationResume | null
}

export interface MigrationInput {
  readonly from: readonly DiscoveryChapter[]
  readonly to: readonly DiscoveryChapter[]
  /**
   * From-side chapters already read: the engine's flag plus any local progress. Defaults to
   * every from-chapter whose own `isRead` is true.
   */
  readonly readFromIds?: readonly number[]
  /** Where the reader left off on the from side, if anywhere. */
  readonly resume?: {
    readonly chapterId: number
    readonly pageIndex: number
    readonly totalPages: number
  } | null
}

/** Case and whitespace never make two chapter names different; punctuation might, so it stays. */
function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

function hasNumber(chapter: DiscoveryChapter): chapter is DiscoveryChapter & {
  chapterNumber: number
} {
  return chapter.chapterNumber !== null && Number.isFinite(chapter.chapterNumber)
}

export function planMigration(input: MigrationInput): MigrationPlan {
  const { from, to } = input
  const used = new Set<number>()
  const matchedFrom = new Set<number>()
  const pairs: MigrationPair[] = []

  // 1) By chapter number. Duplicates pair in list order, one for one.
  const byNumber = new Map<number, DiscoveryChapter[]>()
  for (const chapter of to) {
    if (!hasNumber(chapter)) continue
    const list = byNumber.get(chapter.chapterNumber)
    if (list) list.push(chapter)
    else byNumber.set(chapter.chapterNumber, [chapter])
  }
  for (const chapter of from) {
    if (!hasNumber(chapter)) continue
    const target = byNumber.get(chapter.chapterNumber)?.find((c) => !used.has(c.id))
    if (target === undefined) continue
    used.add(target.id)
    matchedFrom.add(chapter.id)
    pairs.push({
      fromId: chapter.id,
      toId: target.id,
      number: chapter.chapterNumber,
      how: 'number'
    })
  }

  // 2) By name for whatever number matching left over.
  const byName = new Map<string, DiscoveryChapter[]>()
  for (const chapter of to) {
    if (used.has(chapter.id)) continue
    const key = normalizeName(chapter.name)
    if (key === '') continue
    const list = byName.get(key)
    if (list) list.push(chapter)
    else byName.set(key, [chapter])
  }
  for (const chapter of from) {
    if (matchedFrom.has(chapter.id)) continue
    const key = normalizeName(chapter.name)
    const target = key === '' ? undefined : byName.get(key)?.find((c) => !used.has(c.id))
    if (target === undefined) continue
    used.add(target.id)
    matchedFrom.add(chapter.id)
    pairs.push({ fromId: chapter.id, toId: target.id, number: null, how: 'name' })
  }

  const unmatchedFrom = from.filter((chapter) => !matchedFrom.has(chapter.id))
  const unmatchedTo = to.filter((chapter) => !used.has(chapter.id))

  // Read state: a matched chapter that was read marks its counterpart read, never the reverse.
  const readFrom = new Set(
    input.readFromIds ?? from.filter((chapter) => chapter.isRead).map((chapter) => chapter.id)
  )
  const readTargets = new Set(pairs.filter((pair) => readFrom.has(pair.fromId)).map((p) => p.toId))
  const readToMark = to.filter((chapter) => readTargets.has(chapter.id)).map((chapter) => chapter.id)

  // Resume: the exact counterpart first; otherwise the nearest mapped chapter at or below the
  // from-side number (the chapter the reader is most likely to have finished), else the lowest.
  const resumeIn = input.resume ?? null
  let resume: MigrationResume | null = null
  if (resumeIn !== null) {
    const fromChapter = from.find((chapter) => chapter.id === resumeIn.chapterId)
    const number = fromChapter?.chapterNumber ?? null
    const exact = pairs.find((pair) => pair.fromId === resumeIn.chapterId)
    let picked = exact
    if (picked === undefined && pairs.length > 0) {
      const numberByFrom = new Map(from.map((chapter) => [chapter.id, chapter.chapterNumber]))
      const candidates = pairs
        .map((pair) => ({ pair, n: numberByFrom.get(pair.fromId) ?? null }))
        .filter((entry): entry is { pair: MigrationPair; n: number } => {
          return entry.n !== null && Number.isFinite(entry.n)
        })
        .sort((a, b) => a.n - b.n)
      if (number !== null && Number.isFinite(number)) {
        const atOrBelow = candidates.filter((entry) => entry.n <= number).at(-1)
        picked = (atOrBelow ?? candidates[0])?.pair
      } else {
        picked = candidates[0]?.pair
      }
    }
    if (picked !== undefined) {
      resume = {
        fromChapterId: resumeIn.chapterId,
        toChapterId: picked.toId,
        pageIndex: resumeIn.pageIndex,
        totalPages: resumeIn.totalPages,
        chapterNumber: number,
        exact: exact !== undefined
      }
    }
  }

  return { pairs, unmatchedFrom, unmatchedTo, readToMark, resume }
}

/** `12 matched · 3 only here · 1 only there` for the preview, all facts from the plan. */
export function migrationCounts(plan: MigrationPlan): string {
  const parts = [
    `${plan.pairs.length} matched`,
    `${plan.unmatchedFrom.length} only here`,
    `${plan.unmatchedTo.length} only there`
  ]
  return parts.join(' · ')
}
