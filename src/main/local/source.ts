import type { EngineClient } from '@main/engine/client'
import { LOCAL_SOURCE_PACKAGE, type LocalSourceStatus } from '@shared/localSource'

/** Only the calls this module needs, so a test can pass a small fake instead of a live engine. */
export type LocalSourceClient = Pick<
  EngineClient,
  'sources' | 'setLocalSourcePath' | 'fetchSourceManga' | 'sourceMangaCount'
>

/**
 * FR-DL-08: point the engine's built-in Local source at `dir` and re-index it.
 *
 * The engine owns indexing, chapter discovery and reading; this only writes the path and asks it
 * to fetch once. Clearing (`null`) writes an empty path and skips the fetch: the engine keeps its
 * old rows, and counting them would claim titles the user no longer has a folder for.
 */
export async function applyLocalSource(
  client: LocalSourceClient,
  dir: string | null
): Promise<LocalSourceStatus> {
  await client.setLocalSourcePath(dir ?? '')
  if (dir === null) return { dir: null, sourceId: null, indexed: 0 }
  return scanLocalSource(client, dir)
}

/**
 * FR-DL-08 auto-scan and Rescan: the folder is unchanged, the engine is asked to look again.
 * A source that is not in the engine's list is reported honestly instead of throwing: the
 * built-in source can be missing on a trimmed server build.
 */
export async function scanLocalSource(
  client: LocalSourceClient,
  dir: string | null
): Promise<LocalSourceStatus> {
  const source = (await client.sources()).find(
    (entry) => entry.extension?.pkgName === LOCAL_SOURCE_PACKAGE
  )
  if (source === undefined) return { dir, sourceId: null, indexed: 0 }
  if (dir !== null) {
    await client.fetchSourceManga({ source: source.id, type: 'POPULAR', page: 1 })
  }
  return { dir, sourceId: source.id, indexed: await client.sourceMangaCount(source.id) }
}