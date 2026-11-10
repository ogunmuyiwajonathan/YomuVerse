import { Download } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { DOWNLOADS_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'

/** Stage 5 ships the downloads screen; this is its designed empty state. */
export function DownloadsScreen() {
  const navigate = useNavigate()
  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* No title bar here any more, but the frameless window still needs a drag strip. */}
        <WindowBar
          testid="downloads-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<Download aria-hidden="true" className="size-5" />}
            title="Downloads"
            subtitle="Chapters kept for reading offline."
          />
        </div>
        <EmptyState
          title={DOWNLOADS_EMPTY_STATE.title}
          description={DOWNLOADS_EMPTY_STATE.description}
          glyph={<Download aria-hidden="true" className="size-7" />}
          action={
            <button
              type="button"
              onClick={() => navigate(DOWNLOADS_EMPTY_STATE.actionTo)}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              {DOWNLOADS_EMPTY_STATE.actionLabel}
            </button>
          }
        />
      </div>
    </div>
  )
}
