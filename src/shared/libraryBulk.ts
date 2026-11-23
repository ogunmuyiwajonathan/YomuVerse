/**
 * FR-LIB-09: library-wide actions, one engine write at a time.
 *
 * The engine's library patch takes a single manga id, so a bulk action is a sequence of ordinary
 * writes — never one invented batch call. Sequential on purpose: a hundred parallel patches would
 * hammer the engine's SQLite writer, and the order makes a partial failure legible ("removed 7,
 * 2 refused") instead of a race. Every id that landed is returned so the caller can offer an Undo
 * that restores exactly those, and every refusal keeps its own message.
 */

export interface BulkToggleFailure {
  readonly mangaId: number
  readonly message: string
}

export interface BulkToggleOutcome {
  /** Ids the engine confirmed, in request order — the Undo list. */
  readonly landed: readonly number[]
  readonly failed: readonly BulkToggleFailure[]
}

export type LibraryToggle = (
  mangaId: number,
  inLibrary: boolean
) => Promise<{ readonly ok: boolean; readonly error?: { readonly message: string } }>

export async function bulkSetLibrary(
  ids: readonly number[],
  inLibrary: boolean,
  toggle: LibraryToggle
): Promise<BulkToggleOutcome> {
  const landed: number[] = []
  const failed: BulkToggleFailure[] = []
  for (const mangaId of ids) {
    try {
      const result = await toggle(mangaId, inLibrary)
      if (result.ok) landed.push(mangaId)
      else failed.push({ mangaId, message: result.error?.message ?? 'The engine refused.' })
    } catch (error) {
      failed.push({
        mangaId,
        message: error instanceof Error ? error.message : 'The engine did not answer.'
      })
    }
  }
  return { landed, failed }
}

/** The toast line for a bulk result: what landed, and honestly what did not. */
export function bulkToggleSummary(outcome: BulkToggleOutcome, verb: string): string {
  const n = outcome.landed.length
  const base = n === 1 ? `${verb} 1 title` : `${verb} ${n} titles`
  if (outcome.failed.length === 0) return base
  return `${base}; ${outcome.failed.length} refused`
}
