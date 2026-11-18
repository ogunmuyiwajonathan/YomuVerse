/**
 * Novels Browse (Stage B - not in this build).
 *
 * Renders under the shared Novels header — no banner or ScreenHeader of its own.
 */

import { Compass } from 'lucide-react'

import { EmptyState } from '@/components/EmptyState'

export function NovelBrowseScreen() {
  return (
    <div className="pb-10" data-testid="novels-browse">
      <EmptyState
        title="Browse novels"
        description="Find novels from sources you add. Coming soon."
        glyph={<Compass aria-hidden="true" className="size-7" />}
      />
    </div>
  )
}
