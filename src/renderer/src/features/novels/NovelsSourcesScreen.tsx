/**
 * Novels Sources (Stage B - not in this build).
 *
 * Renders under the shared Novels header — no banner or ScreenHeader of its own.
 */

import { Puzzle } from 'lucide-react'

import { EmptyState } from '@/components/EmptyState'

export function NovelsSourcesScreen() {
  return (
    <div className="pb-10" data-testid="novels-sources">
      <EmptyState
        title="Sources"
        description="Plugin repositories and local import. Coming soon."
        glyph={<Puzzle aria-hidden="true" className="size-7" />}
      />
    </div>
  )
}
