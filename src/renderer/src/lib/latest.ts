/**
 * FR-CMD-01: only the newest async lookup may land.
 *
 * The palette queries titles and sources while the user types. Two requests can overlap (a
 * slow one for "ma", a fast one for "manga"), and the slow one finishing last must not
 * overwrite the fresher answer. Every request takes a generation; only the current one
 * resolves with a value, the rest resolve null (or are swallowed on failure).
 */

export interface LatestRunner<T> {
  run(promise: Promise<T>): Promise<T | null>
  /** The generation of the newest request; bumped by every run. */
  readonly generation: number
}

export function createLatest<T>(): LatestRunner<T> {
  let generation = 0
  return {
    get generation(): number {
      return generation
    },
    run(promise: Promise<T>): Promise<T | null> {
      const mine = ++generation
      return promise.then(
        (value) => (mine === generation ? value : null),
        (cause: unknown) => {
          if (mine === generation) throw cause
          return null
        }
      )
    }
  }
}
