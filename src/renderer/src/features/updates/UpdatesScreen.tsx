import { RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { UPDATES_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { TopBar } from '@/components/TopBar'

/** Stage 6 ships the updates feed; this is its designed empty state. */
export function UpdatesScreen() {
  const navigate = useNavigate()
  return (
    <div className="flex h-full flex-col">
      <TopBar title="Updates" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EmptyState
          title={UPDATES_EMPTY_STATE.title}
          description={UPDATES_EMPTY_STATE.description}
          glyph={<RefreshCw aria-hidden="true" className="size-7" />}
          action={
            <button
              type="button"
              onClick={() => navigate(UPDATES_EMPTY_STATE.actionTo)}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              {UPDATES_EMPTY_STATE.actionLabel}
            </button>
          }
        />
      </div>
    </div>
  )
}
