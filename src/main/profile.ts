/**
 * Throwaway test profiles (owner request, 2026-12-07: "I want to test the first-run wizard on a
 * clean slate, then delete it and go back to my real data").
 *
 * A profile is one folder under the OS temp directory holding everything this app writes: the
 * Electron `userData` path (Chromium cache, `localStorage`, the window memory) and, because the
 * data-folder pointer falls back to `userData`, the app's own Data folder as well (settings,
 * SQLite, downloads, the engine's rootDir).
 *
 * This module is pure path and argument work: no `electron`, no filesystem. The main process
 * applies the answer (`app.setPath('userData', …)` before the single-instance lock) and passes
 * the root down as a boundary, so a stale `data-location.json` can never point a test run at the
 * real library.
 */

import { isAbsolute, join, relative, resolve, sep } from 'node:path'

/** Names visible in `%TEMP%`: letters, digits, dash and underscore, never an empty string. */
export const PROFILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

/** Folder under the OS temp directory that holds every profile. */
export const PROFILE_ROOT_DIR = 'yomuverse-profiles'

/**
 * Marker the reset action adds to its relaunch arguments (owner 2026-12-07).
 *
 * "Reset first-run state" relaunches the app so the wizard starts from memory that has never seen
 * the deleted settings. The child is spawned while the resetting instance is still letting go of
 * the single-instance lock, so it would normally die as a "second instance". With this marker the
 * startup path retries the lock for a few seconds instead of quitting; an ordinary double launch
 * never carries it and still exits at once.
 */
export const RELAUNCH_FLAG = '--after-reset'

export interface ProfilePaths {
  /** The name as given, already validated. */
  readonly name: string
  /** `%TEMP%/yomuverse-profiles/<name>` — the boundary every data path must stay inside. */
  readonly root: string
  /** Electron's `userData` for this profile. */
  readonly userData: string
}

/**
 * Why a profile name is unusable, in words the owner can act on; `null` when it is fine.
 *
 * The name reaches the filesystem, so `..`, separators, drive letters and absolute paths are
 * rejected by pattern rather than by escaping — a name is a label, never a path.
 */
export function profileProblem(name: string): string | null {
  if (name === '') return 'the profile name is empty'
  if (name.length > 64) return 'the profile name is longer than 64 characters'
  if (!PROFILE_NAME_PATTERN.test(name)) {
    return 'use letters, digits, dash or underscore only, starting with a letter or digit'
  }
  return null
}

export function profilePaths(tmpDir: string, name: string): ProfilePaths {
  const problem = profileProblem(name)
  if (problem !== null) throw new Error(`Invalid profile name: ${problem}`)
  const root = join(tmpDir, PROFILE_ROOT_DIR, name)
  return { name, root, userData: join(root, 'userData') }
}

export type ProfileRequest =
  | { readonly kind: 'none' }
  | { readonly kind: 'profile'; readonly name: string }
  | { readonly kind: 'invalid'; readonly reason: string }

/**
 * Read the profile from the environment and the command line.
 *
 * `YOMUVERSE_PROFILE=<name>` and `--profile=<name>` (or `--profile <name>`) both work; the
 * command line is what a person types when running the exe by hand, the variable is what a
 * script or `npm run dev:profile` sets. Setting both is an error on purpose: guessing which one
 * wins is how a test run silently writes to the wrong profile.
 */
export function parseProfileRequest(
  env: string | undefined,
  argv: readonly string[]
): ProfileRequest {
  const fromEnv = env === undefined ? null : env.trim()
  let fromArg: string | null = null
  let argProblem: string | null = null

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? ''
    if (arg === '--profile') {
      const next = argv[index + 1]
      if (next === undefined || next.startsWith('-')) {
        argProblem = '--profile needs a name right after it'
        break
      }
      fromArg = next.trim()
      index += 1
      continue
    }
    if (arg.startsWith('--profile=')) {
      fromArg = arg.slice('--profile='.length).trim()
    }
  }

  if (fromEnv !== null && fromArg !== null) {
    return {
      kind: 'invalid',
      reason: 'set either YOMUVERSE_PROFILE or --profile, not both'
    }
  }
  if (argProblem !== null) return { kind: 'invalid', reason: argProblem }

  const name = fromEnv ?? fromArg
  if (name === null) return { kind: 'none' }

  const problem = profileProblem(name)
  if (problem !== null) return { kind: 'invalid', reason: problem }
  return { kind: 'profile', name }
}

/**
 * True when `child` is `parent` or sits inside it, by path segment — `C:\x\profile-2` is not
 * inside `C:\x\profile`. Case-insensitive where the platform is (Windows).
 */
export function isInsideDir(parent: string, child: string): boolean {
  const from = resolve(parent)
  const to = resolve(child)
  const step = relative(from, to)
  if (step === '') return true
  if (isAbsolute(step)) return false
  return !step.split(sep).includes('..')
}

/** The dataset folder a profile keeps its own data in — what the wizard shows on first launch. */
export function profileDataDir(paths: ProfilePaths): string {
  return paths.userData
}
