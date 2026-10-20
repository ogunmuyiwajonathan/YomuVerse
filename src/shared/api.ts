/** The typed contract exposed to the renderer as `window.api` (SYS-07). */

import type { Settings } from '@shared/settings'
import type { EngineStatusView } from '@shared/engine'

export type PickedFolder =
  | { readonly kind: 'picked'; readonly path: string }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'failed'; readonly message: string }

export interface AppApi {
  /** App version from Electron, not from package.json (FR-ABOUT-01). */
  getVersion(): Promise<string>
  /** Native folder picker (FR-SYS-06). */
  pickFolder(title?: string): Promise<PickedFolder>
  /** Validated `settings.json` read (SRS 5.5, DAT-03). Returns the full settings object. */
  settingsGet(): Promise<Settings>
  /** Merge a patch into `settings.json` atomically; resolves with the saved settings. */
  settingsSet(patch: Partial<Settings>): Promise<Settings>
  /** Round-trip channel proving the bridge works (SYS-07). */
  testEcho(message: string): Promise<string>
  /** Current engine lifecycle + self-test result (SYS-01, SYS-09). */
  engineStatus(): Promise<EngineStatusView>
  /** Subscribe to engine transitions; resolves to an unsubscribe function. */
  onEngineStatus(listener: (view: EngineStatusView) => void): () => void
}

declare global {
  interface Window {
    api: AppApi
  }
}
