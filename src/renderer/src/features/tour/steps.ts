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
export type TourActionId = 'repo-added' | 'library-added' | 'chapter-downloaded' | 'opened-discover'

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
}

/**
 * FR-UI-09: a welcome card, eleven anchored stops, then a closing card.
 *
 * The tour carries the user from screen to screen: each step names its `route`, the host opens it,
 * and the spotlight lands on the rail row or the control the step is about. Every anchor exists on
 * a fresh install — there is no manga yet, so the details-page anchors (`title-add-library`,
 * `chapter-download`) belong to the reader tour's story instead.
 */
export const APP_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'welcome',
    tour: 'app',
    anchor: '',
    title: 'Welcome to YomuVerse',
    body: 'Read, collect and download manga, all on your computer.',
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
    body: 'Your library, discovery, downloads and settings live here. Press Ctrl+B to tuck it away.',
    placement: 'right',
    kind: 'info',
    icon: 'rail',
    shortcut: 'Ctrl+B',
    demoAnchor: 'nav-library'
  },
  {
    id: 'open-discover',
    tour: 'app',
    anchor: 'nav-discover',
    route: '/library',
    title: 'Try it yourself',
    body: 'Click Discover in the sidebar. The tour carries on from the page you land on.',
    placement: 'right',
    kind: 'click',
    completion: 'opened-discover',
    completeOnRoute: '/browse',
    hint: 'Click Discover in the sidebar.',
    icon: 'compass',
    demoAnchor: 'nav-discover'
  },
  {
    id: 'add-repo',
    tour: 'app',
    anchor: 'extensions-repos-tab',
    route: '/extensions',
    title: 'Add your first source',
    body: 'Sources bring manga into YomuVerse. Paste a repository link to get started.',
    placement: 'bottom',
    kind: 'click',
    completion: 'repo-added',
    hint: 'Open Repos, then add a repository link.',
    icon: 'puzzle',
    alsoAnchors: ['repos-add']
  },
  {
    id: 'global-search',
    tour: 'app',
    anchor: 'global-search',
    route: '/browse',
    title: 'Search every source at once',
    body: 'One search box looks through everything you have installed and ranks the matches.',
    placement: 'bottom',
    kind: 'info',
    icon: 'search',
    demoAnchor: 'global-search'
  },
  {
    id: 'browse-kinds',
    tour: 'app',
    anchor: 'browse-kinds',
    route: '/browse',
    title: 'Find something to read',
    body: 'Popular and latest lists refresh themselves, so there is always a new title waiting.',
    placement: 'bottom',
    kind: 'info',
    icon: 'compass',
    demoAnchor: 'browse-kinds'
  },
  {
    id: 'library-start',
    tour: 'app',
    anchor: 'library-start',
    route: '/library',
    title: 'Keep what you love',
    body: 'Add a title to your library to track progress and get new-chapter alerts.',
    placement: 'bottom',
    kind: 'info',
    icon: 'library',
    demoAnchor: 'library-start'
  },
  {
    id: 'updates',
    tour: 'app',
    anchor: 'nav-updates',
    route: '/updates',
    title: 'Never miss a chapter',
    body: 'New releases from the titles you follow collect here, newest first.',
    placement: 'right',
    kind: 'info',
    icon: 'refresh',
    shortcut: 'Ctrl+3',
    demoAnchor: 'nav-updates'
  },
  {
    id: 'categories',
    tour: 'app',
    anchor: 'nav-categories',
    route: '/categories',
    title: 'Keep it organized',
    body: 'Group your library into shelves, so long series stay easy to find.',
    placement: 'right',
    kind: 'info',
    icon: 'folder',
    demoAnchor: 'nav-categories'
  },
  {
    id: 'downloads',
    tour: 'app',
    anchor: 'nav-downloads',
    route: '/downloads',
    title: 'Read anywhere, even offline',
    body: 'Download chapters and they stay on your computer, ready with no connection.',
    placement: 'right',
    kind: 'info',
    icon: 'download',
    shortcut: 'Ctrl+5',
    demoAnchor: 'nav-downloads'
  },
  {
    id: 'statistics',
    tour: 'app',
    anchor: 'nav-statistics',
    route: '/statistics',
    title: 'See your reading habits',
    body: 'Pages read, time spent and your streak are counted for you as you read.',
    placement: 'right',
    kind: 'info',
    icon: 'chart',
    demoAnchor: 'nav-statistics'
  },
  {
    id: 'storage',
    tour: 'app',
    anchor: 'nav-storage',
    route: '/storage',
    title: 'Back up and move data',
    body: 'Back up your library, clear the cache and choose where chapters are saved.',
    placement: 'right',
    kind: 'info',
    icon: 'storage',
    demoAnchor: 'nav-storage'
  },
  {
    id: 'settings',
    tour: 'app',
    anchor: 'nav-settings',
    route: '/settings',
    title: 'Make it yours',
    body: 'Themes, reading defaults and downloads are all adjustable, and nothing is permanent.',
    placement: 'right',
    kind: 'info',
    icon: 'settings',
    shortcut: 'Ctrl+,',
    demoAnchor: 'nav-settings'
  },
  {
    id: 'finish',
    tour: 'app',
    anchor: '',
    title: 'You’re set',
    body: 'A few things worth knowing as you go.',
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

/** FR-RDR-50: at most five steps; no middle-click claim (FR-RDR-37 unbuilt). */
export const READER_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'back-title',
    tour: 'reader',
    anchor: 'reader-back-title',
    title: 'Back to the title',
    body: 'Leave the reader and return to the manga’s details page.',
    placement: 'bottom',
    kind: 'info',
    icon: 'library'
  },
  {
    id: 'fit-zoom',
    tour: 'reader',
    anchor: 'reader-fit-zoom',
    title: 'Fit and zoom',
    body: 'Switch page fit and zoom; your choice is remembered the next time you open a chapter.',
    placement: 'bottom',
    kind: 'info',
    icon: 'sparkles'
  },
  {
    id: 'counter-scrubber',
    tour: 'reader',
    anchor: 'reader-scrubber-host',
    title: 'Where you are',
    body: 'The counter shows page progress; the scrubber jumps anywhere in the chapter.',
    placement: 'top',
    kind: 'info',
    icon: 'compass'
  },
  {
    id: 'gear',
    tour: 'reader',
    anchor: 'reader-gear',
    title: 'Reader settings',
    body: 'Mode, direction, chrome and more live under the gear — Settings for this reader only.',
    placement: 'bottom',
    kind: 'info',
    icon: 'rail'
  },
  {
    id: 'auto-scroll',
    tour: 'reader',
    anchor: 'reader-auto-scroll',
    title: 'Hands-free reading',
    body: 'Space starts and pauses auto-scroll so you can read without the wheel.',
    placement: 'bottom',
    kind: 'info',
    icon: 'download',
    shortcut: 'Space'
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
