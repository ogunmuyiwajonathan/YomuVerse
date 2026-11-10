/**
 * Java discovery and pre-flight, so launch fails in milliseconds with a reason a person can
 * act on — instead of burning the 60 s readiness budget three times on a machine that could
 * never have run the jar.
 *
 * On other people's laptops the engine's two pre-logic failure modes are "no `java` on PATH"
 * (spawn ENOENT, currently surfaced as `spawn failed: spawn java ENOENT` after a full retry
 * budget) and "java too old" (the JVM starts, then dies with `UnsupportedClassVersionError`
 * as a bare exit code). Both are permanent for the process: retrying cannot fix them, so the
 * runtime probes once before the first spawn and refuses fast.
 *
 * `java -version` writes to **stderr** by OpenJDK convention — both streams are parsed anyway.
 */

import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/**
 * The engine jar is built for Java 17+ class files (the verified dev box runs JDK 21).
 * A machine below this can start the JVM but cannot load the jar.
 */
export const MIN_JAVA_MAJOR = 17

export interface JavaProbe {
  readonly ok: boolean
  /** What to spawn: `JAVA_HOME`'s binary when it worked, else the bare `java` command. */
  readonly path: string | null
  readonly major: number | null
  readonly reason: string | null
}

/** Candidate binaries in preference order: an explicit `JAVA_HOME`, then `java` from PATH. */
export function javaCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  const candidates: string[] = []
  const home = env.JAVA_HOME
  if (home !== undefined && home.trim() !== '') {
    candidates.push(join(home.trim(), 'bin', process.platform === 'win32' ? 'java.exe' : 'java'))
  }
  candidates.push('java')
  return candidates
}

/**
 * Parse `java -version` output into a major version.
 *
 * Shapes seen in the wild:
 *   `openjdk version "21.0.5" 2025-10-21` → 21
 *   `java version "1.8.0_452"`            → 8   (the legacy `1.x` form means major x)
 *   `java version "9"`                    → 9
 */
export function parseJavaMajor(output: string): number | null {
  const match = /version\s+"(\d+)(?:\.(\d+))?/u.exec(output)
  if (match === null) return null
  const first = Number(match[1])
  if (first === 1) return match[2] === undefined ? 1 : Number(match[2])
  return first
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message.split(/\r?\n/u)[0] ?? error.message
  return String(error)
}

export async function probeJava(options: {
  readonly env?: NodeJS.ProcessEnv
  /** Test seam; the default runs the real binary with a 5 s ceiling. */
  readonly exec?: (command: string, args: readonly string[]) => Promise<{ stdout: string; stderr: string }>
} = {}): Promise<JavaProbe> {
  const exec =
    options.exec ??
    (async (command: string, args: readonly string[]) => {
      const result = await execFileAsync(command, [...args], {
        windowsHide: true,
        timeout: 5_000,
        encoding: 'utf8'
      })
      return { stdout: result.stdout, stderr: result.stderr }
    })

  const failures: string[] = []
  for (const candidate of javaCandidates(options.env)) {
    try {
      const { stdout, stderr } = await exec(candidate, ['-version'])
      const major = parseJavaMajor(`${stdout}\n${stderr}`)
      if (major === null) {
        failures.push(`${candidate}: version output not readable`)
        continue
      }
      if (major < MIN_JAVA_MAJOR) {
        return {
          ok: false,
          path: null,
          major,
          reason: `${candidate} is Java ${major}, and the engine needs Java ${MIN_JAVA_MAJOR} or newer`
        }
      }
      return { ok: true, path: candidate, major, reason: null }
    } catch (error) {
      failures.push(`${candidate}: ${messageOf(error)}`)
    }
  }
  return {
    ok: false,
    path: null,
    major: null,
    reason: `no Java ${MIN_JAVA_MAJOR}+ found (${failures.join('; ')})`
  }
}
