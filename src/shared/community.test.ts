import { describe, expect, it } from 'vitest'

import {
  COMMENT_MAX_LENGTH,
  formatCommentAge,
  normaliseCommentBody,
  sortComments,
  type CommunityComment
} from './community'

function comment(
  id: string,
  createdAt: number,
  likeCount: number,
  replies: CommunityComment[] = []
): CommunityComment {
  return {
    id,
    author: 'tester',
    body: id,
    createdAt,
    likeCount,
    likedByMe: false,
    reported: false,
    replies
  }
}

describe('sortComments', () => {
  // Seeded the way the demo seeds them: Top and Newest must not agree, or the toggle would be
  // unverifiable by eye.
  const olderButLoved = comment('older-loved', 1_000, 30)
  const newerButQuiet = comment('newer-quiet', 9_000, 1)
  const middle = comment('middle', 5_000, 12)
  const list = [olderButLoved, newerButQuiet, middle]

  it('ranks Top by votes', () => {
    expect(sortComments(list, 'top').map((c) => c.id)).toEqual([
      'older-loved',
      'middle',
      'newer-quiet'
    ])
  })

  it('ranks Newest by time, whatever the votes', () => {
    expect(sortComments(list, 'newest').map((c) => c.id)).toEqual([
      'newer-quiet',
      'middle',
      'older-loved'
    ])
  })

  it('breaks a vote tie with the newer comment', () => {
    const tie = [comment('early', 1_000, 5), comment('late', 8_000, 5)]
    expect(sortComments(tie, 'top').map((c) => c.id)).toEqual(['late', 'early'])
  })

  it('leaves the input untouched', () => {
    const before = list.map((c) => c.id)
    sortComments(list, 'top')
    expect(list.map((c) => c.id)).toEqual(before)
  })
})

describe('normaliseCommentBody', () => {
  it('collapses whitespace and trims', () => {
    expect(normaliseCommentBody('  hello \n\n  there  ')).toBe('hello there')
  })

  it('turns whitespace-only input into the empty string, which is never posted', () => {
    expect(normaliseCommentBody('   \n\t ')).toBe('')
  })
})

describe('formatCommentAge', () => {
  const now = Date.UTC(2026, 9, 1, 12, 0, 0)

  it('reads as a comment list, not a date, within the first week', () => {
    expect(formatCommentAge(now - 30_000, now)).toBe('just now')
    expect(formatCommentAge(now - 5 * 60_000, now)).toBe('5m ago')
    expect(formatCommentAge(now - 3 * 3_600_000, now)).toBe('3h ago')
    expect(formatCommentAge(now - 2 * 86_400_000, now)).toBe('2d ago')
  })

  it('falls back to the date after a week', () => {
    const old = now - 30 * 86_400_000
    expect(formatCommentAge(old, now)).toBe(new Date(old).toLocaleDateString())
  })

  it('never prints a negative age when a clock runs behind', () => {
    expect(formatCommentAge(now + 60_000, now)).toBe('just now')
  })
})

describe('COMMENT_MAX_LENGTH', () => {
  it('bounds what the composer accepts', () => {
    expect(COMMENT_MAX_LENGTH).toBe(500)
  })
})
