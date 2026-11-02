/**
 * Community demo (FR-COM, SRS §4.17) — the contract, not the storage.
 *
 * Everything a screen may do to community data goes through {@link CommunityApi}. v1 ships one
 * implementation, a mock holding seeded demo data in memory (FR-COM-01), so the day a real
 * backend arrives (Stage 9, FR-COM-04) the screens are untouched: only the implementation behind
 * this interface is replaced.
 *
 * Free of Node and DOM APIs — it is imported from both processes, like the rest of `@shared`.
 */

/** How the comment list is ordered (FR-COM-02). Replies always sit under their parent. */
export type CommentSort = 'top' | 'newest'

export interface CommunityComment {
  readonly id: string
  /** Author display name. The demo has no accounts, so this is a seeded handle. */
  readonly author: string
  readonly body: string
  /** Epoch ms. */
  readonly createdAt: number
  readonly likeCount: number
  /** Whether *this* reader has liked it — one vote each, never a negative count. */
  readonly likedByMe: boolean
  /** Direct replies, oldest first. */
  readonly replies: readonly CommunityComment[]
  /** Set by Report; a reported comment shows as handled rather than disappearing. */
  readonly reported: boolean
}

/** One title's community state: the like tally plus its comment tree. */
export interface CommunityThread {
  readonly mangaId: number
  readonly likeCount: number
  readonly likedByMe: boolean
  /** The reader is not signed in by default; the demo signs in locally (FR-COM-02). */
  readonly signedIn: boolean
  readonly comments: readonly CommunityComment[]
  /** Sort the reader last chose, remembered per title like any other view choice. */
  readonly sort: CommentSort
}

/** The only door between a screen and community data (FR-COM-01, FR-COM-04). */
export interface CommunityApi {
  /** Reads one title's thread. Never rejects for an unknown title — an empty thread is data. */
  thread(mangaId: number): Promise<CommunityThread>
  /** One like per reader; toggling twice returns to the original count. */
  toggleLike(mangaId: number): Promise<CommunityThread>
  /** Adds a top-level comment, or a reply when `parentId` is given. */
  addComment(mangaId: number, body: string, parentId?: string): Promise<CommunityThread>
  /** One reader's vote on a comment; liking again withdraws it. */
  toggleCommentLike(mangaId: number, commentId: string): Promise<CommunityThread>
  /** Flags a comment for moderation. Idempotent — reporting twice is one report. */
  reportComment(mangaId: number, commentId: string): Promise<CommunityThread>
  /** Changes the reader's sort for this title (FR-COM-02). */
  setSort(mangaId: number, sort: CommentSort): Promise<CommunityThread>
  /** The demo's stand-in for an account (FR-COM-02 "Sign in to comment"). */
  signIn(): Promise<void>
  signOut(): Promise<void>
}

/**
 * Ordering for the comment list.
 *
 * `top` ranks by votes with the newer comment winning a tie, so an active thread does not look
 * frozen; `newest` is reverse chronological. Both are stable for equal keys, which matters
 * because the demo seeds several comments with the same vote count.
 */
export function sortComments(
  comments: readonly CommunityComment[],
  sort: CommentSort
): CommunityComment[] {
  const list = [...comments]
  list.sort((a, b) => {
    if (sort === 'newest') return b.createdAt - a.createdAt
    if (a.likeCount !== b.likeCount) return b.likeCount - a.likeCount
    return b.createdAt - a.createdAt
  })
  return list
}

/** A trimmed body is what gets posted; empty or whitespace-only never becomes a comment. */
export function normaliseCommentBody(body: string): string {
  return body.replace(/\s+/g, ' ').trim()
}

/**
 * How old a comment is, in the compact form a comment list uses.
 *
 * The demo seeds comments hours and days apart, so a date would print the same day four times and
 * the sort order would look arbitrary. Anything older than a week falls back to the date, because
 * "23 days ago" stops being easier to read than 2026-10-01.
 */
export function formatCommentAge(createdAt: number, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.floor((now - createdAt) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(createdAt).toLocaleDateString()
}

/** Long demo comments still have to read as comments, so the composer bounds them (FR-COM-02). */
export const COMMENT_MAX_LENGTH = 500
