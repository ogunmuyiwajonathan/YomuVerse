import { useQueryClient } from '@tanstack/react-query'
import { BookmarkCheck, BookmarkPlus, Loader2 } from 'lucide-react'
import { useState } from 'react'

import type { DiscoveryManga } from '@shared/discovery'
import { libraryToggleLabel } from '@shared/library'
import { notifyTourAction, TOUR_ACTION_STEPS } from '@/features/tour/actionBridge'
import { toast } from '@/store/toasts'

/**
 * FR-DET-10: the one place a title is put on the shelf.
 *
 * Adding is reversible, so the confirmation is a toast with **Undo**, never a dialog (FR-UI-06).
 * The button prints the state it is in ("In library") and the state a click would produce
 * ("Add to library"), because a single word that means two things reads as a toggle with no
 * label. The engine's answer is the authority: `setInLibrary` follows the returned value, not the
 * optimistic one, so a refused write cannot leave the button lying.
 */
export function LibraryToggle({ manga }: { manga: DiscoveryManga }) {
  const [inLibrary, setInLibrary] = useState(manga.inLibrary)
  const [pending, setPending] = useState(false)
  const queryClient = useQueryClient()

  async function apply(next: boolean): Promise<boolean> {
    setPending(true)
    try {
      const result = await window.api.librarySet({ mangaId: manga.id, inLibrary: next })
      if (!result.ok) {
        toast.error('Could not update your library', result.error.message)
        return false
      }
      setInLibrary(result.data.inLibrary)
      if (next) notifyTourAction(TOUR_ACTION_STEPS.libraryAdded)
      // The shelf reads the same engine rows, so it has to be asked again on its next visit.
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      // The details cache was written before this click; without this, returning to the page
      // would show the state from before the write and the next click would be a no-op.
      void queryClient.invalidateQueries({ queryKey: ['details', manga.id] })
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
      toast.success(next ? 'Added to library' : 'Removed from library', manga.title, {
        label: 'Undo',
        run: () => {
          void apply(!next)
        }
      })
    })()
  }

  return (
    <button
      type="button"
      data-testid="details-library-toggle"
      data-tour="title-add-library"
      onClick={toggle}
      disabled={pending}
      aria-pressed={inLibrary}
      className={`hit-target inline-flex cursor-pointer items-center gap-2 rounded-card border px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-wait ${
        inLibrary
          ? 'border-accent/60 text-accent hover:bg-accent/10'
          : 'border-border text-text-muted hover:border-accent hover:text-text'
      }`}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : inLibrary ? (
        <BookmarkCheck className="size-4" aria-hidden="true" />
      ) : (
        <BookmarkPlus className="size-4" aria-hidden="true" />
      )}
      {libraryToggleLabel(inLibrary)}
    </button>
  )
}
