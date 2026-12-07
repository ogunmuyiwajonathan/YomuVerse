/**
 * First-run tour step lists (FR-UI-09 app tour, FR-RDR-50 reader tour).
 *
 * One file for both tours, and the only place a step is described. Anchors are `data-tour`
 * attributes on real elements — never `data-testid`. Every step is skippable.
 *
 * A step owns three things the host needs to keep the tour from ever going blank:
 * - `route`: the screen the anchor lives on. The host navigates there before measuring.
 * - `anchor`: the `data-tour` value to wait for (up to ~2 s). Still missing → the step is
 *   skipped and the tour continues.
 * - `kind`: `info` steps advance with Next/Enter/Space/→; `click`/`input` steps advance on the
 *   real interaction (the action bridge) or on Skip.
 */

export type TourId = 'app' | 'reader'

/** `info` advances with the card's button; the others wait for the real interaction. */
export type TourStepKind = 'info' | 'click' | 'input' | 'navigate'

/** Preferred card side. The overlay flips to the opposite side when there is no room. */
export type TourPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right'

/** Real app events that complete an action step (see `actionBridge`). */
export type TourActionId = 'repo-added' | 'library-added' | 'chapter-downloaded'

export interface TourStep {
  id: string
  tour: TourId
  /** Value of `data-tour` on the highlighted element. */
  anchor: string
  title: string
  body: string
  placement: TourPlacement
  kind: TourStepKind
  /** Screen to open before measuring. Omitted = the step lives on the current screen. */
  route?: string
  /** Action step: the app event that completes it (fired by the real write, not by a button). */
  completion?: TourActionId
  /** One-line instruction shown while an action step waits for the user. */
  hint?: string
}

/**
 * FR-UI-09: five steps, each on a screen that exists on a fresh install. The order is the
 * first-run story: where things live → how to get a title → how to browse → where sources come
 * from. The last step is the only real action; the rest are readable at a glance.
 */
export const APP_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'sidebar',
    tour: 'app',
    anchor: 'sidebar',
    route: '/library',
    title: 'Your rail',
    body: 'Library, Browse, Recent and Settings live here. Ctrl+B collapses it; Ctrl+1…6 jump between sections.',
    placement: 'right',
    kind: 'info'
  },
  {
    id: 'library-start',
    tour: 'app',
    anchor: 'library-start',
    route: '/library',
    title: 'Start your library',
    body: 'Add a title from Browse and it lands here, with updates and downloads in one place.',
    placement: 'bottom',
    kind: 'info'
  },
  {
    id: 'global-search',
    tour: 'app',
    anchor: 'global-search',
    route: '/browse',
    title: 'Search every source',
    body: 'All sources searches every installed source at once instead of one at a time.',
    placement: 'bottom',
    kind: 'info'
  },
  {
    id: 'browse-kinds',
    tour: 'app',
    anchor: 'browse-kinds',
    route: '/browse',
    title: 'Popular, latest or search',
    body: 'Switch how Browse lists titles: what is popular, what just updated, or a search.',
    placement: 'bottom',
    kind: 'info'
  },
  {
    id: 'add-repo',
    tour: 'app',
    anchor: 'extensions-repos-tab',
    route: '/extensions',
    title: 'Add an extension repo',
    body: 'Open Repos and paste a repo URL to install manga sources. Do it now, or skip and add one later.',
    placement: 'bottom',
    kind: 'click',
    completion: 'repo-added',
    hint: 'Open Repos and add a repo to finish this step, or skip it.'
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
    kind: 'info'
  },
  {
    id: 'fit-zoom',
    tour: 'reader',
    anchor: 'reader-fit-zoom',
    title: 'Fit and zoom',
    body: 'Switch page fit and zoom; your choice is remembered the next time you open a chapter.',
    placement: 'bottom',
    kind: 'info'
  },
  {
    id: 'counter-scrubber',
    tour: 'reader',
    anchor: 'reader-scrubber-host',
    title: 'Where you are',
    body: 'The counter shows page progress; the scrubber jumps anywhere in the chapter.',
    placement: 'top',
    kind: 'info'
  },
  {
    id: 'gear',
    tour: 'reader',
    anchor: 'reader-gear',
    title: 'Reader settings',
    body: 'Mode, direction, chrome and more live under the gear — Settings for this reader only.',
    placement: 'bottom',
    kind: 'info'
  },
  {
    id: 'auto-scroll',
    tour: 'reader',
    anchor: 'reader-auto-scroll',
    title: 'Hands-free reading',
    body: 'Space starts and pauses auto-scroll so you can read without the wheel.',
    placement: 'bottom',
    kind: 'info'
  }
] as const

export function stepsFor(tour: TourId): readonly TourStep[] {
  return tour === 'app' ? APP_TOUR_STEPS : READER_TOUR_STEPS
}
