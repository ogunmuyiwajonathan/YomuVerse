/** The typed contract exposed to the renderer as `window.api` (SYS-07). */

export type PickedFolder =
  | { readonly kind: 'picked'; readonly path: string }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'failed'; readonly message: string }

export interface AppApi {
  /** App version from Electron, not from package.json (FR-ABOUT-01). */
  getVersion(): Promise<string>
  /** Native folder picker (FR-SYS-06). */
  pickFolder(title?: string): Promise<PickedFolder>
  /** Stage 0 settings stub. Stage 1b replaces the internals behind SettingsRepo. */
  settingsGet(): Promise<Record<string, unknown>>
  settingsSet(patch: Record<string, unknown>): Promise<void>
  /** Round-trip channel proving the bridge works (SYS-07). */
  testEcho(message: string): Promise<string>
}

declare global {
  interface Window {
    api: AppApi
  }
}
