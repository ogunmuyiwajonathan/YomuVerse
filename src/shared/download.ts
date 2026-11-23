/** Stage 5: the engine-owned download queue, typed at the app boundary. */

export interface DownloadQueueItem {
  readonly position: number
  readonly progress: number
  /** `QUEUED` / `DOWNLOADING` / `FINISHED` / `ERROR` (engine `DownloadState`). */
  readonly state: string
  readonly chapter: {
    readonly id: number
    readonly name: string
    readonly chapterNumber: number | null
    readonly isDownloaded: boolean
    readonly manga: { readonly id: number; readonly title: string }
  }
}

export interface DownloadStatus {
  /** `STARTED` or `STOPPED` (engine `DownloaderState`). */
  readonly state: 'STARTED' | 'STOPPED'
  readonly queue: readonly DownloadQueueItem[]
}
