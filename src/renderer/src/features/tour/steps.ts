/**
 * First-run tour step lists (FR-UI-09 hybrid app tour, FR-RDR-50 reader tour).
 *
 * One file for both tours. Anchors are `data-tour` attributes on the real elements —
 * never `data-testid`. Every step is skippable; action steps advance only on the real
 * user action (host in B3/B4) or on Skip.
 */

export type TourId = 'app' | 'reader'

/** `next` advances with the card button; `action` waits for the real interaction or Skip. */
export type TourStepMode = 'next' | 'action'

export interface TourStep {
  id: string
  /** Value of `data-tour` on the highlighted element. */
  target: string
  title: string
  body: string
  mode: TourStepMode
  /** Host-side signal for action steps (which UI event counts as completion). */
  actionEvent?: string
}

/** FR-UI-09: five content steps — hybrid next/action. */
export const APP_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'sidebar',
    target: 'sidebar',
    title: 'Your rail',
    body: 'Jump between Library, Browse and more. Shortcuts: Ctrl+B collapses the rail; Ctrl+1…6 open sections; Ctrl+, opens Settings.',
    mode: 'next'
  },
  {
    id: 'add-repo',
    target: 'repos-add',
    title: 'Add an extension repo',
    body: 'Paste a repo URL to install manga sources. Do it now, or Skip and add one later from Extensions.',
    mode: 'action',
    actionEvent: 'repo-added'
  },
  {
    id: 'discover',
    target: 'browse-discover-tab',
    title: 'Discover',
    body: 'Browse popular titles from AniList in the Discover tab — only after you turn online discovery on.',
    mode: 'next'
  },
  {
    id: 'add-library',
    target: 'title-add-library',
    title: 'Save a title',
    body: 'Open any title and add it to your library so updates and downloads land there.',
    mode: 'action',
    actionEvent: 'library-added'
  },
  {
    id: 'download-chapter',
    target: 'chapter-download',
    title: 'Download a chapter',
    body: 'Download chapters from Details to read offline. Do it once, or Skip and explore later.',
    mode: 'action',
    actionEvent: 'chapter-downloaded'
  }
] as const

/** FR-RDR-50: at most five steps; no middle-click claim (FR-RDR-37 unbuilt). */
export const READER_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'back-title',
    target: 'reader-back-title',
    title: 'Back to the title',
    body: 'Leave the reader and return to the manga’s details page.',
    mode: 'next'
  },
  {
    id: 'fit-zoom',
    target: 'reader-fit-zoom',
    title: 'Fit and zoom',
    body: 'Switch page fit and zoom; your choice is remembered the next time you open a chapter.',
    mode: 'next'
  },
  {
    id: 'counter-scrubber',
    target: 'reader-scrubber-host',
    title: 'Where you are',
    body: 'The counter shows page progress; the scrubber jumps anywhere in the chapter.',
    mode: 'next'
  },
  {
    id: 'gear',
    target: 'reader-gear',
    title: 'Reader settings',
    body: 'Mode, direction, chrome and more live under the gear — Settings for this reader only.',
    mode: 'next'
  },
  {
    id: 'auto-scroll',
    target: 'reader-auto-scroll',
    title: 'Hands-free reading',
    body: 'Space starts and pauses auto-scroll so you can read without the wheel.',
    mode: 'next'
  }
] as const

export function stepsFor(tour: TourId): readonly TourStep[] {
  return tour === 'app' ? APP_TOUR_STEPS : READER_TOUR_STEPS
}
