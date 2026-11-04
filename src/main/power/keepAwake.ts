/**
 * FR-RDR-39: keep the display awake while the Reader is open.
 *
 * The renderer never touches Electron: it asks for a boolean over one IPC channel and main owns
 * the blocker. The blocker is reference-counted by Electron, so this module keeps exactly one id
 * and makes every call idempotent — a second "on" must not start a second blocker, and a second
 * "off" must not throw.
 */

export interface PowerSaveBlockerLike {
  start(type: 'prevent-display-sleep'): number
  stop(id: number): void
  isStarted(id: number): boolean
}

export interface KeepAwake {
  /** Returns whether the display is now held awake. */
  set(enabled: boolean): boolean
  /** True only while a blocker this module started is still running. */
  active(): boolean
  /** Stop the blocker if this module started one; safe to call repeatedly. */
  release(): void
}

export function createKeepAwake(blocker: PowerSaveBlockerLike): KeepAwake {
  let id: number | null = null

  const stop = (): void => {
    if (id === null) return
    if (blocker.isStarted(id)) blocker.stop(id)
    id = null
  }

  return {
    set(enabled) {
      if (!enabled) {
        stop()
        return false
      }
      // A blocker that died underneath us (or was never started) is replaced, never leaked.
      if (id === null || !blocker.isStarted(id)) {
        id = blocker.start('prevent-display-sleep')
      }
      return true
    },
    active() {
      return id !== null && blocker.isStarted(id)
    },
    release: stop
  }
}
