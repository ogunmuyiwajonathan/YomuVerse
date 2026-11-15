/**
 * AniList's `averageScore` arrives as 0–100 and is stored exactly as sent (FR-DSC-05); the screen
 * shows it as a score out of ten, one decimal. A missing score is missing — never 0.0.
 */
export function scoreOutOfTen(rating: number | null | undefined): string | null {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating <= 0) return null
  return (rating / 10).toFixed(1)
}

/** The same score with its scale, for a pill or a tooltip: `7.9 / 10`. */
export function scoreOutOfTenLabel(rating: number | null | undefined): string | null {
  const value = scoreOutOfTen(rating)
  return value === null ? null : `${value} / 10`
}
