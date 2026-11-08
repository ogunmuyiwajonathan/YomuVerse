/**
 * SYS-09: the window must outlive the terminal it was started from.
 *
 * Electron's main process writes every status line to the pipe it inherited. When that pipe goes
 * away — the terminal is closed, or a launcher reaps the parent shell — the next `console.log`
 * fails with `EPIPE: broken pipe, write`. Node treats a stream error with no listener as an
 * uncaught exception, so the whole main process dies behind an "A JavaScript error occurred in the
 * main process" dialog while the window is still perfectly usable; the engine status broadcast is
 * usually the write that triggers it.
 *
 * Swallow exactly `EPIPE` on the two std streams. Every other stream error is still a real bug and
 * keeps propagating.
 */

export interface ErrorStream {
  on(event: 'error', listener: (error: NodeJS.ErrnoException) => void): unknown
}

export function ignoreBrokenPipe(stream: ErrorStream | null | undefined): void {
  stream?.on('error', (error) => {
    if (error?.code !== 'EPIPE') throw error
  })
}

export function installConsoleGuard(
  stdout: ErrorStream | null | undefined = process.stdout,
  stderr: ErrorStream | null | undefined = process.stderr
): void {
  ignoreBrokenPipe(stdout)
  ignoreBrokenPipe(stderr)
}
