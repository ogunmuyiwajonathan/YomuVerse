import { LibraryBig } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { LIBRARY_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { TopBar } from '@/components/TopBar'

/** Stage 4 ships the library; this is its designed empty state and entry point. */
export function LibraryScreen() {
  const navigate = useNavigate()
  return (
    <div className="flex h-full flex-col">
      <TopBar title="Library" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EmptyState
          title={LIBRARY_EMPTY_STATE.title}
          description={LIBRARY_EMPTY_STATE.description}
          glyph={<LibraryBig aria-hidden="true" className="size-7" />}
          action={
            <button
              type="button"
              onClick={() => navigate(LIBRARY_EMPTY_STATE.actionTo)}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              {LIBRARY_EMPTY_STATE.actionLabel}
            </button>
          }
        />
      </div>
    </div>
  )
}
