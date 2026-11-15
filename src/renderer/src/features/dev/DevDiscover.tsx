import { useState } from 'react'

import { FIXTURE_TITLES, createFixtureProvider } from '@shared/discover/fixture'
import type { DiscoverTitle } from '@shared/discover/types'
import { TopBar } from '@/components/TopBar'
import { BrowseTabs } from '@/features/browse/BrowseTabs'
import { RailFeelPanel } from '@/features/dev/RailFeelPanel'
import { DiscoverRail } from '@/features/discover/DiscoverRail'
import { DiscoverScreen } from '@/features/discover/DiscoverScreen'
import { InfoPanel } from '@/features/discover/InfoPanel'
import { TitleCard } from '@/features/discover/TitleCard'
import { useFindInSources } from '@/features/discover/useFindInSources'

/**
 * The Demo-data host for Stage 4.5 (FR-DSC-12, D-68).
 *
 * Everything on this route is invented: 24 "Sample Title" rows and CSS-gradient covers. It sits
 * inside the real `AppLayout` and the real Browse frame (same `TopBar`, same tab strip) so the
 * owner can judge the layout and the states, but it is reachable only from `/dev/*` and says
 * "Demo data" at the top. Nothing here talks to a network, and production navigation cannot
 * reach it.
 *
 * The scenario pills are the point of the page: every state FR-DSC-10 names can be forced
 * without waiting for a real failure. Clicking a card opens the info panel in `phase2` mode, which
 * shows the later "Where to read it" list (FR-DSC-19) with all of its states, styled but inert —
 * the real page lives at `/discover/:id`.
 */
type Scenario = 'ready' | 'loading' | 'opt-in' | 'no-sources' | 'offline' | 'down'

const SCENARIOS: readonly { id: Scenario; label: string }[] = [
  { id: 'ready', label: 'Ready' },
  { id: 'loading', label: 'Loading' },
  { id: 'opt-in', label: 'Opt-in card' },
  { id: 'no-sources', label: 'No sources' },
  { id: 'offline', label: 'Offline' },
  { id: 'down', label: 'AniList down' }
]

/** One provider for the page: the fixture is deterministic, so remounting the screen re-reads it. */
const provider = createFixtureProvider()

/**
 * A rail long enough to need windowing: 120 invented cards, so the >60 path (only the run near the
 * viewport mounted, the rest standing in as spacers) can be felt and measured without a network.
 */
const WINDOW_FIXTURE: DiscoverTitle[] = Array.from({ length: 120 }, (_, index) => {
  const base = FIXTURE_TITLES[index % FIXTURE_TITLES.length]
  return { ...base, id: `${base.id}-window-${index}`, title: `${base.title} ${index + 1}` }
})

export function DevDiscover() {
  const [scenario, setScenario] = useState<Scenario>('ready')
  const [adult, setAdult] = useState(false)
  const [preview, setPreview] = useState<DiscoverTitle | null>(null)
  const findInSources = useFindInSources()

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Browse" />
      <BrowseTabs value="discover" onChange={() => undefined} />

      <div
        data-testid="discover-demo-bar"
        className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface-raised px-6 py-2"
      >
        <span className="rounded-pill bg-warning/15 px-2 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-warning uppercase">
          Demo data
        </span>
        <span className="text-xs text-text-subtle">/dev/discover-fixture</span>

        <div className="ml-2 flex flex-wrap items-center gap-1" role="group" aria-label="Demo state">
          {SCENARIOS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={scenario === id}
              data-testid={`discover-scenario-${id}`}
              onClick={() => setScenario(id)}
              className={`hit-target cursor-pointer rounded-pill border px-2.5 text-xs transition-colors ${
                scenario === id
                  ? 'border-accent bg-accent/15 font-semibold text-accent'
                  : 'border-border text-text-muted hover:border-accent hover:text-text'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-xs text-text-muted">
          <input
            type="checkbox"
            checked={adult}
            onChange={(event) => setAdult(event.target.checked)}
            data-testid="discover-demo-adult"
            className="size-3.5 accent-[var(--color-accent)]"
          />
          18+ content
        </label>

        <button
          type="button"
          onClick={() => setPreview(FIXTURE_TITLES[0])}
          data-testid="discover-demo-phase2"
          className="hit-target ml-auto cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted hover:border-accent hover:text-text"
        >
          Preview of a later version…
        </button>
      </div>

      {/* Dev-only: the rail's numbers, live. Stripped from a production build. */}
      {import.meta.env.DEV ? <RailFeelPanel /> : null}

      {/* Dev-only: a rail past the 60-card threshold, so the windowed path can be felt and measured. */}
      {import.meta.env.DEV ? (
        <section
          className="shrink-0 border-b border-border px-6 pt-3 pb-1"
          data-testid="dev-window-fixture"
        >
          <p className="text-xs text-text-subtle">
            120 cards — past the 60-card threshold the rail mounts only the run near the viewport
            (<span data-testid="dev-window-fixture-count">120</span> cards, spacers for the rest).
          </p>
          <DiscoverRail label="Window fixture" snap>
            {WINDOW_FIXTURE.map((title) => (
              <TitleCard key={title.id} title={title} onOpen={() => undefined} />
            ))}
          </DiscoverRail>
        </section>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <DiscoverScreen
          provider={provider}
          adult={adult}
          scenario={scenario}
          onOptIn={() => setScenario('ready')}
          onRetry={() => setScenario('ready')}
          onAddSource={() => undefined}
          onOpenTitle={setPreview}
        />
      </div>

      {preview !== null ? (
        <InfoPanel
          title={preview}
          mode="phase2"
          onClose={() => setPreview(null)}
          onFindInSources={findInSources}
          onAddSource={() => undefined}
        />
      ) : null}
    </div>
  )
}
