import type { BrowseTab } from '@shared/uiPrefs'

/**
 * Discover's two tabs (FR-DSC-01, D-68).
 *
 * "Sources" is the screen the app has always had; "Catalogue" is the online catalogue. The strip
 * only renders when `FEATURE_DISCOVER` is on, so production never grows a tab it cannot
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
      aria-label="Discover tabs"
      data-testid="browse-tabs"
      className="flex shrink-0 items-center gap-1 border-b border-border"
    >
      {(
        [
          ['discover', 'Catalogue'],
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
            data-tour={tab === 'discover' ? 'browse-discover-tab' : 'browse-sources-tab'}
            onClick={() => onChange(tab)}
            className={`hit-target -mb-px cursor-pointer rounded-t-card border-b-2 px-4 text-sm transition-colors ${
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
