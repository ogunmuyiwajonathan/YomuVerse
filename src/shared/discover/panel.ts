import type { SourceMatchResult } from './types'

/**
 * The phase-2 "Where to read it" state machine (FR-DSC-19) — pure, so the demo preview and the
 * later real panel cannot disagree about what "still checking" means.
 *
 * The rule that matters: answers are applied **one source at a time**. A source that takes nine
 * seconds does not hold the others back, and the panel never flips back to a spinner once a
 * result has landed. The panel is "done" only when every source it asked has answered.
 */
export type CheckStatus = 'idle' | 'checking' | 'done'

export interface CheckState {
  readonly status: CheckStatus
  readonly results: readonly SourceMatchResult[]
  /** Sources still to answer. Reaches zero before `status` becomes `done`. */
  readonly pending: number
}

export function startCheck(sourceIds: readonly string[]): CheckState {
  if (sourceIds.length === 0) return { status: 'done', results: [], pending: 0 }
  return { status: 'checking', results: [], pending: sourceIds.length }
}

/**
 * Merge one source's answer. A repeated answer for the same source replaces the old one instead
 * of counting twice, so a retried source cannot push `pending` below zero.
 */
export function applyResult(state: CheckState, result: SourceMatchResult): CheckState {
  const existing = state.results.findIndex((r) => r.sourceId === result.sourceId)
  const results =
    existing === -1
      ? [...state.results, result]
      : state.results.map((r) => (r.sourceId === result.sourceId ? result : r))
  const pending = existing === -1 ? Math.max(0, state.pending - 1) : state.pending
  return { status: pending === 0 ? 'done' : 'checking', results, pending }
}

export function cancelCheck(state: CheckState): CheckState {
  return { ...state, status: 'done', pending: 0 }
}

export type CheckOutcome = 'idle' | 'checking' | 'found' | 'not-found' | 'error'

/**
 * What the panel says at the top, derived — never stored.
 *
 * A found result wins immediately, even while other sources are still answering: the panel's job
 * is to give the user somewhere to read, and holding a confirmed "Read on…" behind a slow third
 * source would be worse than the truth. "Not found" is only allowed once every asked source has
 * answered; until then an unfound result means "still checking", not "no".
 */
export function checkOutcome(state: CheckState): CheckOutcome {
  if (state.status === 'idle') return 'idle'
  if (state.results.some((r) => r.status === 'found')) return 'found'
  if (state.status === 'checking') return 'checking'
  if (state.results.length > 0 && state.results.every((r) => r.status === 'error')) return 'error'
  return 'not-found'
}

/** Flattened found candidates, in the order the sources answered. */
export function foundCandidates(state: CheckState) {
  return state.results.flatMap((result) =>
    result.status === 'found' ? result.candidates : []
  )
}

/**
 * The engine always lists its own local library as a source (id `"0"`, package
 * `eu.kanade.tachiyomi.source.local`). It only holds the user's own files, so a catalogue check on
 * it answers "not in this source" for almost every title - a row that says nothing.
 */
export function isLocalSourcePackage(pkgName: string): boolean {
  return pkgName === 'eu.kanade.tachiyomi.source.local' || pkgName.endsWith('.source.local')
}

/**
 * Drop a local-library row that has no candidates (owner, 2026-11-15). It is filtered rather than
 * never asked: a title the user put in the local source themselves must still show its Read button,
 * and every other source's row stays, so "Not in this source" still tells the user something.
 */
export function withoutEmptyLocalRows(
  results: readonly SourceMatchResult[],
  localSourceIds: ReadonlySet<string>
): SourceMatchResult[] {
  return results.filter(
    (result) => result.candidates.length > 0 || !localSourceIds.has(result.sourceId)
  )
}
