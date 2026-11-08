/**
 * A tiny trailing debounce with a `cancel` (FR-DSC-21). It exists as its own module so the
 * search box's timing can be tested without a browser, a React tree or AniList.
 *
 * `run` restarts the timer on every call; only the last one reaches `fn` after `ms`. `cancel`
 * drops a pending call, which the screen does on unmount so a late answer cannot set state.
 */
export interface Debounced<Args extends unknown[]> {
  (...args: Args): void
  cancel: () => void
}

export function debounce<Args extends unknown[]>(
  fn: (...args: Args) => void,
  ms: number
): Debounced<Args> {
  let timer: ReturnType<typeof setTimeout> | null = null

  const run = (...args: Args): void => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      fn(...args)
    }, ms)
  }

  run.cancel = (): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  return run as Debounced<Args>
}
