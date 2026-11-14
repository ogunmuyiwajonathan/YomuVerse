/**
 * A tiny concurrency gate for Discover's lazy rows: at most `max` catalogue requests run at
 * once, the rest wait their turn in order. Pure and framework-free so the "max two in flight"
 * promise is testable without a browser.
 */
export interface Limiter {
  readonly active: number
  readonly pending: number
  run<T>(task: () => Promise<T>): Promise<T>
}

export function createLimiter(max: number): Limiter {
  if (max < 1) throw new Error('createLimiter needs max >= 1')
  let active = 0
  const waiting: Array<() => void> = []

  const next = (): void => {
    if (active >= max) return
    const start = waiting.shift()
    if (!start) return
    active += 1
    start()
  }

  return {
    get active() {
      return active
    },
    get pending() {
      return waiting.length
    },
    run<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        waiting.push(() => {
          void task()
            .then(resolve, reject)
            .finally(() => {
              active -= 1
              next()
            })
        })
        next()
      })
    }
  }
}
