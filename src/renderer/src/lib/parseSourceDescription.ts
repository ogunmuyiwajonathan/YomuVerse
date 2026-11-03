/**
 * Some sources pack structured facts into the description instead of their own fields: Asura
 * Scans starts with "Rank: #1 • Rating: 9.10 • Bookmarks: 67.7K" and ends with
 * "Alternative Titles: - …". Rendering that as one paragraph is why the Details screen read as a
 * wall of text. Pull the facts and the list out so the synopsis can be read on its own.
 *
 * Pure and total: a description that matches nothing comes back unchanged, so a source with a
 * plain summary loses nothing.
 */

export interface ParsedDescription {
  readonly synopsis: string
  readonly rank: string | null
  readonly rating: string | null
  readonly bookmarks: string | null
  readonly altTitles: readonly string[]
}

/**
 * Only a stats block at the very start is stripped. "Rating:" inside a synopsis is prose, not a
 * field, and removing it would silently rewrite the source.
 */
const STATS =
  /^\s*rank\s*:\s*#?\s*(\d+)(?:st|nd|rd|th)?\s*[•·|,]?\s*rating\s*:\s*([\d.]+)(?:\s*\/\s*\d+)?\s*[•·|,]?\s*bookmarks?\s*:\s*([\d.,]+\s*[kmb]?)\s*[•·|,]?\s*/i

/** Asura writes it inline after the synopsis; other sources put it on its own line. */
const ALT_TITLES = /(?:alternative|alt\.?)\s+titles?\s*:/i

/**
 * Two layouts exist in the wild:
 *   "Alternative Titles: - 템펠 - Overgeared"      (flattened, one line)
 *   "Alternative Titles:\n- 템펠\n- Overgeared"    (a list)
 * Split on either separator, never on a bare hyphen: "Spider-Man" is a title, not two.
 */
function splitTitles(tail: string): string[] {
  const seen = new Set<string>()
  const titles: string[] = []

  for (const piece of tail.split(/\n|\s+-\s+/)) {
    const title = piece.replace(/^[\s\-–—•]+/, '').trim()
    if (title === '') continue
    const key = title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    titles.push(title)
  }

  return titles
}

export function parseSourceDescription(raw: string): ParsedDescription {
  const text = raw.replace(/\r\n/g, '\n').trim()
  if (text === '') {
    return { synopsis: '', rank: null, rating: null, bookmarks: null, altTitles: [] }
  }

  let head = text
  const stats = STATS.exec(head)
  const rank = stats?.[1] ?? null
  const rating = stats?.[2] ?? null
  // "67.7k" and "67.7K" are the same fact; the UI prints the source's own scale marker.
  const bookmarks = stats?.[3]?.trim().toUpperCase() ?? null
  if (stats) head = head.slice(stats[0].length)

  let synopsis = head.trim()
  let altTitles: readonly string[] = []

  const alt = ALT_TITLES.exec(head)
  if (alt) {
    const titles = splitTitles(head.slice(alt.index + alt[0].length))
    // A dangling "Alternative Titles:" with no list is not a section; keep the text as written.
    if (titles.length > 0) {
      altTitles = titles
      synopsis = head.slice(0, alt.index).trim()
    }
  }

  return { synopsis, rank, rating, bookmarks, altTitles }
}
