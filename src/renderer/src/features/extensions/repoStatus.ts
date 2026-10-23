/**
 * The three honest things a repo row can say (FR-EXT-04).
 *
 * The engine exposes a per-store extension count, not per-store progress or errors. So
 * "Fetching" is the in-flight sweep, and "couldn't fetch" is that sweep failing. A bare `0` is
 * never rendered: either the catalogue has not been listed yet, or this store really lists
 * nothing — two different situations that need different actions.
 */

export type RepoStateKind = 'fetching' | 'indexed' | 'empty' | 'not-indexed' | 'failed'

export interface RepoState {
  readonly kind: RepoStateKind
  readonly label: string
}

export function countLabel(count: number): string {
  return count === 1 ? '1 extension' : `${count} extensions`
}

export function repoState(args: {
  count: number
  catalogueTotal: number
  syncing: boolean
  syncFailed: boolean
}): RepoState {
  if (args.syncing) return { kind: 'fetching', label: 'Fetching…' }
  if (args.count > 0) return { kind: 'indexed', label: countLabel(args.count) }
  if (args.syncFailed) return { kind: 'failed', label: 'Couldn’t fetch this repo — try again' }
  if (args.catalogueTotal === 0) {
    return {
      kind: 'not-indexed',
      label: 'Not indexed yet — refresh to fetch this store’s list'
    }
  }
  return { kind: 'empty', label: 'No extensions in this store' }
}
