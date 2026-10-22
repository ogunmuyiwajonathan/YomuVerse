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
  'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.min.json': {
    tip: 'Main actively-maintained store, broadest source coverage — good default'
  },
  'https://raw.githubusercontent.com/yuzono/manga-repo/repo/index.min.json': {
    tip: 'Mirrors Keiyoushi plus extras — good second store'
  },
  'https://raw.githubusercontent.com/yuzono/cursed-manga-repo/repo/index.min.json': {
    tip: 'May include 18+/edge-case sources (unverified) — check before enabling if minors use this device',
    unverified: true
  },
  'https://raw.githubusercontent.com/Kareadita/tach-extension/repo/index.min.json': {
    tip: 'May require a separate self-hosted Kavita server to be useful (unverified)',
    unverified: true
  },
  'https://raw.githubusercontent.com/Suwayomi/tachiyomi-extension/repo/index.min.json': {
    tip: 'Possibly a legacy/baseline list (unverified)',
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

/** The tip without "(unverified)", which the row renders as its own chip wherever it appears. */
export function repoTipText(tip: RepoTip): string {
  return tip.unverified ? tip.tip.replace(/\s*\(unverified\)/gu, '') : tip.tip
}
