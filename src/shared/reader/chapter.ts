/**
 * FR-RDR-01: one chapter's page list, already resolved for the renderer.
 *
 * `fetchChapterPages` answers with **engine-relative** paths
 * (`/api/v1/manga/1/chapter/3/page/0`). A renderer `<img>` would resolve those against the app's
 * own origin — `file://` in production — so the main process maps each one through
 * `client.pageUrl` before it crosses IPC (SYS-06a: every displayed byte stays on loopback).
 */
export interface ChapterPageUrls {
  readonly chapterId: number
  readonly pages: readonly string[]
}
