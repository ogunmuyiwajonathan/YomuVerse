import { useState, useSyncExternalStore } from 'react'

import {
  RAIL_FEEL,
  RAIL_FEEL_DEFAULTS,
  railFeelVersion,
  resetRailFeel,
  setRailFeel,
  subscribeRailFeel
} from '@/features/discover/rail'

/**
 * Dev-only tuning panel for the shared rail (owner, 2026-11-15: "I want to tune the feel by hand
 * and then hand you the numbers").
 *
 * It writes straight into `RAIL_FEEL`, which every rail reads at event time, so a slider changes
 * the very next drag — no reload, no rebuild. Rendered only on `/dev/discover-fixture` and only
 * when `import.meta.env.DEV`, so no shipped build carries it.
 */
interface Knob {
  key: keyof typeof RAIL_FEEL
  label: string
  min: number
  max: number
  step: number
  format: (value: number) => string
  hint: string
}

const KNOBS: readonly Knob[] = [
  {
    key: 'dragThresholdPx',
    label: 'Click guard',
    min: 0,
    max: 20,
    step: 1,
    format: (value) => `${value} px`,
    hint: 'Below this a press is still a click'
  },
  {
    key: 'velocityWindowMs',
    label: 'Release window',
    min: 20,
    max: 300,
    step: 10,
    format: (value) => `${value} ms`,
    hint: 'How much of the drag sets the fling speed'
  },
  {
    key: 'friction',
    label: 'Friction',
    min: 0.8,
    max: 0.99,
    step: 0.01,
    format: (value) => value.toFixed(2),
    hint: 'Speed kept per frame — higher glides further'
  },
  {
    key: 'maxFlingCards',
    label: 'Fling cap',
    min: 1,
    max: 12,
    step: 1,
    format: (value) => `${value} cards`,
    hint: 'A fling never travels further than this'
  },
  {
    key: 'snapMs',
    label: 'Snap time',
    min: 0,
    max: 600,
    step: 20,
    format: (value) => `${value} ms`,
    hint: 'The eased settle onto a card edge'
  },
  {
    key: 'hoverScale',
    label: 'Hover lift',
    min: 1,
    max: 1.15,
    step: 0.01,
    format: (value) => `${Math.round(value * 100)} %`,
    hint: 'Card scale on hover and focus'
  },
  {
    key: 'hoverMs',
    label: 'Hover time',
    min: 0,
    max: 500,
    step: 20,
    format: (value) => `${value} ms`,
    hint: 'How long the lift takes'
  }
]

export function RailFeelPanel() {
  const version = useSyncExternalStore(subscribeRailFeel, railFeelVersion, railFeelVersion)
  const [open, setOpen] = useState(false)
  const dirty = KNOBS.some(({ key }) => RAIL_FEEL[key] !== RAIL_FEEL_DEFAULTS[key])

  return (
    <div
      data-testid="rail-feel-panel"
      data-rail-feel-version={version}
      className="shrink-0 border-b border-border bg-surface"
    >
      <div className="flex items-center gap-2 px-6 py-1.5">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          data-testid="rail-feel-toggle"
          className="cursor-pointer text-xs font-semibold text-text-muted hover:text-text"
        >
          Rail feel {open ? '▾' : '▸'}
        </button>
        <span className="text-[0.6875rem] text-text-subtle">
          {dirty ? 'tuned — not the shipped numbers' : 'defaults'}
        </span>
        <button
          type="button"
          onClick={resetRailFeel}
          disabled={!dirty}
          data-testid="rail-feel-reset"
          className="ml-auto cursor-pointer rounded-pill border border-border px-2.5 text-[0.6875rem] text-text-muted disabled:cursor-default disabled:opacity-40 enabled:hover:border-accent enabled:hover:text-text"
        >
          Reset to defaults
        </button>
      </div>

      {open ? (
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 px-6 pb-2.5 lg:grid-cols-4">
          {KNOBS.map(({ key, label, min, max, step, format, hint }) => {
            const id = `rail-feel-${key}`
            return (
              <label key={key} htmlFor={id} title={hint} className="block text-[0.6875rem]">
                <span className="flex items-baseline justify-between gap-2 text-text-muted">
                  <span>{label}</span>
                  <span className="font-mono text-text">{format(RAIL_FEEL[key])}</span>
                </span>
                <input
                  id={id}
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={RAIL_FEEL[key]}
                  data-testid={id}
                  onChange={(event) => setRailFeel({ [key]: Number(event.target.value) })}
                  className="mt-0.5 w-full accent-[var(--color-accent)]"
                />
              </label>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
