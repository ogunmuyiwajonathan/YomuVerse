/**
 * DEV-ONLY preview for the startup splash (FR-NAV-14).
 *
 * The real splash is engine-status driven, which makes it awkward to design: a cold start only
 * happens once and a broken local engine hides the route behind EngineGate. This page renders the
 * same component with every interesting state on demand. It is never linked from the app and the
 * route only exists in a dev build.
 */

import { useEffect, useState } from 'react'

import { StartupSplash } from '@/components/StartupSplash'
import { SPLASH_LONG_WAIT_MS } from '@/lib/splash'
import logoMark from '@/assets/logo-mark.png'

type PreviewEngine = 'starting' | 'slow' | 'ready'

const SPEEDS = [1, 0.5, 0.25] as const
const ENGINES: readonly { readonly value: PreviewEngine; readonly label: string }[] = [
  { value: 'starting', label: 'Starting' },
  { value: 'slow', label: '20 s message' },
  { value: 'ready', label: 'Ready' }
]

function Choice<T extends string | number>({
  label,
  value,
  options,
  onPick,
  testId
}: {
  readonly label: string
  readonly value: T
  readonly options: readonly { readonly value: T; readonly label: string }[]
  readonly onPick: (value: T) => void
  readonly testId: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-28 text-xs text-text-subtle">{label}</span>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          data-testid={`${testId}-${option.value}`}
          aria-pressed={value === option.value}
          onClick={() => onPick(option.value)}
          className={`hit-target cursor-pointer rounded-pill border px-3 py-1 text-xs transition-colors ${
            value === option.value
              ? 'border-accent bg-accent/10 text-accent'
              : 'border-border text-text-muted hover:border-accent hover:text-text'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function DevSplash() {
  const [attempt, setAttempt] = useState(0)
  const [speed, setSpeed] = useState<number>(1)
  const [engine, setEngine] = useState<PreviewEngine>('starting')
  const [collapsed, setCollapsed] = useState(false)
  const [reduced, setReduced] = useState(false)
  const [leaving, setLeaving] = useState(false)

  // "Ready" replays the hand-off after a beat so the landing can be studied frame by frame.
  useEffect(() => {
    if (engine !== 'ready') return
    const timer = setTimeout(() => setLeaving(true), 1200 / speed)
    return () => clearTimeout(timer)
  }, [engine, speed, attempt])

  if (!import.meta.env.DEV) return null

  const replay = (): void => {
    setLeaving(false)
    setEngine('starting')
    setAttempt((value) => value + 1)
  }

  return (
    <div className="relative h-full w-full" data-testid="dev-splash">
      {/* The real splash measures these attributes; the dev preview supplies stand-ins. */}
      <div
        className="fixed top-5 left-6 z-[100] flex items-center gap-2"
        data-testid="dev-splash-targets"
      >
        <img src={logoMark} alt="" data-splash-target="logo" className="size-9" />
        {!collapsed ? (
          <span
            data-splash-target="wordmark"
            className="text-[1.375rem] leading-none font-semibold tracking-tight text-text"
          >
            YomuVerse
          </span>
        ) : null}
      </div>
      <StartupSplash
        key={attempt}
        leaving={engine === 'ready' && leaving}
        reducedMotion={reduced}
        elapsedMs={engine === 'slow' ? SPLASH_LONG_WAIT_MS : 300}
        speed={speed}
        collapsed={collapsed}
      />
      <div
        className="fixed right-4 bottom-4 z-[300] flex max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-card border border-border bg-surface-raised/95 p-4 shadow-2xl backdrop-blur-sm"
        data-testid="dev-splash-controls"
      >
        <div className="flex items-center justify-between gap-6">
          <div>
            <h2 className="text-sm font-semibold">Splash preview</h2>
            <p className="font-mono text-[11px] text-text-subtle">/dev/splash · dev only</p>
          </div>
          <button
            type="button"
            onClick={replay}
            data-testid="dev-splash-replay"
            className="hit-target cursor-pointer rounded-pill bg-accent px-3 py-1.5 text-xs font-medium text-bg"
          >
            Replay
          </button>
        </div>
        <Choice
          label="Speed"
          value={speed}
          options={SPEEDS.map((value) => ({ value, label: `${value}x` }))}
          onPick={setSpeed}
          testId="dev-splash-speed"
        />
        <Choice
          label="Engine"
          value={engine}
          options={ENGINES}
          onPick={setEngine}
          testId="dev-splash-engine"
        />
        <Choice
          label="Sidebar"
          value={collapsed ? 'collapsed' : 'expanded'}
          options={[
            { value: 'expanded', label: 'Expanded' },
            { value: 'collapsed', label: 'Collapsed' }
          ]}
          onPick={(value) => setCollapsed(value === 'collapsed')}
          testId="dev-splash-sidebar"
        />
        <Choice
          label="Motion"
          value={reduced ? 'reduced' : 'full'}
          options={[
            { value: 'full', label: 'Full' },
            { value: 'reduced', label: 'Reduced' }
          ]}
          onPick={(value) => setReduced(value === 'reduced')}
          testId="dev-splash-motion"
        />
      </div>
    </div>
  )
}
