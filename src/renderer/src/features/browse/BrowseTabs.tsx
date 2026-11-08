import type { BrowseTab } from '@shared/uiPrefs'

/**
 * Browse's two tabs (FR-DSC-01, D-68).
 *
 * "Sources" is the screen the app has always had; "Discover" is the online catalogue. The strip
 * only renders when `FEATURE_DISCOVER` is on, so production Browse never grows a tab it cannot
 * populate. It is shared by the real screen and `/dev/discover-fixture` so the demo is framed by
 * exactly the control the shipped screen will use.
 */
export function BrowseTabs({
  value,
  onChange
}: {
  value: BrowseTab
  onChange: (next: BrowseTab) => void
}) {
  return (
    <div
      role="tablist"
      aria-label="Browse tabs"
      data-testid="browse-tabs"
      className="flex shrink-0 gap-6 border-b border-border bg-surface px-6"
    >
      {(
        [
          ['discover', 'Discover'],
          ['sources', 'Sources']
        ] as const
      ).map(([tab, label]) => {
        const active = value === tab
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`browse-tab-${tab}`}
            onClick={() => onChange(tab)}
            className={`hit-target -mb-px cursor-pointer border-b-2 text-sm transition-colors ${
              active
                ? 'border-accent font-semibold text-text'
                : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
