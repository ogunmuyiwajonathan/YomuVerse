import { FolderOpen } from 'lucide-react'

import { CATEGORIES_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'

/** Stage 4 ships category management; this is its designed empty state. */
export function CategoriesScreen() {
  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* No title bar here any more, but the frameless window still needs a drag strip. */}
        <WindowBar
          testid="categories-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<FolderOpen aria-hidden="true" className="size-5" />}
            title="Categories"
            subtitle="Sort your library into shelves."
          />
        </div>
        <EmptyState
          title={CATEGORIES_EMPTY_STATE.title}
          description={CATEGORIES_EMPTY_STATE.description}
          glyph={<FolderOpen aria-hidden="true" className="size-7" />}
          action={
            <button
              type="button"
              onClick={() =>
                toast.info(
                  'Categories arrive with your library. You will be able to add one once you have added manga.'
                )
              }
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
