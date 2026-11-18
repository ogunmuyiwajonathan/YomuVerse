/**
 * Novels Updates (Stage C - not in this build).
 *
 * Renders under the shared Novels header — no banner or ScreenHeader of its own.
 */

import { RefreshCw } from 'lucide-react'

import { EmptyState } from '@/components/EmptyState'

export function NovelsUpdatesScreen() {
  return (
    <div className="pb-10" data-testid="novels-updates">
      <EmptyState
        title="Updates"
        description="New chapters since your last visit. Coming soon."
        glyph={<RefreshCw aria-hidden="true" className="size-7" />}
      />
    </div>
  )
}
