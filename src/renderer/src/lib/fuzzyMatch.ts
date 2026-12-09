/**
 * FR-CMD-01: the fuzzy matcher behind Ctrl+K.
 *
 * A query matches when its characters appear in order (a subsequence), so "dwn" finds
 * "Downloads". Ranking prefers, in order: an exact prefix, a word-start hit, a contiguous
 * run, and early matches. The matched indices come back with the score so the row can paint
 * the same characters the matcher counted — one source of truth for ranking and highlight.
 */

export interface FuzzyMatch {
  readonly score: number
  readonly indices: readonly number[]
}

const WORD_BREAK = /[^a-z0-9]/u

/** True at the start of the text or after a separator, and at a camelCase hump. */
function isWordStart(text: string, index: number): boolean {
  if (index === 0) return true
  const previous = text[index - 1] ?? ''
  if (WORD_BREAK.test(previous)) return true
  const current = text[index] ?? ''
  return previous === previous.toLowerCase() && current !== current.toLowerCase()
}

export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const wanted = query.trim().toLowerCase()
  if (wanted === '') return { score: 0, indices: [] }

  const lower = text.toLowerCase()
  const direct = lower.indexOf(wanted)
  if (direct >= 0) {
    const indices = Array.from({ length: wanted.length }, (_, offset) => direct + offset)
    const bonus = direct === 0 ? 40 : isWordStart(lower, direct) ? 20 : 0
    // Shorter labels and earlier hits win at equal bonus; the label length is a tie-breaker only.
    return { score: 100 + bonus - Math.min(20, direct) - Math.min(10, Math.floor(lower.length / 10)), indices }
  }

  const indices: number[] = []
  let from = 0
  let score = 0
  for (const character of wanted) {
    if (character === ' ') continue
    const hit = lower.indexOf(character, from)
    if (hit < 0) return null
    const previous = indices[indices.length - 1]
    const consecutive = previous !== undefined && hit === previous + 1
    score +=
      10 +
      (hit === 0 ? 15 : isWordStart(lower, hit) ? 8 : 0) +
      (consecutive ? 5 : 0) -
      Math.min(8, hit - from)
    indices.push(hit)
    from = hit + 1
  }
  return indices.length === 0 ? null : { score: Math.max(1, score), indices }
}
