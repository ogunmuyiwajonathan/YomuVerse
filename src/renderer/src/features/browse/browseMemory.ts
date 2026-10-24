/**
 * What Browse was showing when the reader left it (FR-UI-04, "come back where you were").
 *
 * The chosen source, kind and layout already live in `settings.json`; this is the part that is
 * deliberately transient — the page, the typed query and the filter form. Navigation unmounts
 * the screen, so React state alone would drop them: open a title, visit Extensions, press Back,
 * and you would be on page 1 of a cleared search. The value lives for the app session (not on
 * disk), which matches its nature: a working position, not a preference.
 */
export interface BrowseMemory {
  readonly page: number
  readonly query: string
  readonly filterValues: Record<string, unknown>
  readonly filtersOpen: boolean
}

let memory: BrowseMemory | null = null

export function readBrowseMemory(): BrowseMemory | null {
  return memory
}

export function writeBrowseMemory(next: BrowseMemory): void {
  memory = next
}
