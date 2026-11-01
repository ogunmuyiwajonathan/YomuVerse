/**
 * Cache invalidation for anything an extension change can make wrong (Stage 2).
 *
 * A source id is only valid while its extension is installed. Every query below keys its data on
 * one - the Browse page key holds `sourceId`, the Details key holds a manga that belongs to a
 * source - so after an install, update or uninstall the cached answers can describe a source that
 * no longer exists. Nothing in the UI would notice on its own: TanStack keeps serving the old page
 * until something marks it stale, which is how Browse stayed on twenty cards of an uninstalled
 * source.
 *
 * The catalogue belongs here too: it is what says an update exists, so the sidebar and tab badges
 * have to be re-asked when an extension changes, not only when Extensions is open.
 *
 * One function, called from the one place extensions change, so a screen added later cannot
 * forget its own key. When Library and Downloads start storing source ids, add their roots here.
 */

/** The slice of TanStack's client this needs; a test passes a recorder instead. */
export interface QueryInvalidator {
  invalidateQueries: (filters: { queryKey: readonly unknown[] }) => Promise<void>
}

/** Query-key roots whose data an install, update or uninstall can invalidate. */
export const SOURCE_QUERY_ROOTS = ['browse', 'details', 'extensions'] as const

export async function invalidateSourceQueries(client: QueryInvalidator): Promise<void> {
  await Promise.all(
    SOURCE_QUERY_ROOTS.map((root) => client.invalidateQueries({ queryKey: [root] }))
  )
}
