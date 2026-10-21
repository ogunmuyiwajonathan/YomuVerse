/**
 * The owner's local-only preload list (FR-SETUP-04).
 *
 * `seed-repos.json` is not in git on purpose: it is the owner's own set of extension repos, and
 * shipping it to every install would make a personal choice the default. The wizard only uses it
 * when the file happens to sit next to the app, and a missing or malformed file is simply "none".
 */

import { readFile } from 'node:fs/promises'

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

export async function readSeedRepos(path: string): Promise<string[]> {
  try {
    return parseSeedRepos(await readFile(path, 'utf8'))
  } catch {
    // No file is the normal case on a fresh clone.
    return []
  }
}
