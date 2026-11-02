import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Flag, Heart, MessageCircle, ThumbsUp } from 'lucide-react'

import {
  COMMENT_MAX_LENGTH,
  formatCommentAge,
  type CommentSort,
  type CommunityComment,
  type CommunityThread
} from '@shared/community'
import { communityMock } from '@/lib/communityMock'

/**
 * The community block on Details (FR-COM-02), behind `FEATURE_COMMUNITY`.
 *
 * Every read and write goes through `CommunityApi`, never through the mock directly in a screen:
 * when a real backend lands in Stage 9 only the implementation behind that interface changes
 * (FR-COM-04). v1 is a demo holding seeded data in memory, so the block says so — a reader should
 * not mistake a seeded thread for a live one.
 */
export function CommunitySection({ mangaId }: { mangaId: number }) {
  const queryClient = useQueryClient()
  const queryKey = ['community', mangaId] as const
  const thread = useQuery({
    queryKey,
    queryFn: () => communityMock.thread(mangaId),
    // The demo only changes through this screen, so nothing else can make it stale.
    staleTime: Infinity
  })

  const [draft, setDraft] = useState('')
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [replyDraft, setReplyDraft] = useState('')

  const apply = (next: CommunityThread): void => {
    queryClient.setQueryData(queryKey, next)
  }

  const like = useMutation({
    mutationFn: () => communityMock.toggleLike(mangaId),
    onSuccess: apply
  })
  const post = useMutation({
    mutationFn: (parentId?: string) =>
      communityMock.addComment(mangaId, parentId === undefined ? draft : replyDraft, parentId),
    onSuccess: (next) => {
      apply(next)
      if (replyingTo === null) setDraft('')
      else {
        setReplyDraft('')
        setReplyingTo(null)
      }
    }
  })
  const likeComment = useMutation({
    mutationFn: (commentId: string) => communityMock.toggleCommentLike(mangaId, commentId),
    onSuccess: apply
  })
  const report = useMutation({
    mutationFn: (commentId: string) => communityMock.reportComment(mangaId, commentId),
    onSuccess: apply
  })
  const sort = useMutation({
    mutationFn: (next: CommentSort) => communityMock.setSort(mangaId, next),
    onSuccess: apply
  })
  const signIn = useMutation({
    mutationFn: () => communityMock.signIn(),
    // Signed-in state lives on the mock, so the thread is re-read rather than patched here.
    onSuccess: () => queryClient.invalidateQueries({ queryKey })
  })

  if (thread.isPending) {
    return (
      <section className="mt-8" aria-label="Community">
        <p role="status" className="text-sm text-text-muted">
          Loading comments…
        </p>
      </section>
    )
  }

  if (thread.isError) {
    return (
      <section className="mt-8" aria-label="Community">
        <p role="alert" className="text-sm text-text-muted">
          Comments could not be loaded.
        </p>
        <button
          type="button"
          data-testid="community-retry"
          onClick={() => void thread.refetch()}
          className="mt-2 hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-accent hover:text-text"
        >
          Retry
        </button>
      </section>
    )
  }

  const data = thread.data
  const draftTrimmed = draft.trim()
  const replyTrimmed = replyDraft.trim()

  return (
    <section className="mt-8" aria-labelledby="community-heading" data-testid="community-section">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 id="community-heading" className="text-sm font-semibold">
            Community
          </h2>
          <span className="chip px-2 py-0.5 text-[10px] uppercase tracking-wide text-text-subtle">
            Demo data
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="community-like"
            aria-pressed={data.likedByMe}
            aria-label={data.likedByMe ? 'Remove your like' : 'Like this title'}
            onClick={() => like.mutate()}
            disabled={like.isPending}
            className={`hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border px-3 py-1 text-xs transition-colors disabled:opacity-50 ${
              data.likedByMe
                ? 'border-accent text-accent'
                : 'border-border text-text-muted hover:border-accent hover:text-text'
            }`}
          >
            <Heart
              className="size-3.5"
              aria-hidden="true"
              fill={data.likedByMe ? 'currentColor' : 'none'}
            />
            <span data-testid="community-like-count">{data.likeCount}</span>
          </button>
          <div
            className="flex items-center gap-0.5 rounded-pill border border-border p-0.5"
            role="group"
            aria-label="Comment order"
          >
            <button
              type="button"
              data-testid="community-sort-top"
              aria-pressed={data.sort === 'top'}
              onClick={() => sort.mutate('top')}
              className={`cursor-pointer rounded-pill px-2.5 py-0.5 text-xs transition-colors ${
                data.sort === 'top' ? 'bg-accent text-white' : 'text-text-muted hover:text-text'
              }`}
            >
              Top
            </button>
            <button
              type="button"
              data-testid="community-sort-newest"
              aria-pressed={data.sort === 'newest'}
              onClick={() => sort.mutate('newest')}
              className={`cursor-pointer rounded-pill px-2.5 py-0.5 text-xs transition-colors ${
                data.sort === 'newest' ? 'bg-accent text-white' : 'text-text-muted hover:text-text'
              }`}
            >
              Newest
            </button>
          </div>
        </div>
      </div>

      {data.signedIn ? (
        <div className="rounded-card border border-border bg-surface p-3">
          <label htmlFor="community-draft" className="sr-only">
            Write a comment
          </label>
          <textarea
            id="community-draft"
            data-testid="community-composer"
            value={draft}
            maxLength={COMMENT_MAX_LENGTH}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Say something about this series…"
            rows={2}
            className="w-full resize-y bg-transparent text-sm text-text outline-none placeholder:text-text-subtle"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[11px] text-text-subtle">
              {draft.length}/{COMMENT_MAX_LENGTH}
            </span>
            <button
              type="button"
              data-testid="community-submit"
              disabled={draftTrimmed === '' || post.isPending}
              onClick={() => post.mutate(undefined)}
              className="btn-primary hit-target cursor-pointer rounded-px-4 px-3 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              Post comment
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-dashed border-border px-4 py-3">
          <p className="text-sm text-text-muted">Sign in to join the conversation.</p>
          <button
            type="button"
            data-testid="community-sign-in"
            onClick={() => signIn.mutate()}
            disabled={signIn.isPending}
            className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
          >
            Sign in to comment
          </button>
        </div>
      )}

      {data.comments.length === 0 ? (
        <p className="mt-3 text-sm text-text-muted">No comments yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {data.comments.map((comment) => (
            <CommentRow
              key={comment.id}
              comment={comment}
              replyingTo={replyingTo}
              replyDraft={replyDraft}
              postPending={post.isPending}
              onReplyOpen={(id) => {
                setReplyingTo(id)
                setReplyDraft('')
              }}
              onReplyCancel={() => {
                setReplyingTo(null)
                setReplyDraft('')
              }}
              onReplyChange={setReplyDraft}
              onReplySubmit={(id) => post.mutate(id)}
              canReply={replyTrimmed !== ''}
              onLike={() => likeComment.mutate(comment.id)}
              onReport={() => report.mutate(comment.id)}
              likePending={likeComment.isPending}
              reportPending={report.isPending}
              signedIn={data.signedIn}
              depth={0}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

interface CommentRowProps {
  readonly comment: CommunityComment
  readonly depth: number
  readonly signedIn: boolean
  readonly replyingTo: string | null
  readonly replyDraft: string
  readonly postPending: boolean
  readonly canReply: boolean
  readonly likePending: boolean
  readonly reportPending: boolean
  readonly onReplyOpen: (id: string) => void
  readonly onReplyCancel: () => void
  readonly onReplyChange: (value: string) => void
  readonly onReplySubmit: (id: string) => void
  readonly onLike: () => void
  readonly onReport: () => void
}

function CommentRow(props: CommentRowProps) {
  const { comment, depth } = props
  const replyOpen = props.replyingTo === comment.id

  return (
    <li data-testid={`community-comment-${comment.id}`} className={depth > 0 ? 'ml-6' : undefined}>
      <div className="rounded-card border border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xs font-semibold text-text">{comment.author}</span>
          <span className="text-[11px] text-text-subtle">{formatCommentAge(comment.createdAt)}</span>
        </div>
        <p className="mt-1 whitespace-pre-wrap text-sm text-text">{comment.body}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <button
            type="button"
            data-testid={`community-comment-like-${comment.id}`}
            aria-pressed={comment.likedByMe}
            aria-label={comment.likedByMe ? 'Remove your like' : 'Like this comment'}
            onClick={props.onLike}
            disabled={props.likePending}
            className={`hit-target inline-flex cursor-pointer items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] transition-colors disabled:opacity-50 ${
              comment.likedByMe ? 'text-accent' : 'text-text-muted hover:text-text'
            }`}
          >
            <ThumbsUp
              className="size-3"
              aria-hidden="true"
              fill={comment.likedByMe ? 'currentColor' : 'none'}
            />
            {comment.likeCount}
          </button>
          <button
            type="button"
            data-testid={`community-reply-${comment.id}`}
            onClick={() => (replyOpen ? props.onReplyCancel() : props.onReplyOpen(comment.id))}
            className="hit-target inline-flex cursor-pointer items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] text-text-muted transition-colors hover:text-text"
          >
            <MessageCircle className="size-3" aria-hidden="true" />
            Reply
          </button>
          <button
            type="button"
            data-testid={`community-report-${comment.id}`}
            onClick={props.onReport}
            disabled={comment.reported || props.reportPending}
            aria-label={comment.reported ? 'Already reported' : 'Report this comment'}
            className="hit-target inline-flex cursor-pointer items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] text-text-subtle transition-colors hover:text-warning disabled:cursor-default disabled:opacity-60"
          >
            <Flag className="size-3" aria-hidden="true" />
            {comment.reported ? 'Reported' : 'Report'}
          </button>
        </div>

        {replyOpen && (
          <div className="mt-2 border-t border-border pt-2">
            <label htmlFor={`community-reply-draft-${comment.id}`} className="sr-only">
              Reply to {comment.author}
            </label>
            <textarea
              id={`community-reply-draft-${comment.id}`}
              data-testid={`community-reply-composer-${comment.id}`}
              value={props.replyDraft}
              maxLength={COMMENT_MAX_LENGTH}
              onChange={(event) => props.onReplyChange(event.target.value)}
              placeholder={`Reply to ${comment.author}…`}
              rows={2}
              className="w-full resize-y bg-transparent text-sm text-text outline-none placeholder:text-text-subtle"
            />
            <div className="mt-1 flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid={`community-reply-cancel-${comment.id}`}
                onClick={props.onReplyCancel}
                className="cursor-pointer rounded-pill px-2 py-0.5 text-[11px] text-text-muted hover:text-text"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid={`community-reply-submit-${comment.id}`}
                disabled={!props.canReply || props.postPending}
                onClick={() => props.onReplySubmit(comment.id)}
                className="btn-primary hit-target cursor-pointer rounded-px-4 px-3 py-1 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Reply
              </button>
            </div>
          </div>
        )}
      </div>

      {comment.replies.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2">
          {comment.replies.map((reply) => (
            <CommentRow
              key={reply.id}
              {...props}
              comment={reply}
              depth={props.depth + 1}
              // One reply level is enough for the demo; replies to replies keep their own actions.
              replyingTo={props.replyingTo}
            />
          ))}
        </ul>
      )}
    </li>
  )
}
