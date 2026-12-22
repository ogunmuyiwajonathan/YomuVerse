import type { EngineStatus } from '@shared/engine'

/**
 * What to do with the engine when the window is opened (from the app icon, the tray, or
 * re-activate): keep a healthy engine, wait for one that is already coming up, or replace a dead
 * or hung one. Pure so the decision is unit-tested without spawning a JVM.
 *
 * - `ready` + ping answered → keep (never start a second engine while one is healthy).
 * - `ready` + ping missed/refused → the engine is hung or gone → restart.
 * - `starting` / `restarting` → the sidecar is already bringing one up → wait, never double-start.
 * - `failed` / `stopped` → nothing healthy is running → restart.
 */
export type EngineRecovery = 'keep' | 'wait' | 'restart'

export function decideEngineRecovery(status: EngineStatus, pingOk: boolean): EngineRecovery {
  if (status === 'ready') return pingOk ? 'keep' : 'restart'
  if (status === 'starting' || status === 'restarting') return 'wait'
  return 'restart'
}
