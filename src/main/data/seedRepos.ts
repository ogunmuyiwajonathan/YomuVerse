/**
 * Preloaded extension repos for the setup wizard (FR-SETUP-04).
 *
 * The three working stores in `DEFAULT_SEED_REPOS` are built in so a fresh install always
 * offers a real, connected catalogue. A local `seed-repos.json` (git-ignored) still works as an
 * owner extra list: its entries are merged after the built-ins, de-duplicated by canonical URL.
 */

import { readFile } from 'node:fs/promises'

import { DEFAULT_SEED_REPOS } from '@shared/setup'

/** Accepts `{ "seedRepos": [...] }` (the documented shape) or a bare array. */
export function parseSeedRepos(raw: string): string[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }

  const list = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { seedRepos?: unknown }).seedRepos)
      ? ((parsed as { seedRepos: unknown[] }).seedRepos)
      : []

  return list.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '').map((entry) => entry.trim())
}

function canonical(url: string): string {
  try {
    return new URL(url).href
  } catch {
    return url
  }
}

/** Built-in defaults first, then local extras; duplicates collapse by canonical URL. */
export function mergeSeedRepos(
  local: readonly string[],
  defaults: readonly string[] = DEFAULT_SEED_REPOS
): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of [...defaults, ...local]) {
    const url = raw.trim()
    if (url === '') continue
    const key = canonical(url)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(url)
  }
  return out
}

export async function readSeedRepos(path: string): Promise<string[]> {
  let local: string[] = []
  try {
    local = parseSeedRepos(await readFile(path, 'utf8'))
  } catch {
    // No local file is the normal case; the built-in defaults still apply.
  }
  return mergeSeedRepos(local)
}
