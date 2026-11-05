/**
 * The FR-UI-05 empty-state copy for Library, Updates, Recent, Downloads, Categories and
 * Statistics.
 *
 * Kept out of the screen files so the build can assert on the strings (and so React Fast
 * Refresh only ever sees components). Each screen imports its own spec — nothing here is wired.
 */
export const LIBRARY_EMPTY_STATE = {
  title: 'Your library is empty',
  description: 'Titles you add will appear here. Browse to find your first one.',
  actionLabel: 'Browse manga',
  actionTo: '/browse'
} as const

export const UPDATES_EMPTY_STATE = {
  title: 'No updates right now',
  description: 'New chapters for the manga you follow will appear here as they arrive.',
  actionLabel: 'Browse manga',
  actionTo: '/browse'
} as const

export const RECENT_EMPTY_STATE = {
  title: 'Nothing read yet',
  description: 'The titles you open will show up here so you can pick them back up.',
  actionLabel: 'Browse manga',
  actionTo: '/browse'
} as const

export const DOWNLOADS_EMPTY_STATE = {
  title: 'Nothing downloaded',
  description: 'Downloads will appear here and stay readable offline. Grab chapters from any manga you open.',
  actionLabel: 'Browse manga',
  actionTo: '/browse'
} as const

export const CATEGORIES_EMPTY_STATE = {
  title: 'No categories yet',
  description: 'Shelves like Reading or Plan to read keep your library tidy. Add your first shelf to get started.',
  actionLabel: 'Add a category'
} as const

export const STATISTICS_EMPTY_STATE = {
  title: 'No stats yet',
  description: 'Reading time, chapters finished and streaks will appear here as you read.',
  actionLabel: 'Browse manga',
  actionTo: '/browse'
} as const
