import { LibraryBig } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { LIBRARY_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'

/** Stage 4 ships the library; this is its designed empty state and entry point. */
export function LibraryScreen() {
  const navigate = useNavigate()
  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* No title bar here any more, but the frameless window still needs a drag strip. */}
        <WindowBar
          testid="library-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<LibraryBig aria-hidden="true" className="size-5" />}
            title="Library"
            subtitle="Your shelf, ready when you are."
          />
        </div>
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
