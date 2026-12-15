/**
 * The one mount point for the update UI (FR-ABOUT-05f/05h/05n/05q and the FR-ABOUT-05j store).
 *
 * Every surface the owner specified — the floating icon, the anchored panel, the launch card —
 * is mounted here, once, inside the app shell. Keeping the mount and its effects in one place
 * means the shell itself gains a single element, and the Final Stage swaps the store's mock
 * adapter for `electron-updater` events without touching `AppLayout` again.
 *
 * The host owns only things a page cannot know: the running version, connectivity, how much of
 * the chapter queue is in flight, and whether the app is in a state where a card may appear
 * (`LaunchContext`). Every decision — is there an update, should the icon show, may the card open
 * — is still the policy's or the store's; nothing here duplicates a rule.
 */

import { useEffect, useMemo, type ReactElement } from 'react'
import { useQuery } from '@tanstack/react-query'

import { downloadsPollInterval, summarizeQueue } from '@shared/download'
import { LAUNCH_CARD_DELAY_MS, type LaunchContext } from '@shared/updater/policy'
import { useUpdaterStore } from '@/store/updater'
import { useDemoStore } from '@/store/demo'
import { LaunchCard } from './LaunchCard'
import { UpdateButton } from './UpdateButton'
import { UpdatePanel } from './UpdatePanel'

/**
 * A launch check runs a few seconds after the shell is up: the splash and the first screen paint
 * first, so the network never competes with startup (FR-ABOUT-05q).
 */
const LAUNCH_CHECK_DELAY_MS = 3000
/** The periodic re-check cadence. `checkAuto` still applies `checkDue`, so this is only the beat. */
const CHECK_BEAT_MS = 30 * 60 * 1000

export interface UpdaterHostContext {
  /** A tour is running: the card defers rather than competing with it (FR-ABOUT-05n). */
  readonly tourActive: boolean
  /** The reader owns the window, so the icon is not drawn there (FR-ABOUT-05f). */
  readonly inReader: boolean
  /** Startup splash on screen; nothing update-related may appear over it. */
  readonly splashVisible: boolean
  /** The shortcut overlay or another popup is open; the card waits (FR-ABOUT-05n). */
  readonly otherPopupOpen: boolean
  /** A normal app screen, not a setup step or a full-window view. */
  readonly onMainPage: boolean
}

export function UpdaterHost({
  version,
  context
}: {
  version: string
  context: UpdaterHostContext
}): ReactElement | null {
  const hydrate = useUpdaterStore((store) => store.hydrate)
  const syncRunningVersion = useUpdaterStore((store) => store.syncRunningVersion)
  const setOnline = useUpdaterStore((store) => store.setOnline)
  const setDownloadsInProgress = useUpdaterStore((store) => store.setDownloadsInProgress)
  const checkAuto = useUpdaterStore((store) => store.checkAuto)
  const openCard = useUpdaterStore((store) => store.openCard)
  const online = useUpdaterStore((store) => store.online)
  const phase = useUpdaterStore((store) => store.phase)
  const hasRelease = useUpdaterStore((store) => store.release !== null)
  // Demo mode (FR-UI-09): no update UI at all - no floating button, card or
  // panel over tour/capture frames.
  const demoActive = useDemoStore((store) => store.active)

  const { tourActive, inReader, splashVisible, otherPopupOpen, onMainPage } = context

  // Stored prefs and the running version, once per mount. `syncRunningVersion` is what turns a
  // version change across a restart into the "Updated to X" card (FR-ABOUT-05n).
  useEffect(() => {
    hydrate()
    syncRunningVersion(version)
  }, [hydrate, syncRunningVersion, version])

  // FR-ABOUT-05q: offline is a normal state. `navigator.onLine` is the cheap signal; the store
  // still treats a real request failure as the fallback, because the flag alone lies.
  useEffect(() => {
    const apply = (): void => setOnline(navigator.onLine !== false)
    apply()
    window.addEventListener('online', apply)
    window.addEventListener('offline', apply)
    return () => {
      window.removeEventListener('online', apply)
      window.removeEventListener('offline', apply)
    }
  }, [setOnline])

  // FR-ABOUT-05l: one check after the shell settles, then a quiet beat. `checkAuto` is what
  // enforces the interval, the auto-check switch and the online gate, so this can fire blindly.
  useEffect(() => {
    if (splashVisible || demoActive) return
    const first = setTimeout(() => void checkAuto(), LAUNCH_CHECK_DELAY_MS)
    const beat = setInterval(() => void checkAuto(), CHECK_BEAT_MS)
    return () => {
      clearTimeout(first)
      clearInterval(beat)
    }
  }, [splashVisible, checkAuto, demoActive])

  // FR-ABOUT-05h/05l: the restart warning and the auto-download gate both need the chapter
  // queue's depth. It is polled only while an update is actually in play, so the updater adds no
  // engine traffic in the ordinary case; the key is shared with the Downloads screen, so the two
  // observe one cache entry instead of two copies of the queue.
  const needsQueue = phase === 'available' || phase === 'downloading' || phase === 'ready' || phase === 'error'
  const hasQueueApi = typeof window !== 'undefined' && window.api?.downloadsStatus !== undefined
  const queue = useQuery({
    queryKey: ['downloads'],
    queryFn: () => window.api.downloadsStatus(),
    enabled: needsQueue && hasQueueApi,
    refetchInterval: (query) =>
      downloadsPollInterval(query.state.data?.ok ? query.state.data.data.state : undefined)
  })
  useEffect(() => {
    if (!queue.data?.ok) return
    const summary = summarizeQueue(queue.data.data.queue)
    // Waiting chapters count too: they resume after a restart, so they are exactly what the
    // "they'll resume after restart" warning is about.
    setDownloadsInProgress(summary.downloading + summary.waiting)
  }, [queue.data, setDownloadsInProgress])

  // One object for the card's policy checks. `online` comes from the store, never from the DOM.
  const launchContext = useMemo<LaunchContext>(
    () => ({
      online,
      tourActive,
      // The wizard is gated in front of the shell, so by the time this host mounts it is done.
      wizardActive: false,
      splashVisible,
      inReader,
      otherPopupOpen,
      onMainPage
    }),
    [inReader, onMainPage, online, otherPopupOpen, splashVisible, tourActive]
  )

  // FR-ABOUT-05n: the card appears once the app is idle on a main page, a short moment after the
  // release becomes known. The delay is measured from the release, not from mount, or it would
  // always fire before the first check has finished. The effect re-arms when a gating flag
  // changes, so a popup that opens during the delay defers the card instead of stacking on top of
  // it, and `online` is read from the store at fire time rather than from a captured value.
  useEffect(() => {
    if (!hasRelease || splashVisible || inReader || tourActive) return
    const timer = setTimeout(() => {
      openCard({ ...launchContext, online: useUpdaterStore.getState().online })
    }, LAUNCH_CARD_DELAY_MS)
    return () => clearTimeout(timer)
  }, [hasRelease, inReader, launchContext, openCard, splashVisible, tourActive])

  if (demoActive) return null

  return (
    <>
      <UpdateButton hidden={inReader} />
      <UpdatePanel />
      <LaunchCard context={launchContext} />
    </>
  )
}
