/**
 * Extension catalogue and repo management (Stage 2, FR-EXT-01..08).
 *
 * Plain data only: every shape here crosses the IPC boundary, so no Node or engine types.
 * The engine is the source of truth for what is installed; `settings.json` is the source of
 * truth for which repos the user chose (SYS-11/SYS-12).
 */

/** FR-EXT-01/02: one row of the engine's catalogue, installed or merely offered. */
export interface ExtensionSummary {
  readonly pkgName: string
  readonly name: string
  readonly lang: string
  readonly versionName: string
  readonly isInstalled: boolean
  readonly hasUpdate: boolean
  readonly isObsolete: boolean
  readonly isNsfw: boolean
  /** Engine-relative or absolute icon URL; null when the store has none. */
  readonly iconUrl: string | null
  readonly storeIndexUrl: string | null
  readonly storeName: string | null
}

/** One configured repo, as cached by the engine. The URL is the identity. */
export interface RepoSummary {
  readonly indexUrl: string
  readonly name: string
  readonly extensionCount: number
}

export interface ExtensionsView {
  readonly repos: readonly RepoSummary[]
  readonly extensions: readonly ExtensionSummary[]
}

/** FR-EXT-02/03: install, update and uninstall are one mutation with a different patch. */
export type ExtensionAction = 'install' | 'update' | 'uninstall'

export const EXTENSION_ACTIONS: readonly ExtensionAction[] = ['install', 'update', 'uninstall']

/**
 * FR-DSC-19: extensions that could add a source the user has not installed, offered as plain
 * suggestions. They are never installed from here — the panel only links to Extensions, because
 * installing runs untrusted extension code and must stay an explicit, separate decision.
 *
 * NSFW entries stay hidden unless the 18+ switch is on, and obsolete entries are never offered.
 */
export function suggestExtensions(
  extensions: readonly ExtensionSummary[],
  options: { readonly adult: boolean; readonly limit?: number }
): readonly ExtensionSummary[] {
  const { adult, limit = 4 } = options
  return extensions
    .filter((ext) => !ext.isInstalled && !ext.isObsolete && (adult || !ext.isNsfw))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, limit)
}
