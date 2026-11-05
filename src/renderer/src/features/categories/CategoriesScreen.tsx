import { FolderOpen } from 'lucide-react'

import { CATEGORIES_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { TopBar } from '@/components/TopBar'
import { toast } from '@/store/toasts'

/** Stage 4 ships category management; this is its designed empty state. */
export function CategoriesScreen() {
  return (
    <div className="flex h-full flex-col">
      <TopBar title="Categories" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EmptyState
          title={CATEGORIES_EMPTY_STATE.title}
          description={CATEGORIES_EMPTY_STATE.description}
          glyph={<FolderOpen aria-hidden="true" className="size-7" />}
          action={
            <button
              type="button"
              onClick={() => toast.info('Categories arrive with your library. You will be able to add one once you have added manga.')}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              {CATEGORIES_EMPTY_STATE.actionLabel}
            </button>
          }
        />
      </div>
    </div>
  )
}
