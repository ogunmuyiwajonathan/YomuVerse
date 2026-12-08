import { useState } from 'react'
import { Info } from 'lucide-react'

import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'
import { Wordmark } from '@/components/Wordmark'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { TourReplayCard } from '@/features/tour/TourReplayCard'
import { toast } from '@/store/toasts'

/** `navigator.userAgent` is the only runtime string the renderer can read without another IPC. */
function runtimeLabel(): string {
  const ua = navigator.userAgent
  const electron = /Electron\/([\d.]+)/u.exec(ua)?.[1]
  const chrome = /Chrome\/([\d.]+)/u.exec(ua)?.[1]
  const parts: string[] = []
  if (electron) parts.push(`Electron ${electron}`)
  if (chrome) parts.push(`Chromium ${chrome}`)
  return parts.length > 0 ? parts.join(' · ') : 'Unknown runtime'
}

/**
 * FR-ABOUT-01…04.
 *
 * Versions come from Electron (`app:getVersion`) and from the engine snapshot main publishes, not
 * from package.json or a renderer guess. The lockup is the composed `<img>` + text pair the sidebar
 * uses; `logo-full.png` is not in this repository yet, so About does not pretend to have it.
 *
 * Check for updates is missing on purpose: `electron-updater` is FR-ABOUT-05, Stage 8. A button
 * that cannot check would be worse than the sentence below saying when it arrives.
 */
export function AboutScreen({ version }: { version: string }) {
  const engine = useEngineStatus()
  const [opening, setOpening] = useState(false)

  async function copyDiagnostics(): Promise<void> {
    const lines = [
      `YomuVerse ${version}`,
      `Engine: ${engine?.status ?? 'unknown'}${engine?.engineVersion ? ` (${engine.engineVersion})` : ''}`,
      `Engine port: ${engine?.port ?? '—'}`,
      `Engine restarts: ${engine?.restarts ?? 0}`,
      `Self-test: ${engine?.selfTest ?? 'pending'}`,
      `Runtime: ${runtimeLabel()}`,
      `Platform: ${navigator.platform || 'unknown'}`,
      `User agent: ${navigator.userAgent}`
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast.success('Diagnostics copied', 'Versions and engine state only — no titles or reading list.')
    } catch (cause) {
      toast.error(
        'Could not copy diagnostics',
        cause instanceof Error ? cause.message : String(cause)
      )
    }
  }

  async function openLogs(): Promise<void> {
    setOpening(true)
    try {
      await window.api?.engineOpenLogs()
    } catch (cause) {
      toast.error('Could not open the logs', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setOpening(false)
    }
  }

  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        <WindowBar
          testid="about-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>

        <div className="mx-auto w-full max-w-3xl px-6 pt-5">
          <ScreenHeader
            icon={<Info aria-hidden="true" className="size-5" />}
            title="About"
            subtitle="The engine, the versions and the diagnostics behind YomuVerse."
          />
        </div>

        <div className="mx-auto w-full max-w-3xl px-6 py-6" data-testid="about">
          <div className="flex items-center gap-3">
            <span className="scale-125">
              <Wordmark />
            </span>
          </div>
          <p className="mt-3 text-sm text-text-muted" data-testid="about-version">
            Version {version}
          </p>
          <p className="mt-1 text-xs text-text-subtle">{runtimeLabel()}</p>

          <dl className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-card bg-surface-raised p-4">
              <dt className="text-xs text-text-subtle">Engine</dt>
              <dd className="mt-1 text-sm font-medium" data-testid="about-engine">
                {engine?.status ?? 'unknown'}
                {engine?.engineVersion ? ` · ${engine.engineVersion}` : ''}
              </dd>
            </div>
            <div className="rounded-card bg-surface-raised p-4">
              <dt className="text-xs text-text-subtle">Security self-test</dt>
              <dd className="mt-1 text-sm font-medium">{engine?.selfTest ?? 'pending'}</dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="about-logs"
              onClick={() => void openLogs()}
              disabled={opening}
              className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
            >
              {opening ? 'Opening…' : 'View logs'}
            </button>
            <button
              type="button"
              data-testid="about-copy-diagnostics"
              onClick={() => void copyDiagnostics()}
              className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
            >
              Copy diagnostics
            </button>
          </div>
          <p className="mt-2 text-xs text-text-muted">
            Update checks arrive with the release channel in a later build.
          </p>

          <TourReplayCard />

          <p className="mt-8 max-w-prose text-sm">
            YomuVerse does not host or provide any manga content. Sources come from extensions you
            install yourself.
          </p>

          <section aria-label="Credits" className="mt-8">
            <h2 className="text-xs font-semibold tracking-wide text-text-subtle uppercase">
              Credits and licences
            </h2>
            <ul className="mt-2 space-y-1 text-xs text-text-muted">
              <li>Built on Suwayomi-Server (github.com/Suwayomi/Suwayomi-Server), distributed under its own licence.</li>
              <li>Reading experience inspired by Mihon.</li>
              <li>
                Open-source libraries: React, Electron, TanStack Query, Tailwind CSS, lucide icons.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
