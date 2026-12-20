/**
 * FR-SETUP-04: what each preloaded repo actually is, so the choice is informed rather than a list
 * of raw URLs. Keyed by canonical URL, because the seed file stores the URLs and the engine returns
 * them unchanged.
 *
 * `unverified` marks a claim nobody has confirmed against the repo itself; the UI renders it as a
 * small "(unverified)" chip instead of presenting it as fact. Any repo without an entry (a URL the
 * user typed) simply gets no tip.
 */
export interface RepoTip {
  readonly tip: string
  readonly unverified?: boolean
}

const TIPS: Record<string, RepoTip> = {
  'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.pb': {
    tip: 'Main actively-maintained store, broadest source coverage — good default'
  },
  'https://raw.githubusercontent.com/cuong-tran/manga-repo/repo/index.pb': {
    tip: 'Mirrors Keiyoushi plus extras — good second store'
  },
  'https://raw.githubusercontent.com/marbou92/MHRepo/main/index.pb': {
    tip: 'Independent store with its own extensions — good third store'
  },
  'https://raw.githubusercontent.com/MO350AZ/extensions-no-nsfw/repo/index.pb': {
    tip: 'Keiyoushi mirror with adult extensions filtered out — safe-only store'
  },
  'https://raw.githubusercontent.com/yuzono/cursed-manga-repo/repo/index.pb': {
    tip: 'Smaller downstream store with edge-case sources (unverified) — check before enabling if minors use this device',
    unverified: true
  },
  'https://raw.githubusercontent.com/Kareadita/tach-extension/repo/index.min.json': {
    tip: 'May require a separate self-hosted Kavita server to be useful (unverified)',
    unverified: true
  },
  'https://raw.githubusercontent.com/Suwayomi/tachiyomi-extension/repo/index.pb': {
    tip: 'Legacy/baseline list — likely outdated (unverified)',
    unverified: true
  },
  'https://raw.githubusercontent.com/LittleSurvival/copymanga-copy20/repo/index.min.json': {
    tip: 'Narrow, single-source repo (one specific site)'
  }
}

function key(url: string): string {
  try {
    return new URL(url.trim()).href
  } catch {
    return url.trim()
  }
}

export function repoTip(url: string): RepoTip | undefined {
  return TIPS[key(url)]
}

/**
 * A seeded repo whose claim has been confirmed. These are pre-ticked and locked in the wizard:
 * the default set is what makes a first launch useful, and unchecking a store the app relies on
 * is a decision for the Extensions screen, not a checkbox in a setup flow.
 *
 * A URL the owner typed has no tip, so it stays ordinary and can be unticked again.
 */
export function isVerifiedRepo(url: string): boolean {
  const tip = repoTip(url)
  return tip !== undefined && tip.unverified !== true
}

/**
 * Verified stores first, unverified ones under them, order preserved inside each group.
 *
 * The seed file is the owner's own list and its order is whatever they typed, so the screen
 * must not depend on it: a reader should meet the stores that are known-good before the three
 * that nobody has confirmed. Unknown URLs (typed by the user) also land in the second group.
 */
export function orderRepos(repos: readonly string[]): string[] {
  const verified: string[] = []
  const rest: string[] = []
  for (const repo of repos) {
    if (isVerifiedRepo(repo)) verified.push(repo)
    else rest.push(repo)
  }
  return [...verified, ...rest]
}

/** The tip without "(unverified)", which the row renders as its own chip wherever it appears. */
export function repoTipText(tip: RepoTip): string {
  return tip.unverified ? tip.tip.replace(/\s*\(unverified\)/gu, '') : tip.tip
}
