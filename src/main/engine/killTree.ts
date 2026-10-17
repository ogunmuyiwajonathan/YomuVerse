import { spawn } from 'node:child_process'

/**
 * Kill a process **and its whole tree** (SYS-04, D-14).
 *
 * The bundled engine is a Java process that spawns children (the CEF helper, and its own
 * sub-processes). Killing only the parent leaves orphans holding the loopback port, which
 * then breaks the next launch — so every stop path goes through here.
 *
 * Windows: `taskkill /PID <pid> /T /F` (/T = tree). POSIX: signal the process group first,
 * then fall back to the pid alone.
 *
 * Never rejects: a pid that is already gone is a success, not an error.
 */
export function killTree(pid: number, platform: NodeJS.Platform = process.platform): Promise<void> {
  return new Promise<void>((resolve) => {
    if (!Number.isInteger(pid) || pid <= 0) {
      resolve()
      return
    }
    if (platform === 'win32') {
      const child = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
      child.on('error', () => resolve())
      child.on('close', () => resolve())
      return
    }
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {
      try {
        process.kill(pid, 'SIGKILL')
      } catch {
        /* already gone */
      }
    }
    resolve()
  })
}
