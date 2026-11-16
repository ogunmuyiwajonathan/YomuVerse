import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BookmarkCheck, BookmarkPlus, Loader2 } from 'lucide-react'
import { useState } from 'react'

import { toast } from '@/store/toasts'
import { libraryActionLabel } from '@shared/library'

/**
 * The title page's per-source bookmark (owner ask: bookmark from the more-info page).
 *
 * A Discover title can be offered by several sources, and the shelf holds **that source's** copy —
 * so the bookmark sits on the candidate row it belongs to, not on the page as a whole. A page-wide
 * button would silently pick a source for the reader and never say which copy it shelved.
 *
 * Membership is read from the shelf query itself (`['library']`, the key Library and Details
 * already use), so the button cannot drift from what the Library will show. The write, the Undo
 * toast and the cache invalidation are the same rules as Details' toggle; only the trigger and the
 * shape differ.
 */
export function SourceBookmark({ mangaId, title }: { mangaId: number; title: string }) {
  const [pending, setPending] = useState(false)
  const queryClient = useQueryClient()
  const shelf = useQuery({
    queryKey: ['library'],
    queryFn: () => window.api.libraryList(),
    staleTime: 0
  })
  const inLibrary =
    shelf.data?.ok === true && shelf.data.data.some((entry) => entry.id === mangaId)

  async function apply(next: boolean): Promise<boolean> {
    setPending(true)
    try {
      const result = await window.api.librarySet({ mangaId, inLibrary: next })
      if (!result.ok) {
        toast.error('Could not update your library', result.error.message)
        return false
      }
      // Wait for the shelf to answer: the button reads its state from that query, so it flips
      // when the engine says so, not when the click says so.
      await queryClient.invalidateQueries({ queryKey: ['library'] })
      await queryClient.invalidateQueries({ queryKey: ['details', mangaId] })
      return true
    } finally {
      setPending(false)
    }
  }

  function toggle(): void {
    if (pending) return
    const next = !inLibrary
    void (async () => {
      if (!(await apply(next))) return
      toast.success(next ? 'Added to library' : 'Removed from library', title, {
        label: 'Undo',
        run: () => {
          void apply(!next)
        }
      })
    })()
  }

  const label = libraryActionLabel(inLibrary)

  return (
    <button
      type="button"
      data-testid={`source-bookmark-${mangaId}`}
      onClick={toggle}
      disabled={pending}
      aria-pressed={inLibrary}
      aria-label={label}
      title={label}
      className={`hit-target inline-flex shrink-0 cursor-pointer items-center rounded-pill border p-2 transition-colors disabled:cursor-wait ${
        inLibrary
          ? 'border-accent/60 bg-accent/10 text-accent hover:bg-accent/15'
          : 'border-border text-text-muted hover:border-accent hover:text-text'
      }`}
    >
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      ) : inLibrary ? (
        <BookmarkCheck className="size-3.5" aria-hidden="true" />
      ) : (
        <BookmarkPlus className="size-3.5" aria-hidden="true" />
      )}
    </button>
  )
}
