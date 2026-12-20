import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, Download, FolderOpen, LoaderCircle, TriangleAlert } from 'lucide-react'

import type { EngineStatusView } from '@shared/engine'
import { optionForView, type ViewOption } from '@shared/reader/modes'
import type { FolderCheck, SetupInfo } from '@shared/setup'
import { formatBytes, repoUrlProblem } from '@shared/setup'
import type { Settings } from '@shared/settings'
import logoMark from '@/assets/logo-mark.png'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { WindowBar } from '@/components/WindowBar'
import { describeFailure, reportFailure } from '@/lib/errors'
import { applyTheme } from '@/lib/theme'
import { SetupBackdrop } from './SetupBackdrop'
import {
  isLowSpace,
  lookAndFeelPatch,
  SETUP_DEFAULT_DIRECTION,
  SETUP_DEFAULT_THEME,
  SETUP_DIRECTIONS,
  SETUP_THEMES,
  type SetupTheme
} from './lookAndFeel'
import { isVerifiedRepo, orderRepos, repoTip, repoTipText } from './repoTips'

interface SetupWizardProps {
  /** Called once `setupCompleted` is saved; the gate then mounts the shell. */
  onComplete: () => void
}

/**
 * FR-SETUP-01..07: a resumable, full-screen first-launch wizard (no sidebar).
 *
 * Six steps: the welcome and the folder choice share the first screen (the mockup the owner
 * approved), then Look & feel (theme + reading direction, owner request 2026-12-20), engine,
 * repos, 18+ and finish. The engine is still deferred until its own step.
 */
const STEPS = [
  { id: 1, title: 'Welcome' },
  { id: 2, title: 'Look & feel' },
  { id: 3, title: 'Engine' },
  { id: 4, title: 'Repos' },
  { id: 5, title: 'Adult content' },
  { id: 6, title: 'Ready' }
] as const

const LAST_STEP = STEPS.length - 1

/** One card surface over the art: translucent enough to keep the glow, opaque enough to read. */
const CARD =
  'rounded-card border border-white/10 bg-surface/70 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.7)] backdrop-blur-md'

function isReady(view: EngineStatusView | null): boolean {
  return view?.status === 'ready'
}

export function SetupWizard({ onComplete }: SetupWizardProps) {
  const [step, setStep] = useState(0)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [info, setInfo] = useState<SetupInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Step 2: Look & feel (owner request 2026-12-20). Defaults: System + right-to-left manga.
  const [themeChoice, setThemeChoice] = useState<SetupTheme>(SETUP_DEFAULT_THEME)
  const [directionChoice, setDirectionChoice] = useState<ViewOption>(SETUP_DEFAULT_DIRECTION)

  /**
   * Every wizard failure goes through here: the owner reads a translated sentence, the log
   * keeps the IPC text. A failed step must never render "Error invoking remote method ...".
   */
  const fail = useCallback((cause: unknown) => {
    reportFailure('setup', cause)
    setError(describeFailure(cause).message)
  }, [])

  // Step 1: folders.
  const [dataCheck, setDataCheck] = useState<FolderCheck | null>(null)
  const [downloadsCheck, setDownloadsCheck] = useState<FolderCheck | null>(null)
  const [moving, setMoving] = useState(false)

  // Step 2: engine.
  const [engine, setEngine] = useState<EngineStatusView | null>(null)
  const [logs, setLogs] = useState<string[] | null>(null)
  const [showLogs, setShowLogs] = useState(false)
  const engineAsked = useRef(false)

  // Step 3: repos.
  const [repos, setRepos] = useState<string[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [repoInput, setRepoInput] = useState('')
  const [rejected, setRejected] = useState<{ url: string; reason: string }[]>([])
  const seeded = useRef(false)

  /**
   * Verified stores are always fetched, so they are always part of the set that Continue sends —
   * even if an earlier run of the wizard left one out of `selected`.
   */
  const orderedRepos = useMemo(() => orderRepos(repos), [repos])
  const verifiedCount = useMemo(() => orderedRepos.filter(isVerifiedRepo).length, [orderedRepos])
  const effectiveSelected = useMemo(() => {
    const next = new Set(selected)
    for (const repo of orderedRepos) if (isVerifiedRepo(repo)) next.add(repo)
    return next
  }, [selected, orderedRepos])

  // Step 4: 18+.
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
        // Resuming past Look & feel: reflect what Continue saved there, so Back shows it.
        if (current.setupStep >= 3) {
          setThemeChoice(
            current.theme === 'dark' || current.theme === 'light' ? current.theme : 'system'
          )
          setDirectionChoice(
            optionForView({
              mode: current.reader.mode === 'webtoon' ? 'webtoon' : 'paged',
              direction: current.reader.direction,
              stripGaps: current.reader.stripGaps
            })
          )
        }
        const resume = Math.min(LAST_STEP, Math.max(0, current.setupStep > 0 ? current.setupStep - 1 : 0))
        setStep(resume)
        const nextInfo = await api.setupInfo()
        if (active) setInfo(nextInfo)
      } catch (cause) {
        if (active) fail(cause)
      }
    })()
    return () => {
      active = false
    }
  }, [api, fail])

  const go = useCallback(
    (next: number) => {
      setError(null)
      setRejected([])
      setStep(next)
      // Persisted before the UI moves, so a crash mid-step still resumes here (FR-SETUP-07).
      void api.settingsSet({ setupStep: next + 1 }).catch(() => undefined)
    },
    [api]
  )

  // --- Step 1: folder checks ----------------------------------------------------------------

  useEffect(() => {
    if (step !== 0 || info === null) return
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
      // Saves this merged first step, then copies settings + the empty DB, writes the pointer
      // and relaunches. The new process resumes the wizard on the same screen.
      await api.settingsSet({ setupStep: 1 })
      await api.setupSetDataDir(picked.path)
    } catch (cause) {
      setMoving(false)
      fail(cause)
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
      fail(cause)
    }
  }

  async function resetDownloadsToDefault(): Promise<void> {
    const saved = await api.settingsSet({ downloadsDir: null })
    setSettings(saved)
    await refreshInfo()
  }

  // --- Step 2: Look & feel ------------------------------------------------------------------

  function previewTheme(value: SetupTheme): void {
    // Live preview: paint immediately; the choice is persisted on Continue.
    setThemeChoice(value)
    applyTheme(value)
  }

  // Entering Look & feel previews the current choice (System paints the dark palette for now).
  useEffect(() => {
    if (step === 1) applyTheme(themeChoice)
  }, [step, themeChoice])

  /**
   * Persists the one theme + reader default in the same settings.json the Settings screen writes.
   * The reader object is sent whole: settings:set merges top level only.
   */
  async function continueFromLook(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const current = await api.settingsGet()
      await api.settingsSet(lookAndFeelPatch(themeChoice, directionChoice, current.reader))
      go(step + 1)
    } catch (cause) {
      fail(cause)
    } finally {
      setBusy(false)
    }
  }

  // --- Step 3: engine -----------------------------------------------------------------------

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
        if (active) fail(cause)
      }
    })()

    return () => {
      active = false
      unsubscribe()
    }
  }, [step, api, fail])

  async function retryEngine(): Promise<void> {
    setError(null)
    setShowLogs(false)
    setLogs(null)
    try {
      await api.engineRestart()
    } catch (cause) {
      fail(cause)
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

  // --- Step 4: repos ------------------------------------------------------------------------

  useEffect(() => {
    if (step !== 3) return
    if (seeded.current) return
    seeded.current = true
    let active = true

    void (async () => {
      try {
        const current = await api.settingsGet()
        // Seeds are only offered here: nothing reaches settings or the engine until Continue,
        // so deselecting a repo genuinely means it is never added (FR-SETUP-04, D-02).
        const list = current.repos.length > 0 ? current.repos : await api.setupSeedRepos()
        if (!active) return
        setRepos([...list])
        setSelected(new Set(list))
      } catch (cause) {
        if (active) fail(cause)
      }
    })()

    return () => {
      active = false
    }
  }, [step, api, fail])

  function toggleRepo(url: string, on: boolean): void {
    // A verified store is locked on; the checkbox is disabled, so this is only belt and braces.
    if (!on && isVerifiedRepo(url)) return
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(url)
      else next.delete(url)
      return next
    })
    setRejected([])
    setError(null)
  }

  function addRepo(): void {
    const url = repoInput.trim()
    if (url === '') return

    const problem = repoUrlProblem(url)
    if (problem !== null) {
      setError(`${url}: ${problem}`)
      return
    }

    const existing = repos.find((repo) => {
      try {
        return new URL(repo).href === new URL(url).href
      } catch {
        return repo === url
      }
    })
    if (existing !== undefined) {
      setSelected((prev) => new Set(prev).add(existing))
    } else {
      setRepos((prev) => [...prev, url])
      setSelected((prev) => new Set(prev).add(url))
    }
    setRepoInput('')
    setRejected([])
    setError(null)
  }

  /**
   * Continue from the repos step: the first and only place the choice is persisted, so the server
   * is never asked to add a repo the user has not confirmed. Reconcile is add-only (D-02/D-57).
   */
  async function continueFromRepos(): Promise<void> {
    setBusy(true)
    setError(null)
    setNotice(null)
    setRejected([])
    try {
      const saved = await api.setupSetRepos([...effectiveSelected])
      setRepos([...saved.repos])
      // The engine reports what it could not load. The selection has to shrink with the list or
      // the "N of M selected" counter describes repos that are no longer there ("6 of 5").
      setSelected(new Set(saved.repos))
      if (saved.rejected.length > 0) {
        // Repos are optional choices (owner, 2026-12-15): a partial or offline failure must
        // not trap setup behind a red error. The loaded repos are already saved; say so
        // softly and let Continue proceed without the rest.
        setRejected([...saved.rejected])
        setNotice(
          'Some repos could not be reached right now — likely your internet connection. The ones that loaded are saved; you can add the rest later in Extensions → Repos.'
        )
        return
      }
      go(step + 1)
    } catch (cause) {
      fail(cause)
    } finally {
      setBusy(false)
    }
  }

  // --- Step 6: finish ------------------------------------------------------------------------

  async function finish(target: '/extensions' | '/library'): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await api.settingsSet({ setupCompleted: true, setupStep: STEPS.length })
      window.location.hash = `#${target}`
      onComplete()
    } catch (cause) {
      setBusy(false)
      fail(cause)
    }
  }

  const canContinue =
    !busy &&
    (step !== 0 || (dataCheck?.ok === true && downloadsCheck?.ok === true)) &&
    (step !== 2 || isReady(engine))

  const primaryLabel =
    step === 0
      ? dataCheck === null || downloadsCheck === null
        ? 'Checking folders…'
        : 'Get Started'
      : step === 1 && busy
        ? 'Saving…'
        : step === 2 && !isReady(engine)
          ? 'Waiting for the engine…'
          : step === 3 && busy
            ? 'Saving repos…'
            : step === 3 && notice !== null
              ? 'Continue without them'
              : 'Continue'

  return (
    <div data-testid="setup-wizard" data-step={step + 1} className="relative flex h-dvh flex-col">
      <SetupBackdrop />

      {/* Transparent on purpose: the hero artwork runs to the top edge, so a solid bar reads
          as a band across the top. The caption overlay paints no fill of its own (see
          titleBarOverlay in src/main/index.ts), so nothing shows behind the buttons either. */}
      <WindowBar className="relative z-10 pl-6 sm:pl-10">
        <div className="flex items-center gap-2.5">
          <img data-testid="setup-logo" src={logoMark} alt="" aria-hidden="true" className="size-8 shrink-0" />
          <span className="text-sm font-semibold tracking-wide">
            Yomu<span className="text-accent">Verse</span>
          </span>
        </div>
        <p className="ml-auto truncate text-xs text-text-muted">
          Step {step + 1} of {STEPS.length}
        </p>
      </WindowBar>

      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-6 py-4 sm:px-10">
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center">
          <div className={step === 0 ? 'text-center' : ''}>
            {step === 0 ? (
              <>
                <img
                  data-testid="setup-welcome-logo"
                  src={logoMark}
                  alt=""
                  aria-hidden="true"
                  className="mx-auto size-12"
                />
                <p className="mt-3 text-[11px] font-semibold tracking-[0.2em] text-accent uppercase">
                  First launch
                </p>
                <h1 data-testid="setup-title" className="mt-2 text-3xl font-semibold tracking-tight">
                  Welcome to YomuVerse
                </h1>
                <p className="mt-2 text-lg text-white/90">
                  A calm place to read.
                </p>
                <p className="mx-auto mt-2 max-w-lg text-sm text-text-muted">
                  Your library, settings and downloads stay on this computer. Nothing is uploaded, and
                  there is no account to create.
                </p>
              </>
            ) : (
              <>
                <p className="text-[11px] font-semibold tracking-[0.2em] text-accent uppercase">
                  {STEPS[step]?.title}
                </p>
                <h1 data-testid="setup-title" className="mt-2 text-3xl font-semibold tracking-tight">
                  {step === 1
                    ? 'Make it yours.'
                    : step === 2
                      ? 'The engine does the heavy lifting.'
                      : step === 3
                        ? 'Repos bring the sources.'
                        : step === 4
                          ? 'Your library, your rules.'
                          : 'Everything is ready.'}
                </h1>
                <p className="mt-2 text-sm text-text-muted">
                  {step === 1
                    ? 'Pick how YomuVerse looks and how pages turn. Both are saved with your settings and can be changed later.'
                    : step === 2
                      ? 'It runs only on this computer, bound to 127.0.0.1 with fresh credentials each launch.'
                      : step === 3
                        ? 'A repo is a URL that lists installable extensions. YomuVerse asks the engine to add it.'
                        : step === 4
                          ? 'Adult content stays off unless you confirm that you are 18 or older.'
                          : 'Your library is set up. Folders and content choices can be changed later in Settings.'}
                </p>
              </>
            )}

            {error ? (
              <p
                role="alert"
                data-testid="setup-error"
                className="mx-auto mt-4 max-w-xl rounded-card border border-danger/50 bg-danger/10 px-3 py-2 text-left text-sm text-danger"
              >
                {error}
              </p>
            ) : null}

            {notice ? (
              <p
                role="status"
                data-testid="setup-repo-notice"
                className="mx-auto mt-4 flex max-w-xl items-center gap-3 rounded-card border border-accent/40 bg-accent/10 px-3 py-2 text-left text-sm text-text"
              >
                <span className="min-w-0 flex-1">{notice}</span>
                <button
                  type="button"
                  onClick={() => void continueFromRepos()}
                  disabled={busy}
                  className="hit-target shrink-0 cursor-pointer rounded-pill border border-accent/50 px-3 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Try again
                </button>
              </p>
            ) : null}

            <div className={step === 0 ? 'mt-6 text-left' : 'mt-5'}>
              {step === 0 && info === null ? (
                <p className="flex items-center justify-center gap-2 text-center text-sm text-text-muted">
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                  Reading your folders…
                </p>
              ) : null}

              {step === 0 && info !== null ? (
                <div className="space-y-3">
                  <FolderRow
                    icon={<FolderOpen aria-hidden="true" className="size-4" />}
                    label="Data folder"
                    path={info.dataDir}
                    check={dataCheck}
                    onChange={() => void chooseDataFolder()}
                    testid="setup-data"
                    note={
                      info.customDataDir
                        ? 'Your choice is saved in data-location.json.'
                        : 'Your library, settings and extensions.'
                    }
                  />
                  <FolderRow
                    icon={<Download aria-hidden="true" className="size-4" />}
                    label="Downloads folder"
                    path={info.downloadsDir}
                    check={downloadsCheck}
                    onChange={() => void chooseDownloadsFolder()}
                    testid="setup-downloads"
                    note="Downloaded chapters and offline files."
                  />

                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 text-xs text-text-muted">
                    {settings?.downloadsDir ? (
                      <button
                        type="button"
                        onClick={() => void resetDownloadsToDefault()}
                        className="cursor-pointer rounded-pill underline-offset-2 hover:text-text hover:underline"
                      >
                        Use the default Downloads folder
                      </button>
                    ) : (
                      <span />
                    )}
                    <span>You can change the Downloads folder later in Settings.</span>
                  </div>

                  {moving ? (
                    <p
                      role="status"
                      className="flex items-center gap-2 rounded-card border border-accent/40 bg-accent/10 px-3 py-2 text-sm"
                    >
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                      Moving your library and restarting YomuVerse. The wizard will resume here.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {step === 1 ? (
                <div className={`${CARD} space-y-4 p-4 sm:p-5`} data-testid="setup-look">
                  <div role="radiogroup" aria-labelledby="setup-theme-label">
                    <p id="setup-theme-label" className="text-sm font-medium">
                      Theme
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {SETUP_THEMES.map((theme) => {
                        const active = themeChoice === theme.value
                        return (
                          <button
                            key={theme.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            data-testid={`setup-theme-${theme.value}`}
                            onClick={() => previewTheme(theme.value)}
                            className={`hit-target cursor-pointer rounded-card border px-3 py-2 text-left transition-colors ${
                              active
                                ? 'border-accent bg-accent/15 text-text'
                                : 'border-white/10 bg-bg/40 text-text-muted hover:border-accent/60 hover:text-text'
                            }`}
                          >
                            <span className="block text-sm font-medium">{theme.label}</span>
                            <span className="mt-0.5 block text-xs text-text-muted">{theme.hint}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div role="radiogroup" aria-labelledby="setup-direction-label">
                    <p id="setup-direction-label" className="text-sm font-medium">
                      Default reading direction
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {SETUP_DIRECTIONS.map((option) => {
                        const active = directionChoice === option.value
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            data-testid={`setup-direction-${option.value}`}
                            onClick={() => setDirectionChoice(option.value)}
                            className={`hit-target cursor-pointer rounded-card border px-3 py-2 text-left transition-colors ${
                              active
                                ? 'border-accent bg-accent/15 text-text'
                                : 'border-white/10 bg-bg/40 text-text-muted hover:border-accent/60 hover:text-text'
                            }`}
                          >
                            <span className="flex items-center justify-between gap-2">
                              <span className="block text-sm font-medium">{option.label}</span>
                              <DirectionHint option={option.value} />
                            </span>
                            <span className="mt-0.5 block text-xs text-text-muted">{option.hint}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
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
                <div className="space-y-3">
                  {repos.length > 0 ? (
                    <ul data-testid="setup-repo-list" className="space-y-2">
                      {orderedRepos.map((repo, index) => {
                        const tip = repoTip(repo)
                        const locked = isVerifiedRepo(repo)
                        const checked = locked || effectiveSelected.has(repo)
                        return (
                          <Fragment key={repo}>
                            {index === verifiedCount && verifiedCount > 0 ? (
                              <li
                                aria-hidden="true"
                                data-testid="setup-repo-divider"
                                className="!mt-4 border-t border-border/60"
                              />
                            ) : null}
                            <li
                              data-testid={`setup-repo-${index}`}
                              title={
                                locked
                                  ? 'Included by default. Remove it later under Extensions → Repos.'
                                  : undefined
                              }
                              className={`${CARD} px-4 py-2.5 transition-opacity ${checked ? '' : 'opacity-60'}`}
                            >
                              <label
                                className={`flex items-start gap-3 ${locked ? 'cursor-default' : 'cursor-pointer'}`}
                              >
                                <input
                                  data-testid={`setup-repo-toggle-${index}`}
                                  type="checkbox"
                                  checked={checked}
                                  disabled={locked}
                                  onChange={(event) => toggleRepo(repo, event.target.checked)}
                                  className={`mt-0.5 size-4 shrink-0 accent-[var(--color-accent)] ${
                                    locked ? 'cursor-default' : 'cursor-pointer'
                                  }`}
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="flex min-w-0 items-center gap-2">
                                    <span
                                      className="min-w-0 truncate font-mono text-xs"
                                      title={repo}
                                    >
                                      {repo}
                                    </span>
                                    {tip?.unverified ? (
                                      <span
                                        data-testid={`setup-repo-unverified-${index}`}
                                        className="shrink-0 rounded-pill border border-warning/40 px-1.5 py-0.5 text-[10px] leading-none text-warning"
                                      >
                                        (unverified)
                                      </span>
                                    ) : null}
                                  </span>
                                  {tip ? (
                                    <span className="mt-1 block text-xs text-text-muted">{repoTipText(tip)}</span>
                                  ) : null}
                                </span>
                              </label>
                            </li>
                          </Fragment>
                        )
                      })}
                    </ul>
                  ) : (
                    <p className="text-sm text-text-muted">
                      No repos yet. An extension repo is a URL that lists installable sources.
                    </p>
                  )}
                
                  <p className="mt-2 text-xs text-text-muted">
                    You can add Mihon repos too — Mihon extension repos use the same format and
                    work with YomuVerse. Look for a URL that ends in index.json or index.min.json.
                  </p>
                
                  <div className="flex gap-2">
                    <input
                      data-testid="setup-repo-input"
                      type="url"
                      value={repoInput}
                      onChange={(event) => {
                        setRepoInput(event.target.value)
                        setRejected([])
                        setError(null)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') addRepo()
                      }}
                      placeholder="https://example.test/repo/index.json"
                      aria-label="Extension repo URL"
                      className="hit-target min-w-0 flex-1 rounded-card border border-white/10 bg-bg/50 px-3 text-sm outline-none backdrop-blur-sm focus:border-accent"
                    />
                    <button
                      type="button"
                      data-testid="setup-add-repo"
                      disabled={repoInput.trim() === ''}
                      onClick={addRepo}
                      className="hit-target cursor-pointer rounded-pill border border-white/15 px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Add repo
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

                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <p className="text-text-subtle">
                      The engine only fetches the repos you leave selected. Nothing is added until
                      you press Continue.
                    </p>
                    <span data-testid="setup-repo-count" className="shrink-0 text-text-muted">
                      {effectiveSelected.size} of {repos.length} selected
                    </span>
                  </div>

                  {effectiveSelected.size === 0 ? (
                    <p className="text-xs text-warning">
                      No repos selected — there will be no sources until you add one.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {step === 4 ? (
                <label className={`${CARD} flex items-start gap-3 p-4 sm:p-5`}>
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
                    className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]"
                  />
                  <span>
                    <span className="block text-sm font-medium">Show 18+ content</span>
                    <span className="mt-1 block text-xs text-text-muted">
                      Off by default. Turning it on asks you to confirm that you are an adult; you can
                      turn it off again in Settings.
                    </span>
                  </span>
                </label>
              ) : null}

              {step === 5 ? (
                <div className={`${CARD} space-y-4 p-5`}>
                  <p className="text-sm text-text-muted">
                    Install your first extension to start building a library, or skip and add one later.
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
                      className="hit-target cursor-pointer rounded-pill border border-white/15 px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
                    >
                      Skip for now
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 px-6 pb-5 pt-2 sm:px-10">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3">
          <button
            type="button"
            data-testid="setup-back"
            disabled={step === 0 || busy || moving}
            onClick={() => {
              if (step === 1) {
                // Leaving Look & feel without Continue: put the saved palette back.
                applyTheme(settings?.theme ?? SETUP_DEFAULT_THEME)
              }
              go(Math.max(0, step - 1))
            }}
            className="hit-target cursor-pointer rounded-pill border border-white/15 bg-bg/30 px-5 text-sm text-text-muted backdrop-blur-sm transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-0"
          >
            Back
          </button>

          {step < LAST_STEP ? (
            <button
              type="button"
              data-testid="setup-continue"
              disabled={!canContinue}
              onClick={() => {
                if (step === 1) void continueFromLook()
                else if (step === 3 && notice !== null) go(step + 1)
                else if (step === 3) void continueFromRepos()
                else go(step + 1)
              }}
              className="btn-primary hit-target cursor-pointer rounded-pill px-6 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
            >
              {primaryLabel}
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
            .catch((cause: unknown) => fail(cause))
        }}
      />
    </div>
  )
}

function FolderRow(props: {
  icon: ReactNode
  label: string
  path: string
  check: FolderCheck | null
  note: string
  testid: string
  onChange: () => void
}) {
  const { icon, label, path, check, note, testid, onChange } = props
  return (
    <div data-testid={testid} className={`${CARD} p-4`}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-card bg-accent/10 text-accent">
          {icon}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">{label}</p>
              <p className="mt-0.5 text-xs text-text-muted">{note}</p>
            </div>
            <button
              type="button"
              data-testid={`${testid}-change`}
              onClick={onChange}
              aria-label={`Change the ${label.toLowerCase()}`}
              className="hit-target shrink-0 cursor-pointer rounded-pill border border-white/15 px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text"
            >
              Change
            </button>
          </div>

          <div className="mt-2 flex min-w-0 items-center rounded-card border border-white/10 bg-bg/40 px-3 py-1.5">
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-text" title={path}>
              {path}
            </span>
          </div>

          <p className="mt-2 flex items-center gap-1.5 text-xs" role="status">
            {check === null ? (
              <>
                <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin text-text-subtle" />
                <span className="text-text-subtle">Checking…</span>
              </>
            ) : check.ok ? (
              <>
                <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0 text-success" />
                <span className="text-success">
                  Writable · {formatBytes(check.freeBytes)} free of {formatBytes(check.totalBytes)}
                </span>
              </>
            ) : (
              <>
                <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0 text-danger" />
                <span className="text-danger">{check.message ?? 'This folder cannot be used.'}</span>
              </>
            )}
          </p>

          {isLowSpace(check) ? (
            <p
              role="status"
              data-testid={`${testid}-low-space`}
              className="mt-1 flex items-start gap-1.5 text-xs text-warning"
            >
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Under 5 GB free. You can still continue, but downloads and caches may fill this drive.
              </span>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** Tiny visual hint for a reading direction: page order and which way the pages turn. */
function DirectionHint({ option }: { option: ViewOption }) {
  const box =
    'inline-grid size-3.5 place-items-center rounded-[2px] border border-current text-[8px] leading-none'
  if (option === 'strip' || option === 'strip-gaps') {
    return (
      <span aria-hidden="true" className="inline-flex shrink-0 flex-col items-center text-text-subtle">
        <span className={box}>1</span>
        <span className="text-[9px] leading-none">↓</span>
        <span className={box}>2</span>
      </span>
    )
  }
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-0.5 text-text-subtle">
      {option === 'paged-rtl' ? (
        <>
          <span className={box}>2</span>
          <span className={box}>1</span>
          <span className="text-[9px] leading-none">←</span>
        </>
      ) : (
        <>
          <span className="text-[9px] leading-none">→</span>
          <span className={box}>1</span>
          <span className={box}>2</span>
        </>
      )}
    </span>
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
    return (
      <p className="flex items-center gap-2 text-sm text-text-muted">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Reading engine status…
      </p>
    )
  }

  if (view.status === 'failed') {
    return (
      <div className={`${CARD} space-y-3 p-5`}>
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-card bg-danger/10 text-danger">
            <TriangleAlert aria-hidden="true" className="size-4" />
          </span>
          <div>
            <p data-testid="setup-engine-failed" role="alert" className="text-sm font-medium text-danger">
              The engine did not start
            </p>
            <p className="mt-1 text-xs text-text-muted">{view.reason ?? 'Unknown reason.'}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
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
            className="hit-target cursor-pointer rounded-pill border border-white/15 px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            {showLogs ? 'Hide logs' : 'View logs'}
          </button>
        </div>

        {showLogs ? (
          <pre className="max-h-64 overflow-auto rounded-card bg-bg/70 p-3 font-mono text-xs whitespace-pre-wrap">
            {logs === null || logs.length === 0 ? 'No engine output was captured.' : logs.join('\n')}
          </pre>
        ) : null}
      </div>
    )
  }

  const ready = view.status === 'ready'
  const detail = ready
    ? [
        view.engineVersion ? `v${view.engineVersion}` : null,
        view.selfTest === 'passed'
          ? 'self-test passed'
          : view.selfTest === 'failed'
            ? 'self-test failed'
            : 'running self-test'
      ]
        .filter(Boolean)
        .join(' · ')
    : 'This usually takes about 12 seconds.'

  return (
    <div data-testid="setup-engine-status" data-status={view.status} className={`${CARD} p-5`}>
      <div className="flex items-center gap-3">
        <span
          className={`grid size-9 shrink-0 place-items-center rounded-card ${
            ready ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'
          }`}
        >
          {ready ? (
            <CheckCircle2 aria-hidden="true" className="size-4" />
          ) : (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          )}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {ready
              ? 'Engine ready'
              : view.status === 'starting'
                ? 'Starting the engine…'
                : 'Preparing the engine…'}
          </p>
          <p className="mt-0.5 text-xs text-text-muted">{detail}</p>
        </div>
      </div>
      <p className="mt-4 border-t border-white/10 pt-3 text-xs text-text-muted">
        The engine runs on this computer only. It is bound to 127.0.0.1 with fresh credentials each
        launch.
      </p>
    </div>
  )
}
