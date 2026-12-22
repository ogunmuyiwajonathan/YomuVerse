/**
 * First-run tour step lists (FR-UI-09 app tour, FR-RDR-50 reader tour).
 *
 * One file for both tours, and the only place a step is described. Anchors are `data-tour`
 * attributes on real elements — never `data-testid`. Every step is skippable.
 *
 * A step owns three things the host needs to keep the tour from ever going blank:
 * - `route`: the screen the anchor lives on. The host navigates there before measuring.
 * - `anchor`: the `data-tour` value to wait for (up to ~2 s). Still missing → the step is
 *   skipped and the tour continues. `welcome` and `finish` have no anchor: they are cards.
 * - `kind`: `info` and `welcome` advance with Next/Enter/Space/→; `click` steps advance on the
 *   real interaction (the action bridge) or on Skip step; `finish` ends the tour.
 *
 * Copy rules (owner): one idea per step, benefit first, second person, title ≤5 words, body
 * about 18 words. No jargon, no shortcut cheat sheet — keycaps carry the chords.
 */

export type TourId = 'app' | 'reader'

/** `info`/`welcome` advance with the card's button; `click` waits for the real interaction. */
export type TourStepKind = 'welcome' | 'info' | 'click' | 'finish'

/** Preferred card side. The overlay flips to the opposite side when there is no room. */
export type TourPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right'

/** Real app events that complete an action step (see `actionBridge`). */
export type TourActionId =
  | 'repo-added'
  | 'extension-installed'
  | 'source-opened'
  | 'opened-title'
  | 'library-added'
  | 'chapter-downloaded'
  | 'opened-discover'

/** Where a closing card's next step takes the user. The host owns the actual navigation. */
export type TourFinishAction = 'backup' | 'categories' | 'shortcuts'

/** The card's icon tile. Named steps map to the rail icon the step is about. */
export type TourIcon =
  | 'rail'
  | 'puzzle'
  | 'compass'
  | 'search'
  | 'library'
  | 'download'
  | 'refresh'
  | 'folder'
  | 'chart'
  | 'storage'
  | 'settings'
  | 'sparkles'
  | 'check'

/** One scripted move of the automatic tour (FR-UI-09): the Tour Director performs it on the real UI. */
export type TourAction =
  | { readonly type: 'moveTo'; readonly anchor: string }
  | { readonly type: 'highlight'; readonly anchor: string }
  | { readonly type: 'click'; readonly anchor: string; readonly nth?: number }
  | { readonly type: 'type'; readonly anchor: string; readonly text: string }
  | { readonly type: 'navigate'; readonly route: string }
  | { readonly type: 'wait'; readonly ms: number }

export interface TourStep {
  id: string
  tour: TourId
  /** Value of `data-tour` on the highlighted element. Empty for the welcome/finish cards. */
  anchor: string
  title: string
  body: string
  placement: TourPlacement
  kind: TourStepKind
  /** Screen to open before measuring. Omitted = the step lives on the current screen. */
  route?: string
  /** Action step: the app event that completes it (fired by the real write, not by a button). */
  completion?: TourActionId
  /**
   * Action step that is its own navigation: arriving at this route completes it. Lets a step say
   * "click Discover" and carry the user across pages without wiring the nav to the tour.
   */
  completeOnRoute?: string
  /**
   * Action step that lives on a page the user opens themselves (a title page): the anchor deadline
   * does not start, and the step is never skipped, until the path starts with this route.
   */
  waitUntilRoute?: string
  /** One-line instruction shown while an action step waits for the user. */
  hint?: string
  /** Icon tile in the card's top row. */
  icon?: TourIcon
  /**
   * Where the ghost cursor should land when it should be more specific than the spotlight: the rail
   * step highlights the whole rail, but the demo should press a real row inside it.
   */
  demoAnchor?: string
  /**
   * Extra `data-tour` values that must stay sharp and clickable with the anchor — the next element
   * the user has to touch (e.g. the Repos tab *and* the Add-a-repo form). Missing ones are ignored.
   */
  alsoAnchors?: readonly string[]
  /** Keyboard chord shown as keycaps on the card (e.g. `Ctrl+B`). */
  shortcut?: string
  /** Finish card only: the three tappable next steps. */
  nextSteps?: readonly { readonly label: string; readonly action: TourFinishAction }[]
  /** The automatic presentation for this step: actions the Tour Director performs on the real UI. */
  script?: readonly TourAction[]
}

/**
 * FR-UI-09: a welcome card, seven anchored stops, then a closing card.
 *
 * Fully automatic (owner, 2026-12-12): the user only presses Next/Back/Skip — the Tour Director
 * glides a virtual cursor and performs every `script` action on the real UI inside an isolated
 * in-memory demo mode, so a brand-new install has something to show and nothing real is touched.
 * Each step names the `route` the host opens before its script runs.
 */
export const APP_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'welcome',
    tour: 'app',
    anchor: '',
    title: 'Welcome to YomuVerse',
    body: 'Read, collect and download manga, all on your computer. Here’s a 1-minute tour — just watch.',
    placement: 'auto',
    kind: 'welcome',
    icon: 'sparkles'
  },
  {
    id: 'sidebar',
    tour: 'app',
    anchor: 'sidebar',
    route: '/library',
    title: 'Everything is one click away',
    body: 'Library, discovery, downloads and settings live here. Ctrl+B tucks the rail away.',
    placement: 'right',
    kind: 'info',
    icon: 'rail',
    shortcut: 'Ctrl+B',
    script: [
      { type: 'moveTo', anchor: 'nav-library' },
      { type: 'wait', ms: 500 },
      { type: 'moveTo', anchor: 'nav-discover' },
      { type: 'wait', ms: 500 },
      { type: 'moveTo', anchor: 'nav-updates' },
      { type: 'wait', ms: 500 },
      { type: 'moveTo', anchor: 'nav-downloads' },
      { type: 'wait', ms: 500 },
      { type: 'moveTo', anchor: 'nav-categories' },
      { type: 'wait', ms: 500 },
      { type: 'moveTo', anchor: 'nav-statistics' },
      { type: 'wait', ms: 500 },
      { type: 'moveTo', anchor: 'nav-storage' },
      { type: 'wait', ms: 500 },
      { type: 'moveTo', anchor: 'nav-settings' },
      { type: 'wait', ms: 700 }
    ]
  },
  {
    id: 'library',
    tour: 'app',
    anchor: 'library-start',
    route: '/library',
    title: 'Your library, your shelf',
    body: 'Finished titles, reading progress and new chapters live here, kept tidy with categories.',
    placement: 'bottom',
    kind: 'info',
    icon: 'library',
    script: [
      { type: 'moveTo', anchor: 'nav-library' },
      { type: 'wait', ms: 600 },
      { type: 'moveTo', anchor: 'library-start' },
      { type: 'wait', ms: 1200 }
    ]
  },
  {
    id: 'extensions',
    tour: 'app',
    anchor: 'extensions-repos-tab',
    route: '/extensions',
    title: 'Add sources in seconds',
    body: 'Add a repo link, read the trust warning, confirm, then install a source — code from strangers runs with the app’s permissions, so here we only add the demo repository.',
    placement: 'bottom',
    kind: 'info',
    icon: 'puzzle',
    alsoAnchors: ['repos-add', 'confirm-dialog-confirm'],
    script: [
      { type: 'click', anchor: 'extensions-repos-tab' },
      { type: 'wait', ms: 700 },
      { type: 'type', anchor: 'repos-add', text: 'https://demo.example/repo.json' },
      { type: 'wait', ms: 300 },
      { type: 'click', anchor: 'repos-add' },
      { type: 'wait', ms: 800 },
      { type: 'moveTo', anchor: 'confirm-dialog-confirm' },
      { type: 'wait', ms: 2600 },
      { type: 'click', anchor: 'confirm-dialog-confirm' },
      { type: 'wait', ms: 900 },
      { type: 'click', anchor: 'extensions-list-tab' },
      { type: 'wait', ms: 800 },
      { type: 'moveTo', anchor: 'extension-install' },
      { type: 'wait', ms: 700 },
      { type: 'click', anchor: 'extension-install' },
      { type: 'wait', ms: 2200 }
    ]
  },
  {
    id: 'discover',
    tour: 'app',
    anchor: 'browse-sources-tab',
    route: '/browse',
    title: 'Browse the catalogue',
    body: 'Pick the source you just installed and its demo titles fill the grid.',
    placement: 'bottom',
    kind: 'info',
    icon: 'compass',
    alsoAnchors: ['browse-source', 'browse-source-menu'],
    script: [
      { type: 'click', anchor: 'browse-sources-tab' },
      { type: 'wait', ms: 900 },
      { type: 'click', anchor: 'browse-source' },
      { type: 'wait', ms: 700 },
      { type: 'click', anchor: 'browse-source-option' },
      { type: 'wait', ms: 1400 },
      { type: 'moveTo', anchor: 'discover-title' },
      { type: 'wait', ms: 900 }
    ]
  },
  {
    id: 'search',
    tour: 'app',
    anchor: 'browse-search-input',
    route: '/browse',
    title: 'Search for a title',
    body: 'Type a name and jump straight to matching demo titles.',
    placement: 'bottom',
    kind: 'info',
    icon: 'search',
    script: [
      { type: 'click', anchor: 'browse-kind-search' },
      { type: 'wait', ms: 500 },
      { type: 'type', anchor: 'browse-search-input', text: 'Harbor' },
      { type: 'wait', ms: 400 },
      { type: 'click', anchor: 'browse-search-submit' },
      { type: 'wait', ms: 1400 },
      { type: 'moveTo', anchor: 'discover-title' },
      { type: 'wait', ms: 900 }
    ]
  },
  {
    id: 'details',
    tour: 'app',
    anchor: 'title-add-library',
    title: 'Keep what you love',
    body: 'Open a title and add it to the library to track progress and new chapters.',
    placement: 'bottom',
    kind: 'info',
    icon: 'library',
    script: [
      { type: 'click', anchor: 'discover-title' },
      { type: 'wait', ms: 1500 },
      { type: 'click', anchor: 'title-add-library' },
      { type: 'wait', ms: 1000 }
    ]
  },
  {
    id: 'download',
    tour: 'app',
    anchor: 'chapter-download',
    // The title page the previous step opens by clicking its card; naming it here means a
    // fast-forwarded step still lands on the page its anchors live on.
    route: '/manga/900201',
    title: 'Read offline, anywhere',
    body: 'Download chapters from the title page and they stay on your computer, ready offline.',
    placement: 'left',
    kind: 'info',
    icon: 'download',
    script: [
      { type: 'click', anchor: 'chapter-download', nth: 0 },
      { type: 'wait', ms: 600 },
      { type: 'click', anchor: 'chapter-download', nth: 1 },
      { type: 'wait', ms: 600 },
      { type: 'navigate', route: '/downloads' },
      { type: 'wait', ms: 2200 }
    ]
  },
  {
    id: 'finish',
    tour: 'app',
    anchor: '',
    title: 'You’re set',
    body: 'A few things worth knowing as you go. Replay anytime in Settings > About.',
    placement: 'auto',
    kind: 'finish',
    icon: 'check',
    nextSteps: [
      { label: 'Add a backup', action: 'backup' },
      { label: 'Organize with categories', action: 'categories' },
      { label: 'See all shortcuts', action: 'shortcuts' }
    ]
  }
] as const

/** FR-UI-09: at most four steps; no middle-click claim (FR-RDR-37 unbuilt). */
export const READER_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'back-title',
    tour: 'reader',
    anchor: 'reader-back-title',
    title: 'Back to the title',
    body: 'Leave the reader and return to the manga’s details page.',
    placement: 'bottom',
    kind: 'info',
    icon: 'library',
    script: [
      { type: 'highlight', anchor: 'reader-back-title' },
      { type: 'wait', ms: 1300 }
    ]
  },
  {
    id: 'fit-zoom',
    tour: 'reader',
    anchor: 'reader-fit-zoom',
    title: 'Fit and zoom',
    body: 'Watch the fit menu open — your choice is remembered the next time you open a chapter.',
    placement: 'bottom',
    kind: 'info',
    icon: 'sparkles',
    script: [
      { type: 'moveTo', anchor: 'reader-fit-zoom' },
      { type: 'wait', ms: 600 },
      { type: 'click', anchor: 'reader-fit-zoom' },
      { type: 'wait', ms: 1000 }
    ]
  },
  {
    id: 'counter-scrubber',
    tour: 'reader',
    anchor: 'reader-scrubber-host',
    title: 'Where you are',
    body: 'The counter shows page progress; the scrubber jumps anywhere in the chapter.',
    placement: 'top',
    kind: 'info',
    icon: 'compass',
    script: [
      { type: 'moveTo', anchor: 'reader-scrubber-host' },
      { type: 'wait', ms: 1300 }
    ]
  },
  {
    id: 'gear',
    tour: 'reader',
    anchor: 'reader-gear',
    title: 'Reader settings',
    body: 'Watch the settings drawer open and the reading mode change — your own settings are restored after.',
    placement: 'bottom',
    kind: 'info',
    icon: 'rail',
    script: [
      { type: 'click', anchor: 'reader-gear' },
      { type: 'wait', ms: 900 },
      { type: 'click', anchor: 'reader-settings-fit' },
      { type: 'wait', ms: 900 },
      { type: 'click', anchor: 'reader-settings-close' },
      { type: 'wait', ms: 500 }
    ]
  }
] as const

export function stepsFor(tour: TourId): readonly TourStep[] {
  return tour === 'app' ? APP_TOUR_STEPS : READER_TOUR_STEPS
}

/** Cards that are not tied to an element: the welcome moment and the closing card. */
export function isCardStep(step: TourStep): boolean {
  return step.kind === 'welcome' || step.kind === 'finish'
}

/**
 * Where a step sits in "Step N of M". The welcome and finish cards are not counted, so the anchored
 * stops always read 1..11 rather than being diluted by the framing cards.
 */
export function progressOf(
  tour: TourId,
  stepIndex: number
): { index: number; total: number } | null {
  const steps = stepsFor(tour)
  const anchored = steps.filter((step) => !isCardStep(step))
  const step = steps[stepIndex]
  if (step === undefined || isCardStep(step)) return null
  const index = anchored.findIndex((candidate) => candidate.id === step.id)
  if (index < 0) return null
  return { index, total: anchored.length }
}
