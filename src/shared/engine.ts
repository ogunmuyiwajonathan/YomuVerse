/**
 * Engine status shared by main, preload and the renderer (SYS-01, SYS-09).
 *
 * Main owns the lifecycle; the renderer only ever sees this snapshot. Keeping the union here
 * means the window can never drift from what `sidecar.ts` actually publishes.
 */

export type EngineStatus = 'stopped' | 'starting' | 'ready' | 'restarting' | 'failed'

export interface EngineStatusUpdate {
  readonly status: EngineStatus
  readonly port: number | null
  readonly pid: number | null
  /** Why the last transition happened — surfaced in the error screen and logs (SYS-09). */
  readonly reason: string | null
  readonly restarts: number
}

/** What the renderer is told: the lifecycle plus proof that the security checks ran. */
export interface EngineStatusView extends EngineStatusUpdate {
  /** `aboutServer.version` from a real authenticated round trip, once ready. */
  readonly engineVersion: string | null
  readonly selfTest: 'pending' | 'passed' | 'failed'
}
