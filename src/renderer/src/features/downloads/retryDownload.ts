/** The two bridge calls a retry needs; small so the order is testable without a renderer. */
export interface RetryResult {
  readonly ok: boolean
  readonly error?: { readonly message: string }
}

export interface RetryBridge {
  downloadsDequeue(chapterId: number): Promise<RetryResult>
  downloadsEnqueue(chapterId: number): Promise<RetryResult>
}

/**
 * FR-DL-02: Retry is dequeue-then-enqueue, in that order, because the engine's queue keeps one
 * entry per chapter — enqueuing an ERROR row first would be a no-op. A failure at either step
 * stops the run and names the step, so the row stays where it was.
 */
export async function retryDownload(
  bridge: RetryBridge,
  chapterId: number
): Promise<{ ok: true } | { ok: false; message: string }> {
  const removed = await bridge.downloadsDequeue(chapterId)
  if (!removed.ok) {
    return { ok: false, message: removed.error?.message ?? 'Could not remove the failed chapter' }
  }
  const queued = await bridge.downloadsEnqueue(chapterId)
  if (!queued.ok) {
    return { ok: false, message: queued.error?.message ?? 'Could not queue the chapter again' }
  }
  return { ok: true }
}
