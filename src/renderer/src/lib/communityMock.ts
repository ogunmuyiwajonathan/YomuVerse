import {
  COMMENT_MAX_LENGTH,
  normaliseCommentBody,
  sortComments,
  type CommunityApi,
  type CommunityComment,
  type CommunityThread
} from '@shared/community'

/**
 * The v1 community implementation: seeded demo data held in memory (FR-COM-01).
 *
 * It lives in the renderer on purpose. Nothing here is persisted — closing the app throws the
 * thread away, which is exactly what "resets on restart" means, and it keeps the demo honest:
 * no file, no table, no half-written state to explain in Stage 9 when a real backend replaces
 * this whole module and no screen notices.
 */

/** The demo's cast. Handles, not accounts — there is no auth behind this. */
const VOICES = ['greedy_grid', 'piercings', 'han_nari', 'maple_boy', 'rhea_reads'] as const

/** Epoch ms the demo seeds are anchored to; `now` only moves relative to it. */
const ANCHOR = Date.UTC(2026, 9, 1, 12, 0, 0)

interface StoredComment {
  id: string
  author: string
  body: string
  createdAt: number
  likeCount: number
  likedByMe: boolean
  reported: boolean
  replies: StoredComment[]
}

interface StoredThread {
  likeCount: number
  likedByMe: boolean
  sort: CommunityThread['sort']
  comments: StoredComment[]
}

const threads = new Map<number, StoredThread>()
let signedIn = false

/**
 * A deterministic thread for a title: the same title always seeds the same comments, so
 * navigating away and back does not reshuffle the demo under the reader.
 */
function seed(mangaId: number): StoredThread {
  const stamp = (hoursAgo: number) => ANCHOR - hoursAgo * 3_600_000
  const comment = (
    id: string,
    authorIndex: number,
    body: string,
    createdAt: number,
    likeCount: number,
    replies: StoredComment[] = []
  ): StoredComment => ({
    id,
    author: VOICES[authorIndex % VOICES.length]!,
    body,
    createdAt,
    likeCount,
    likedByMe: false,
    reported: false,
    replies
  })

  // Two votes apart on purpose: "Top" and "Newest" must not agree, or the sort toggle would be
  // unverifiable by eye.
  return {
    likeCount: 41 + (mangaId % 7),
    likedByMe: false,
    sort: 'newest',
    comments: [
      comment(
        `${mangaId}-c1`,
        0,
        'Started this for the art and stayed for the pacing. The early chapters fly by.',
        stamp(30),
        12,
        [
          comment(
            `${mangaId}-c1-r1`,
            1,
            'Same. The panel layouts in the second arc are doing a lot of the storytelling.',
            stamp(28),
            4
          )
        ]
      ),
      comment(
        `${mangaId}-c2`,
        2,
        'The translation quality on this source is noticeably better than the others I tried.',
        stamp(6),
        30
      ),
      comment(
        `${mangaId}-c3`,
        3,
        'Reading weekly is rough. I am saving up a buffer and binging next month.',
        stamp(2),
        1
      )
    ]
  }
}

function threadFor(mangaId: number): StoredThread {
  let stored = threads.get(mangaId)
  if (stored === undefined) {
    stored = seed(mangaId)
    threads.set(mangaId, stored)
  }
  return stored
}

/** Deep copy: the UI must never be handed a live reference into the store. */
function snapshot(stored: StoredThread, mangaId: number): CommunityThread {
  const copy = (comment: StoredComment): CommunityComment => ({
    id: comment.id,
    author: comment.author,
    body: comment.body,
    createdAt: comment.createdAt,
    likeCount: comment.likeCount,
    likedByMe: comment.likedByMe,
    reported: comment.reported,
    replies: comment.replies.map(copy)
  })
  return {
    mangaId,
    likeCount: stored.likeCount,
    likedByMe: stored.likedByMe,
    signedIn,
    sort: stored.sort,
    comments: sortComments(stored.comments.map(copy), stored.sort)
  }
}

function findComment(stored: StoredThread, commentId: string): StoredComment | undefined {
  const walk = (list: StoredComment[]): StoredComment | undefined => {
    for (const comment of list) {
      if (comment.id === commentId) return comment
      const inReply = walk(comment.replies)
      if (inReply !== undefined) return inReply
    }
    return undefined
  }
  return walk(stored.comments)
}

/** The demo's answer to every read and write (FR-COM-01). */
export const communityMock: CommunityApi = {
  async thread(mangaId) {
    return snapshot(threadFor(mangaId), mangaId)
  },

  async toggleLike(mangaId) {
    const stored = threadFor(mangaId)
    stored.likedByMe = !stored.likedByMe
    stored.likeCount = Math.max(0, stored.likeCount + (stored.likedByMe ? 1 : -1))
    return snapshot(stored, mangaId)
  },

  async addComment(mangaId, body, parentId) {
    const trimmed = normaliseCommentBody(body).slice(0, COMMENT_MAX_LENGTH)
    if (trimmed !== '') {
      const stored = threadFor(mangaId)
      const fresh: StoredComment = {
        // A counter plus the clock: two comments in the same millisecond still need distinct ids.
        id: `${mangaId}-c${Date.now()}-${stored.comments.length}`,
        author: signedIn ? 'you' : VOICES[4]!,
        body: trimmed,
        createdAt: Date.now(),
        likeCount: 0,
        likedByMe: false,
        reported: false,
        replies: []
      }
      const parent = parentId === undefined ? undefined : findComment(stored, parentId)
      if (parent !== undefined) parent.replies.push(fresh)
      else stored.comments.push(fresh)
      return snapshot(stored, mangaId)
    }
    return snapshot(threadFor(mangaId), mangaId)
  },

  async toggleCommentLike(mangaId, commentId) {
    const stored = threadFor(mangaId)
    const target = findComment(stored, commentId)
    if (target !== undefined) {
      target.likedByMe = !target.likedByMe
      target.likeCount = Math.max(0, target.likeCount + (target.likedByMe ? 1 : -1))
    }
    return snapshot(stored, mangaId)
  },

  async reportComment(mangaId, commentId) {
    const stored = threadFor(mangaId)
    const target = findComment(stored, commentId)
    // Idempotent: the report button may be pressed twice without doubling anything.
    if (target !== undefined) target.reported = true
    return snapshot(stored, mangaId)
  },

  async setSort(mangaId, sort) {
    const stored = threadFor(mangaId)
    stored.sort = sort
    return snapshot(stored, mangaId)
  },

  async signIn() {
    signedIn = true
  },

  async signOut() {
    signedIn = false
  }
}
