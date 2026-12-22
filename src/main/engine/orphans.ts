import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

/**
 * Engine JVMs started for `rootDir` that no current app instance owns.
 *
 * A crashed or force-killed app can leave its engine running. That orphan keeps the engine
 * root's database lock and its port, so the next launch's engine exits before it is ready and
 * the supervisor burns its restarts on a fight it cannot win (observed as "engine exited
 * before it was ready (after 4 restarts)"). Cleaning them up before spawning is what makes a
 * relaunch reliable.
 *
 * Windows reads the process table through PowerShell/CIM; the root travels in the environment,
 * never interpolated into the command, so a path with quotes cannot inject anything. Other
 * platforms answer an empty list (the app ships Windows).
 */
export async function listOrphanEngineJvms(rootDir: string): Promise<readonly number[]> {
  if (process.platform !== 'win32') return []
  const marker = rootDir.replace(/\\/gu, '/').toLowerCase()
  // Both names: the engine normally runs under the renamed launcher copy ("YomuVerse Engine.exe"),
  // and a fallback launch (or an older install) runs "java.exe".
  const command =
    "$needle = $env:YOMU_ENGINE_ROOT; Get-CimInstance Win32_Process -Filter \"Name = 'java.exe' OR Name = 'javaw.exe' OR Name = 'YomuVerse Engine.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Replace('\\','/').Contains($needle) } | Select-Object -ExpandProperty ProcessId"
  try {
    const { stdout } = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', command], {
      windowsHide: true,
      env: { ...process.env, YOMU_ENGINE_ROOT: marker }
    })
    return stdout
      .split(/\s+/u)
      .map((value) => Number(value))
      .filter((pid) => Number.isInteger(pid) && pid > 0)
  } catch {
    // An unreadable process table is not a reason to refuse to start.
    return []
  }
}
