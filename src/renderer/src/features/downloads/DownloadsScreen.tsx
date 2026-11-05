import { Download } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { DOWNLOADS_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { TopBar } from '@/components/TopBar'

/** Stage 5 ships the downloads screen; this is its designed empty state. */
export function DownloadsScreen() {
  const navigate = useNavigate()
  return (
    <div className="flex h-full flex-col">
      <TopBar title="Downloads" />
      <div className="min-h-0 flex-1 overflow-y-auto">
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
