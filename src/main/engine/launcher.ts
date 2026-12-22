import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'

/**
 * Task Manager name for the background engine (owner 2026-12-22).
 *
 * Windows shows a process under its executable's file name, and the engine runs on the user's
 * installed Java (`java.exe`), which is shared with every other Java app. To give the engine its
 * own name without touching the Java installation (its `bin` folder is not writable for a normal
 * user), this builds a private launcher root inside the app's data folder:
 *
 *   <root>/bin/YomuVerse Engine.exe   copy of the JDK's java.exe
 *   <root>/bin/*.dll                  the launcher's runtime DLLs (java.dll, net.dll, …)
 *   <root>/bin/server/jvm.dll         the JVM itself
 *   <root>/lib   -> <jdk>/lib         junction (JDK 9+ modules live here)
 *   <root>/conf  -> <jdk>/conf        junction (security policy)
 *
 * The Java launcher derives `java.home` from its own path (`<root>/bin/..` = `<root>`), so the
 * two junctions make `<root>` behave like the JDK install without copying anything large.
 * `prepareNamedLauncher` proves the copy runs (`-version`) before handing it back; any failure
 * removes the copy and returns null, and the caller keeps using the original `java`.
 */

export const ENGINE_PROCESS_NAME = 'YomuVerse Engine'
export const ENGINE_LAUNCHER_FILE = `${ENGINE_PROCESS_NAME}.exe`

const READY_MARKER = '.ready'
const PROBE_TIMEOUT_MS = 8_000

export interface RunResult {
  readonly code: number | null
  readonly output: string
}

/** Run a short helper command (where.exe, java -version) without throwing. */
export function runCapture(exe: string, args: readonly string[], timeoutMs: number): Promise<RunResult> {
  return new Promise<RunResult>((resolve) => {
    let output = ''
    let settled = false
    const finish = (code: number | null): void => {
      if (settled) return
      settled = true
      resolve({ code, output })
    }
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(exe, [...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch {
      finish(null)
      return
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        /* already gone */
      }
      finish(null)
    }, timeoutMs)
    child.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8')
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8')
    })
    child.once('error', () => {
      clearTimeout(timer)
      finish(null)
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      finish(code)
    })
  })
}

/** `java.home = C:\…` from `java -XshowSettings:properties -version` output. */
export function parseJavaHome(output: string): string | null {
  const match = /^\s*java\.home\s*=\s*(.+?)\s*$/mu.exec(output)
  if (match === null) return null
  return match[1].trim()
}

/** Derive the JDK home from a real executable path (`<home>\bin\java.exe` → `<home>`). */
export function javaHomeFromExecutable(realExe: string): string | null {
  const binDir = dirname(realExe)
  if (basename(binDir).toLowerCase() !== 'bin') return null
  const home = dirname(binDir)
  return home === '' || home === binDir ? null : home
}

/** Deterministic folder name for one Java install, so an upgraded JDK gets a fresh copy. */
export function launcherCacheKey(parts: readonly string[]): string {
  return createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 12)
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function isJavaHome(home: string): Promise<boolean> {
  return (
    (await exists(join(home, 'bin', 'server', 'jvm.dll'))) &&
    (await exists(join(home, 'lib', 'modules'))) &&
    (await exists(join(home, 'conf')))
  )
}

async function resolveExecutable(javaPath: string): Promise<string | null> {
  if (isAbsolute(javaPath)) return (await exists(javaPath)) ? javaPath : null
  const where = await runCapture('where.exe', [javaPath], 4_000)
  const first = where.output.split(/\r?\n/u).map((line) => line.trim()).find((line) => line.length > 0)
  return first !== undefined && (await exists(first)) ? first : null
}

async function resolveJavaHome(exe: string): Promise<string | null> {
  try {
    const candidate = javaHomeFromExecutable(await realpath(exe))
    if (candidate !== null && (await isJavaHome(candidate))) return candidate
  } catch {
    /* fall through to asking the JVM */
  }
  const probe = await runCapture(exe, ['-XshowSettings:properties', '-version'], PROBE_TIMEOUT_MS)
  const home = parseJavaHome(probe.output)
  if (home === null) return null
  return (await isJavaHome(home)) ? home : null
}

/**
 * The real JVM binary behind `javaPath`, or null when it cannot be found.
 *
 * On Windows `java` on PATH is often a stub (Oracle's `javapath\java.exe`, the Store alias)
 * that starts the real `java.exe` as a CHILD process. Spawning the stub gives two java.exe per
 * engine and a tracked pid that is not the JVM, and a copied stub cannot run as a launcher at
 * all. Asking the JVM for `java.home` leads back to the real binary.
 */
export async function resolveRealJavaExecutable(javaPath: string): Promise<string | null> {
  if (process.platform !== 'win32') return null
  try {
    const exe = await resolveExecutable(javaPath)
    if (exe === null) return null
    const home = await resolveJavaHome(exe)
    if (home === null) return null
    const real = join(home, 'bin', 'java.exe')
    return (await exists(real)) ? real : null
  } catch {
    return null
  }
}

/**
 * Build (or reuse) the named launcher for `javaPath` under `rootDir`. Returns the path of
 * `YomuVerse Engine.exe`, or null when the launcher cannot be built or does not run — the caller
 * must then use `javaPath` unchanged. Never throws.
 */
export async function prepareNamedLauncher(
  javaPath: string,
  rootDir: string
): Promise<string | null> {
  if (process.platform !== 'win32') return null
  let dir: string | null = null
  try {
    const exe = await resolveExecutable(javaPath)
    if (exe === null) return null
    const home = await resolveJavaHome(exe)
    if (home === null) return null

    const binSrc = join(home, 'bin')
    // Copy the real JVM binary, never a PATH stub that forks it: a copied stub cannot find its
    // JDK and fails the `-version` probe below.
    const realExe = join(binSrc, 'java.exe')
    const sourceExe = (await exists(realExe)) ? realExe : exe
    const jvmSrc = join(binSrc, 'server', 'jvm.dll')
    const exeInfo = await stat(sourceExe)
    const jvmInfo = await stat(jvmSrc)
    const key = launcherCacheKey([
      home.toLowerCase(),
      `${exeInfo.size}:${Math.trunc(exeInfo.mtimeMs)}`,
      `${jvmInfo.size}:${Math.trunc(jvmInfo.mtimeMs)}`
    ])
    dir = join(rootDir, key)
    const launcher = join(dir, 'bin', ENGINE_LAUNCHER_FILE)
    if (await exists(join(dir, READY_MARKER))) return launcher

    await rm(dir, { recursive: true, force: true })
    await mkdir(join(dir, 'bin', 'server'), { recursive: true })
    await copyFile(sourceExe, launcher)
    const dlls = (await readdir(binSrc)).filter((name) => name.toLowerCase().endsWith('.dll'))
    for (const dll of dlls) {
      await copyFile(join(binSrc, dll), join(dir, 'bin', dll))
    }
    await copyFile(jvmSrc, join(dir, 'bin', 'server', 'jvm.dll'))
    await symlink(join(home, 'lib'), join(dir, 'lib'), 'junction')
    await symlink(join(home, 'conf'), join(dir, 'conf'), 'junction')

    const probe = await runCapture(launcher, ['-version'], PROBE_TIMEOUT_MS)
    if (probe.code !== 0) {
      await rm(dir, { recursive: true, force: true })
      return null
    }
    await writeFile(join(dir, READY_MARKER), `${home}\n`, 'utf8')
    return launcher
  } catch {
    if (dir !== null) await rm(dir, { recursive: true, force: true }).catch(() => undefined)
    return null
  }
}

/** Delete the launcher folder that owns `launcherPath`. Only touches our own layout. */
export async function removeNamedLauncher(launcherPath: string): Promise<void> {
  if (basename(launcherPath).toLowerCase() !== ENGINE_LAUNCHER_FILE.toLowerCase()) return
  const binDir = dirname(launcherPath)
  if (basename(binDir).toLowerCase() !== 'bin') return
  await rm(dirname(binDir), { recursive: true, force: true }).catch(() => undefined)
}
