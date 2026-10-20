/**
 * Repo reconciliation (Stage 1a, SYS-11/SYS-12, D-02, FR-EXT-04a).
 *
 * `settings.json` owns the list of extension repos; the engine's copy is a **cache**. On every
 * launch, after the engine is ready, any configured repo the engine does not have is added back.
 *
 * The direction is deliberate: this only **adds**. Removing a store in the engine deletes the
 * extensions that came from it, and until the Extensions screen can show that consequence
 * (Stage 2), a launch must not decide it for the user. The `removeExtensionStore` operation
 * exists in the client for that screen, not for this reconciler.
 *
 * One bad URL never blocks the others and never fails the engine: it is reported and skipped.
 *
 * FR-EXT-04a fixes the validation the app performs: HTTPS, a well-formed URL, and a non-empty
 * path. The app does not fetch or parse the index — that is the engine's job.
 */

import type { EngineExtensionStore } from './client'

export interface ReconcileRepoFailure {
  readonly url: string
  readonly reason: string
}

export interface ReconcileReposResult {
  /** Distinct, validated-or-not URLs settings asked for. */
  readonly configured: number
  readonly alreadyPresent: readonly string[]
  readonly added: readonly string[]
  readonly failed: readonly ReconcileRepoFailure[]
}

/** The two operations reconciliation needs; `EngineClient` satisfies it. */
export interface RepoStoreClient {
  extensionStores(): Promise<readonly EngineExtensionStore[]>
  addExtensionStore(indexUrl: string): Promise<void>
}

/** A canonical form for comparison only — the engine is still given the user's URL shape. */
export function canonicalRepoUrl(value: string): string {
  try {
    return new URL(value.trim()).href
  } catch {
    return value.trim()
  }
}

/** null when usable; otherwise the reason, in the words the user will see. */
export function repoUrlProblem(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed === '') return 'empty URL'

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return 'not a valid URL'
  }

  if (url.protocol !== 'https:') return 'must use https'
  if (url.hostname === '') return 'must name a host'
  if (url.pathname === '' || url.pathname === '/') {
    return 'must point at an index file, not a site root'
  }
  return null
}

/** Trim, drop blanks, and collapse duplicates that differ only in URL spelling. */
export function normalizeRepos(repos: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of repos) {
    const url = raw.trim()
    if (url === '') continue
    const key = canonicalRepoUrl(url)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(url)
  }
  return out
}

/**
 * Add every configured store the engine is missing. Listing errors propagate (the engine is
 * unreachable or rejecting auth, which the caller must know); add errors are per-URL failures.
 */
export async function reconcileRepos(
  client: RepoStoreClient,
  repos: readonly string[]
): Promise<ReconcileReposResult> {
  const configured = normalizeRepos(repos)
  const present = new Set((await client.extensionStores()).map((store) => canonicalRepoUrl(store.indexUrl)))

  const alreadyPresent: string[] = []
  const added: string[] = []
  const failed: ReconcileRepoFailure[] = []

  for (const url of configured) {
    const problem = repoUrlProblem(url)
    if (problem !== null) {
      failed.push({ url, reason: problem })
      continue
    }

    const key = canonicalRepoUrl(url)
    if (present.has(key)) {
      alreadyPresent.push(url)
      continue
    }

    try {
      // The canonical form keeps the engine's copy stable even if settings had a spelling variant.
      await client.addExtensionStore(key)
      // The engine may not list it synchronously; remember it so a duplicate in settings cannot
      // produce a second add in the same run.
      present.add(key)
      added.push(url)
    } catch (error) {
      failed.push({ url, reason: error instanceof Error ? error.message : String(error) })
    }
  }

  return { configured: configured.length, alreadyPresent, added, failed }
}
