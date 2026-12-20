/**
 * Setup and storage contracts shared by main, preload and renderer (Stage 1b/1c).
 *
 * Every value here crosses the IPC boundary, so it is plain data only: no Node types, no
 * `Date` objects. Filesystem work lives in `src/main/data/`.
 */

/** FR-SETUP-02: where the two user-visible folders currently point. */
export interface SetupInfo {
  /** The resolved Data folder (honours `data-location.json`). */
  readonly dataDir: string
  /** The effective Downloads folder: the saved choice, or `<dataDir>/downloads`. */
  readonly downloadsDir: string
  /** True when the Data folder is not Electron's default `userData`. */
  readonly customDataDir: boolean
}

/** FR-SETUP-02: free space and a real write check, not just `fs.access`. */
export interface FolderCheck {
  readonly path: string
  readonly ok: boolean
  readonly writable: boolean
  readonly freeBytes: number
  readonly totalBytes: number
  /** Human-readable reason when `ok` is false, otherwise null. */
  readonly message: string | null
}

/** FR-SETUP-04: the list after saving; invalid URLs are reported, valid ones kept. */
export interface SetupReposResult {
  readonly repos: readonly string[]
  readonly rejected: readonly { readonly url: string; readonly reason: string }[]
}

/** FR-DATA-04: the five categories the panel shows, plus the drive the Data folder is on. */
export interface StorageUsage {
  readonly dataDir: string
  readonly downloadsDir: string
  /** YomuVerse SQLite + the engine's library database. */
  readonly libraryBytes: number
  readonly downloadsBytes: number
  /** Installed engine extensions (`.jar` files under `<Data>/engine/extensions`). */
  readonly extensionsBytes: number
  /** Engine-owned temporary caches, measured where the engine writes them. */
  readonly pageCacheBytes: number
  readonly coverCacheBytes: number
  readonly totalBytes: number
  readonly freeBytes: number
  readonly totalDiskBytes: number
  /** Epoch ms, so the UI can say how old the measurement is. */
  readonly measuredAt: number
}

/** Answer to "clear the cover caches": what went away, and the fresh measurement. */
export interface ClearCoversResult {
  readonly freedBytes: number
  readonly usage: StorageUsage
}

/**
 * FR-EXT-04a: null when a repo URL is usable; otherwise the reason, in the words the user sees.
 *
 * Shared so the wizard can reject a bad URL as it is typed and the main process applies the exact
 * same rule when the list is saved — one rule, one wording, whichever side reports it.
 */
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

/**
 * FR-SETUP-04: the extension stores preloaded in the first-run wizard.
 *
 * Every URL below was fetched live on 2026-12-20 and answered 200 with a real protobuf index
 * (`index.pb`): Keiyoushi is the main community store (1,731 extensions); Yūzōnō mirrors it and
 * adds its own two extensions; MarBou's MHRepo is an independent store with 21 extensions of
 * its own. These are built in so a fresh install lists three working stores with a real
 * catalogue even when the local, git-ignored `seed-repos.json` file is absent (owner request,
 * 2026-12-20). A local `seed-repos.json` can still add more stores; its entries are merged
 * after these.
 */
export const DEFAULT_SEED_REPOS: readonly string[] = [
  'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.pb',
  'https://raw.githubusercontent.com/cuong-tran/manga-repo/repo/index.pb',
  'https://raw.githubusercontent.com/marbou92/MHRepo/main/index.pb'
]

export const BYTES_PER_GB = 1024 ** 3

/** One decimal place is enough for a storage panel; exact bytes stay in the contract. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes >= BYTES_PER_GB) return `${(bytes / BYTES_PER_GB).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}
