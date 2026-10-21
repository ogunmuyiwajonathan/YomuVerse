import { useCallback, useEffect, useRef, useState } from 'react'

import type { EngineStatusView } from '@shared/engine'
import type { FolderCheck, SetupInfo } from '@shared/setup'
import { formatBytes } from '@shared/setup'
import type { Settings } from '@shared/settings'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/store/toasts'

interface SetupWizardProps {
  /** Called once `setupCompleted` is saved; the gate then mounts the shell. */
  onComplete: () => void
}

const STEPS = [
  { id: 1, title: 'Welcome to YomuVerse' },
  { id: 2, title: 'Where should your data live?' },
  { id: 3, title: 'Start the engine' },
  { id: 4, title: 'Extension repos' },
  { id: 5, title: 'Adult content' },
  { id: 6, title: 'You are ready' }
] as const

const LAST_STEP = STEPS.length - 1

function isReady(view: EngineStatusView | null): boolean {
  return view?.status === 'ready'
}

/** FR-SETUP-01..07: a resumable, full-screen first-launch wizard (no sidebar). */
export function SetupWizard({ onComplete }: SetupWizardProps) {
  const [step, setStep] = useState(0)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [info, setInfo] = useState<SetupInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Step 2: folders.
  const [dataCheck, setDataCheck] = useState<FolderCheck | null>(null)
  const [downloadsCheck, setDownloadsCheck] = useState<FolderCheck | null>(null)
  const [moving, setMoving] = useState(false)

  // Step 3: engine.
  const [engine, setEngine] = useState<EngineStatusView | null>(null)
  const [logs, setLogs] = useState<string[] | null>(null)
  const [showLogs, setShowLogs] = useState(false)
  const engineAsked = useRef(false)

  // Step 4: repos.
  const [repos, setRepos] = useState<string[]>([])
  const [repoInput, setRepoInput] = useState('')
  const [rejected, setRejected] = useState<{ url: string; reason: string }[]>([])
  const [repoBusy, setRepoBusy] = useState(false)
  const seeded = useRef(false)

  // Step 5: 18+.
  const [adult, setAdult] = useState(false)
  const [confirmAdult, setConfirmAdult] = useState(false)

  const api = window.api

  const refreshInfo = useCallback(async () => {
    const [next, current] = await Promise.all([api.setupInfo(), api.settingsGet()])
    setInfo(next)
    setSettings(current)
    return { info: next, settings: current }
  }, [api])

  // Resume where the wizard was closed (FR-SETUP-07).
  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const current = await api.settingsGet()
        if (!active) return
        setSettings(current)
        setAdult(current.showAdultContent)
        setRepos(current.repos)
        const resume = Math.min(LAST_STEP, Math.max(0, current.setupStep > 0 ? current.setupStep - 1 : 0))
        setStep(resume)
        const nextInfo = await api.setupInfo()
        if (active) setInfo(nextInfo)
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : String(cause))
      }
    })()
    return () => {
      active = false
    }
  }, [api])

  const go = useCallback(
    (next: number) => {
      setError(null)
      setStep(next)
      // Persisted before the UI moves, so a crash mid-step still resumes here (FR-SETUP-07).
      void api.settingsSet({ setupStep: next + 1 }).catch(() => undefined)
    },
    [api]
  )

  // --- Step 2: folder checks ----------------------------------------------------------------

  useEffect(() => {
    if (step !== 1 || info === null) return
    let active = true
    void (async () => {
      const [data, downloads] = await Promise.all([
        api.setupCheckFolder(info.dataDir),
        api.setupCheckFolder(info.downloadsDir)
      ])
      if (!active) return
      setDataCheck(data)
      setDownloadsCheck(downloads)
    })()
    return () => {
      active = false
    }
  }, [step, info, api])

  async function chooseDataFolder(): Promise<void> {
    setError(null)
    const picked = await api.pickFolder('Choose the Data folder')
    if (picked.kind === 'cancelled') return
    if (picked.kind === 'failed') {
      setError(picked.message)
      return
    }
    const check = await api.setupCheckFolder(picked.path)
    setDataCheck(check)
    if (!check.ok) {
      setError(check.message)
      return
    }

    setMoving(true)
    try {
      // Saves the current step first, then copies settings + the empty DB, writes the pointer
      // and relaunches. The new process resumes the wizard here.
      await api.settingsSet({ setupStep: 2 })
      await api.setupSetDataDir(picked.path)
    } catch (cause) {
      setMoving(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function chooseDownloadsFolder(): Promise<void> {
    setError(null)
    const picked = await api.pickFolder('Choose the Downloads folder')
    if (picked.kind === 'cancelled') return
    if (picked.kind === 'failed') {
      setError(picked.message)
      return
    }
    const check = await api.setupCheckFolder(picked.path)
    setDownloadsCheck(check)
    if (!check.ok) {
      setError(check.message)
      return
    }
    try {
      const saved = await api.settingsSet({ downloadsDir: picked.path })
      setSettings(saved)
      await refreshInfo()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function resetDownloadsToDefault(): Promise<void> {
    const saved = await api.settingsSet({ downloadsDir: null })
    setSettings(saved)
    await refreshInfo()
  }

  // --- Step 3: engine ------------------------------------------------------------------------

  useEffect(() => {
    if (step !== 2) return undefined
    let active = true

    const unsubscribe = api.onEngineStatus((view) => {
      if (active) setEngine(view)
    })

    void (async () => {
      try {
        const current = await api.engineStatus()
        if (!active) return
        setEngine(current)
        if (current.status === 'stopped' && !engineAsked.current) {
          engineAsked.current = true
          await api.engineRestart()
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : String(cause))
      }
    })()

    return () => {
      active = false
      unsubscribe()
    }
  }, [step, api])

  async function retryEngine(): Promise<void> {
    setError(null)
    setShowLogs(false)
    setLogs(null)
    try {
      await api.engineRestart()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function viewLogs(): Promise<void> {
    setShowLogs((open) => !open)
    if (logs === null) {
      try {
        setLogs(await api.engineLogs())
      } catch {
        setLogs([])
      }
    }
  }

  // --- Step 4: repos -------------------------------------------------------------------------

  useEffect(() => {
    if (step !== 3 || seeded.current) return
    seeded.current = true
    let active = true

    void (async () => {
      try {
        const current = await api.settingsGet()
        let list = current.repos
        if (list.length === 0) {
          const seed = await api.setupSeedRepos()
          if (seed.length > 0) {
            setRepoBusy(true)
            const saved = await api.setupSetRepos(seed)
            list = [...saved.repos]
            if (active) {
              setRejected([...saved.rejected])
              toast.success(`Preloaded ${saved.repos.length} repos`, 'The engine is adding them in the background.')
            }
            setRepoBusy(false)
          }
        }
        if (active) setRepos(list)
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : String(cause))
      }
    })()

    return () => {
      active = false
    }
  }, [step, api])

  async function addRepo(): Promise<void> {
    const url = repoInput.trim()
    if (url === '') return
    setRepoBusy(true)
    setError(null)
    try {
      const saved = await api.setupSetRepos([...repos, url])
      setRepos([...saved.repos])
      setRejected([...saved.rejected])
      if (saved.rejected.length === 0) setRepoInput('')
      else setError(saved.rejected[0]?.reason ?? 'That repo URL cannot be used.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRepoBusy(false)
    }
  }

  // --- Step 5/6: adult + finish ---------------------------------------------------------------

  async function finish(target: '/extensions' | '/library'): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await api.settingsSet({ setupCompleted: true, setupStep: STEPS.length })
      window.location.hash = `#${target}`
      onComplete()
    } catch (cause) {
      setBusy(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const canContinue =
    !busy &&
    (step !== 1 || (dataCheck?.ok === true && downloadsCheck?.ok === true)) &&
    (step !== 2 || isReady(engine)) &&
    (step !== 3 || !repoBusy)

  return (
    <div data-testid="setup-wizard" data-step={step + 1} className="flex min-h-dvh flex-col bg-bg">
      <header className="flex items-center justify-between border-b border-border px-8 py-4">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-pill bg-surface-raised text-accent">
            ◓
          </span>
          <span className="text-sm font-semibold tracking-wide">YomuVerse</span>
        </div>
        <p className="text-xs text-text-subtle">
          Step {step + 1} of {STEPS.length}
        </p>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-8 py-10">
        <p className="text-xs font-semibold tracking-wide text-accent uppercase">{STEPS[step]?.title}</p>
        <h1 data-testid="setup-title" className="mt-2 text-2xl font-semibold">
          {step === 0
            ? 'A calm place to read.'
            : step === 1
              ? 'Two folders, one choice.'
              : step === 2
                ? 'The engine does the heavy lifting.'
                : step === 3
                  ? 'Repos bring the sources.'
                  : step === 4
                    ? 'Your library, your rules.'
                    : 'Everything is ready.'}
        </h1>

        {error ? (
          <p role="alert" data-testid="setup-error" className="mt-3 rounded-card border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="mt-6">
          {step === 0 ? (
            <div className="space-y-3 text-sm text-text-muted">
              <p>
                YomuVerse keeps your library, settings and downloads on this computer. Nothing is
                uploaded, and there is no account to create.
              </p>
              <p>
                The first launch takes a minute: the engine starts, and you choose where your files
                live. You can change the Downloads folder at any time.
              </p>
            </div>
          ) : null}

          {step === 1 && info !== null ? (
            <div className="space-y-4">
              <FolderRow
                label="Data folder"
                path={info.dataDir}
                check={dataCheck}
                onChange={() => void chooseDataFolder()}
                testid="setup-data"
                note={
                  info.customDataDir
                    ? 'Your choice is saved in data-location.json.'
                    : 'The default. YomuVerse keeps settings, the library database and caches here.'
                }
              />
              <FolderRow
                label="Downloads folder"
                path={info.downloadsDir}
                check={downloadsCheck}
                onChange={() => void chooseDownloadsFolder()}
                testid="setup-downloads"
                note="Downloaded chapters go here. Changing it later only affects new downloads."
              />
              {settings?.downloadsDir ? (
                <button
                  type="button"
                  onClick={() => void resetDownloadsToDefault()}
                  className="cursor-pointer text-xs text-text-muted underline-offset-2 hover:text-text hover:underline"
                >
                  Use the default Downloads folder
                </button>
              ) : null}
              {moving ? (
                <p role="status" className="rounded-card border border-accent/40 bg-accent/10 px-3 py-2 text-sm">
                  Moving the data and restarting YomuVerse. The wizard will resume here.
                </p>
              ) : null}
            </div>
          ) : null}

          {step === 2 ? (
            <EngineStep
              view={engine}
              logs={logs}
              showLogs={showLogs}
              onRetry={() => void retryEngine()}
              onLogs={() => void viewLogs()}
            />
          ) : null}

          {step === 3 ? (
            <div className="space-y-4">
              {repos.length > 0 ? (
                <ul data-testid="setup-repo-list" className="space-y-2">
                  {repos.map((repo) => (
                    <li key={repo} className="flex items-center gap-3 rounded-card bg-surface-raised px-3 py-2 text-sm">
                      <span aria-hidden="true" className="text-success">●</span>
                      <span className="min-w-0 flex-1 truncate font-mono text-xs">{repo}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-text-muted">
                  No repos yet. An extension repo is a URL that lists installable sources.
                </p>
              )}

              <div className="flex gap-2">
                <input
                  data-testid="setup-repo-input"
                  type="url"
                  value={repoInput}
                  onChange={(event) => setRepoInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void addRepo()
                  }}
                  placeholder="https://example.test/repo/index.json"
                  aria-label="Extension repo URL"
                  className="hit-target min-w-0 flex-1 rounded-card border border-border bg-surface px-3 text-sm outline-none focus:border-accent"
                />
                <button
                  type="button"
                  data-testid="setup-add-repo"
                  disabled={repoBusy || repoInput.trim() === ''}
                  onClick={() => void addRepo()}
                  className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {repoBusy ? 'Adding…' : 'Add repo'}
                </button>
              </div>

              {rejected.length > 0 ? (
                <ul className="space-y-1 text-xs text-danger">
                  {rejected.map((item) => (
                    <li key={`${item.url}-${item.reason}`}>
                      {item.url}: {item.reason}
                    </li>
                  ))}
                </ul>
              ) : null}

              <p className="text-xs text-text-subtle">
                The engine fetches each repo's index in the background. Extensions are installed later
                from the Extensions screen.
              </p>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-4">
              <label className="flex items-start gap-3 rounded-card bg-surface-raised p-4">
                <input
                  data-testid="setup-adult-toggle"
                  type="checkbox"
                  checked={adult}
                  onChange={(event) => {
                    if (event.target.checked) {
                      setConfirmAdult(true)
                      return
                    }
                    setAdult(false)
                    void api.settingsSet({ showAdultContent: false }).catch(() => undefined)
                  }}
                  className="mt-1 size-4 accent-[var(--color-accent)]"
                />
                <span>
                  <span className="block text-sm font-medium">Show 18+ content</span>
                  <span className="mt-1 block text-xs text-text-muted">
                    Off by default. Turning it on asks you to confirm that you are an adult; you can
                    turn it off again in Settings.
                  </span>
                </span>
              </label>
            </div>
          ) : null}

          {step === 5 ? (
            <div className="space-y-4 text-sm text-text-muted">
              <p>
                Setup is done. Install your first extension to start building a library, or skip and
                add one later.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="setup-finish-extension"
                  disabled={busy}
                  onClick={() => void finish('/extensions')}
                  className="btn-primary hit-target cursor-pointer rounded-pill px-4 text-sm font-semibold disabled:opacity-50"
                >
                  Install your first extension
                </button>
                <button
                  type="button"
                  data-testid="setup-finish-skip"
                  disabled={busy}
                  onClick={() => void finish('/library')}
                  className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
                >
                  Skip for now
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </main>

      <footer className="border-t border-border px-8 py-4">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
          <button
            type="button"
            data-testid="setup-back"
            disabled={step === 0 || busy || moving}
            onClick={() => go(Math.max(0, step - 1))}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            Back
          </button>

          {step < LAST_STEP ? (
            <button
              type="button"
              data-testid="setup-continue"
              disabled={!canContinue}
              onClick={() => go(step + 1)}
              className="btn-primary hit-target cursor-pointer rounded-pill px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
            >
              {step === 2 && !isReady(engine) ? 'Waiting for the engine…' : 'Continue'}
            </button>
          ) : null}
        </div>
      </footer>

      <ConfirmDialog
        open={confirmAdult}
        title="Show 18+ content?"
        description="This will let YomuVerse show adult sources and titles. Confirm that you are 18 or older. You can turn it off again at any time."
        confirmLabel="I am 18 or older"
        cancelLabel="Keep it off"
        onCancel={() => setConfirmAdult(false)}
        onConfirm={() => {
          setConfirmAdult(false)
          setAdult(true)
          void api
            .settingsSet({ showAdultContent: true, adultConfirmedAt: new Date().toISOString() })
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
        }}
      />
    </div>
  )
}

function FolderRow(props: {
  label: string
  path: string
  check: FolderCheck | null
  note: string
  testid: string
  onChange: () => void
}) {
  const { label, path, check, note, testid, onChange } = props
  return (
    <div data-testid={testid} className="rounded-card bg-surface-raised p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          <p className="mt-1 truncate font-mono text-xs text-text" title={path}>
            {path}
          </p>
        </div>
        <button
          type="button"
          data-testid={`${testid}-change`}
          onClick={onChange}
          className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text"
        >
          Change
        </button>
      </div>
      <p className="mt-2 text-xs text-text-muted">{note}</p>
      <p className="mt-2 text-xs" role="status">
        {check === null ? (
          <span className="text-text-subtle">Checking…</span>
        ) : check.ok ? (
          <span className="text-success">
            Writable · {formatBytes(check.freeBytes)} free of {formatBytes(check.totalBytes)}
          </span>
        ) : (
          <span className="text-danger">{check.message ?? 'This folder cannot be used.'}</span>
        )}
      </p>
    </div>
  )
}

function EngineStep(props: {
  view: EngineStatusView | null
  logs: string[] | null
  showLogs: boolean
  onRetry: () => void
  onLogs: () => void
}) {
  const { view, logs, showLogs, onRetry, onLogs } = props

  if (view === null) {
    return <p className="text-sm text-text-muted">Reading engine status…</p>
  }

  if (view.status === 'failed') {
    return (
      <div className="space-y-3">
        <p role="alert" data-testid="setup-engine-failed" className="rounded-card border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger">
          The engine did not start: {view.reason ?? 'unknown reason'}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            data-testid="setup-engine-retry"
            onClick={onRetry}
            className="btn-primary hit-target cursor-pointer rounded-pill px-4 text-sm font-semibold"
          >
            Retry
          </button>
          <button
            type="button"
            data-testid="setup-engine-logs"
            onClick={onLogs}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            {showLogs ? 'Hide logs' : 'View logs'}
          </button>
        </div>
        {showLogs ? (
          <pre className="max-h-64 overflow-auto rounded-card bg-surface-raised p-3 font-mono text-xs whitespace-pre-wrap">
            {logs === null || logs.length === 0 ? 'No engine output was captured.' : logs.join('\n')}
          </pre>
        ) : null}
      </div>
    )
  }

  return (
    <div data-testid="setup-engine-status" data-status={view.status} className="space-y-3">
      <div className="flex items-center gap-3 rounded-card bg-surface-raised px-4 py-3">
        <span
          aria-hidden="true"
          className={`size-2.5 rounded-pill ${view.status === 'ready' ? 'bg-success' : 'animate-pulse bg-warning'}`}
        />
        <p className="text-sm">
          {view.status === 'ready'
            ? `Engine ready${view.engineVersion ? ` · v${view.engineVersion}` : ''}`
            : view.status === 'starting'
              ? 'Starting the engine…'
              : 'Preparing the engine…'}
        </p>
      </div>
      <p className="text-xs text-text-muted">
        The engine runs on this computer only. It is bound to 127.0.0.1 with fresh credentials each launch.
      </p>
    </div>
  )
}
