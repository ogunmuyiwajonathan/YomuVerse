/**
 * DEV-ONLY preview for the update UI (FR-ABOUT-05k, FR-ABOUT-05s).
 *
 * The real updater only has something to say when a release exists, which is exactly the state a
 * dev build does not have. This page mounts the three real surfaces against the mock adapter and
 * lets every state be forced, so the icon, the panel, the launch card and the offline copy can be
 * designed and reviewed before `electron-updater` is connected in the final stage. Nothing links
 * here and the mock never runs on its own, so a packaged build cannot reach this page without a
 * typed URL.
 */

import { useState } from 'react'
import type { LaunchContext } from '@shared/updater/policy'
import type { UpdaterPhase, UpdaterRelease } from '@shared/updater/types'
import { useUpdaterStore } from '@/store/updater'
import { LaunchCard } from '@/features/updater/LaunchCard'
import { UpdateButton } from '@/features/updater/UpdateButton'
import { UpdatePanel } from '@/features/updater/UpdatePanel'
import { ICON_GLYPH_SIZE, ICON_RING_STROKE, ICON_SIZE } from '@/features/updater/updateLayout'

/**
 * A release shaped like the one the real updater will forward, notes included: a heading, prose,
 * bullets, inline code and a fenced block exercise every block and inline rule of the renderer.
 */
const DEV_RELEASE: UpdaterRelease = {
  version: '0.1.0',
  currentVersion: '0.0.1',
  publishedAt: '2026-12-04T10:00:00.000Z',
  sizeBytes: 84_000_000,
  notes: [
    '# What changed',
    '',
    'This release makes the **reader** remember where you stopped, and adds `Ctrl+K` to every screen.',
    '',
    '## Reader',
    '',
    '- Resume restores the exact page, not the chapter start.',
    '- Horizontal mode keeps your direction per title.',
    '- Press `F` for full screen.',
    '',
    '## Fixes',
    '',
    '- Downloads no longer restart from zero after a cancel.',
    '- Long chapter lists scroll without a jump.',
    '',
    '### Notes',
    '',
    'See the [full changelog](https://example.com/changelog) for the rest.',
    '',
    '```',
    'npm install && npm run build',
    '```'
  ].join('\n'),
  critical: false,
  url: 'https://github.com/ogunmuyiwajonathan/yomuverse/releases/tag/v0.1.0'
}

type DevPhase = Exclude<UpdaterPhase, 'idle' | 'checking'> | 'skipped' | 'no-release'

const PHASES: readonly { readonly value: DevPhase; readonly label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'downloading', label: 'Downloading 42%' },
  { value: 'ready', label: 'Ready' },
  { value: 'error', label: 'Error' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'no-release', label: 'No release' }
]

const CONTEXT_FLAGS: readonly { readonly key: keyof LaunchContext; readonly label: string }[] = [
  { key: 'tourActive', label: 'Tour active' },
  { key: 'wizardActive', label: 'Wizard active' },
  { key: 'splashVisible', label: 'Splash visible' },
  { key: 'inReader', label: 'In reader' },
  { key: 'otherPopupOpen', label: 'Other popup open' },
  { key: 'onMainPage', label: 'On a main page' }
]

const BUTTON =
  'hit-target cursor-pointer rounded-pill border border-border px-3 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-40 shrink-0 text-xs text-text-subtle">{label}</span>
      {children}
    </div>
  )
}

export function DevUpdater() {
  const phase = useUpdaterStore((store) => store.phase)
  const release = useUpdaterStore((store) => store.release)
  const progress = useUpdaterStore((store) => store.progress)
  const skippedVersion = useUpdaterStore((store) => store.skippedVersion)
  const panelOpen = useUpdaterStore((store) => store.panelOpen)
  const cardOpen = useUpdaterStore((store) => store.cardOpen)
  const online = useUpdaterStore((store) => store.online)
  const waitingForConnection = useUpdaterStore((store) => store.waitingForConnection)
  const downloadsInProgress = useUpdaterStore((store) => store.downloadsInProgress)
  const updatedTo = useUpdaterStore((store) => store.updatedTo)
  const iconPosition = useUpdaterStore((store) => store.iconPosition)
  const setIconPosition = useUpdaterStore((store) => store.setIconPosition)

  const devSet = useUpdaterStore((store) => store.devSet)
  const setOnline = useUpdaterStore((store) => store.setOnline)
  const setDownloadsInProgress = useUpdaterStore((store) => store.setDownloadsInProgress)
  const openCard = useUpdaterStore((store) => store.openCard)
  const closeCard = useUpdaterStore((store) => store.closeCard)
  const resetSkip = useUpdaterStore((store) => store.resetSkip)
  const markUpdatedTo = useUpdaterStore((store) => store.markUpdatedTo)
  const dismissUpdatedCard = useUpdaterStore((store) => store.dismissUpdatedCard)

  const [flags, setFlags] = useState<LaunchContext>({
    online: true,
    tourActive: false,
    wizardActive: false,
    splashVisible: false,
    inReader: false,
    otherPopupOpen: false,
    onMainPage: true
  })

  const context: LaunchContext = { ...flags, online }

  const pick = (value: DevPhase): void => {
    if (value === 'no-release') {
      devSet({ phase: 'idle', release: null, skipped: false })
      return
    }
    if (value === 'skipped') {
      devSet({ phase: 'available', release: DEV_RELEASE, skipped: true })
      return
    }
    devSet({
      phase: value,
      release: DEV_RELEASE,
      skipped: false,
      progress: value === 'downloading' ? 42 : null,
      error: value === 'error' ? 'The download stopped. Check your connection.' : null
    })
  }

  return (
    <div className="space-y-4 p-6 pb-24 text-sm">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Update UI fixture</h1>
        <p className="text-xs text-text-muted">
          FR-ABOUT-05k/05s · mock updater only · idle, checking, available, downloading, ready,
          error, skipped and offline. The real surfaces are mounted, not copies.
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">State</h2>
        <Row label="Forget and idle">
          <button type="button" className={BUTTON} onClick={() => pick('no-release')}>
            Idle, no release
          </button>
          <button
            type="button"
            className={BUTTON}
            onClick={() => devSet({ phase: 'checking', release: DEV_RELEASE })}
          >
            Checking (release held)
          </button>
        </Row>
        <Row label="Release states">
          {PHASES.map((option) => (
            <button
              key={option.value}
              type="button"
              data-testid={`dev-phase-${option.value}`}
              className={BUTTON}
              onClick={() => pick(option.value)}
            >
              {option.label}
            </button>
          ))}
        </Row>
        <Row label="Critical release">
          <button
            type="button"
            className={BUTTON}
            onClick={() => devSet({ phase: 'available', release: { ...DEV_RELEASE, critical: true } })}
          >
            Available, critical
          </button>
        </Row>
        <Row label="Connectivity">
          <button
            type="button"
            data-testid="dev-online"
            className={BUTTON}
            onClick={() => setOnline(!online)}
          >
            {online ? 'Go offline' : 'Go online'}
          </button>
          <button
            type="button"
            className={BUTTON}
            onClick={() => setDownloadsInProgress(downloadsInProgress === 0 ? 2 : 0)}
          >
            {downloadsInProgress === 0 ? 'Pretend 2 downloads' : 'Clear downloads'}
          </button>
        </Row>
        <Row label="Launch card">
          <button type="button" className={BUTTON} onClick={() => openCard(context)}>
            Open card now
          </button>
          <button type="button" className={BUTTON} onClick={closeCard}>
            Close card
          </button>
          <button type="button" className={BUTTON} onClick={() => markUpdatedTo('0.1.0')}>
            Post-update card
          </button>
          <button type="button" className={BUTTON} onClick={dismissUpdatedCard}>
            Clear post-update
          </button>
          <button type="button" className={BUTTON} onClick={resetSkip}>
            Reset skipped version
          </button>
        </Row>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Launch context</h2>
        <p className="text-xs text-text-muted">
          Mirrors what the app shell will pass in: a tour, the wizard, the splash, the reader or
          another popup each suppresses the card (FR-ABOUT-05n).
        </p>
        <div className="flex flex-wrap gap-3">
          {CONTEXT_FLAGS.map((flag) => (
            <label key={flag.key} className="flex items-center gap-2 text-xs text-text-muted">
              <input
                type="checkbox"
                checked={flags[flag.key]}
                onChange={(event) =>
                  setFlags((current) => ({ ...current, [flag.key]: event.target.checked }))
                }
              />
              {flag.label}
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-1 rounded-card border border-border bg-surface-raised p-3 font-mono text-xs text-text-muted">
        <div>phase: {phase}</div>
        <div>release: {release === null ? 'null' : `v${release.version}`}</div>
        <div>progress: {progress === null ? 'null' : `${progress}%`}</div>
        <div>skippedVersion: {skippedVersion ?? 'null'}</div>
        <div>panelOpen: {String(panelOpen)}</div>
        <div>cardOpen: {String(cardOpen)}</div>
        <div>online: {String(online)}</div>
        <div>waitingForConnection: {String(waitingForConnection)}</div>
        <div>downloadsInProgress: {downloadsInProgress}</div>
        <div>updatedTo: {updatedTo ?? 'null'}</div>
        <div>
          iconPosition: {iconPosition.x.toFixed(2)} / {iconPosition.y.toFixed(2)}
        </div>
        <div>
          icon: {ICON_SIZE}px · glyph {ICON_GLYPH_SIZE}px · ring {ICON_RING_STROKE}px
        </div>
        <button
          type="button"
          data-testid="dev-updater-center-icon"
          onClick={() => setIconPosition({ x: 0.5, y: 0.5 })}
          className="cursor-pointer rounded-pill border border-border px-2 py-0.5 text-left text-text-muted transition-colors hover:border-accent hover:text-text"
        >
          Move icon to center
        </button>
      </section>

      <UpdateButton />
      <UpdatePanel />
      <LaunchCard context={context} />
    </div>
  )
}
