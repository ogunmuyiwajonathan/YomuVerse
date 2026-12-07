#!/usr/bin/env node
/**
 * Throwaway test profiles (owner, 2026-12-07).
 *
 * A profile is one folder under `%TEMP%\yomuverse-profiles\<name>\` that holds the whole app
 * state: Electron's `userData` (settings, localStorage, the data-location pointer) and the Data
 * folder the wizard picks. Launching with `YOMUVERSE_PROFILE=<name>` (or `--profile=<name>`)
 * points every write there, so the first-run wizard and the tour can be walked on a clean slate
 * without touching the real library. Deleting the folder is the whole uninstall.
 *
 * The main process owns the rules that keep a profile contained (`src/main/profile.ts`); this
 * script only lists, resets and deletes folders, and it refuses anything that is not a plain
 * profile name directly under the root.
 *
 *   npm run profile:list
 *   npm run profile:reset -- <name> [--yes]
 *   npm run profile:clean [--yes]
 *   npm run dev:profile -- <name>
 */

import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'

/**
 * Kept in step with `src/main/profile.ts` by `profile.test.ts` — both sides must agree on what a
 * name may be, or the CLI would offer a folder the app refuses to run in.
 */
export const PROFILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
export const PROFILE_ROOT_DIR = 'yomuverse-profiles'

export function profileRoot(base = tmpdir()) {
  return join(resolve(base), PROFILE_ROOT_DIR)
}

export function profileDir(name, base = tmpdir()) {
  if (typeof name !== 'string' || !PROFILE_NAME_PATTERN.test(name)) {
    throw new Error(`"${String(name)}" is not a profile name (letters, digits, - and _ only).`)
  }
  return join(profileRoot(base), name)
}

/** True when `child` sits inside `parent`; a sibling sharing a prefix does not count. */
export function isInsideDir(parent, child) {
  const rel = relative(resolve(parent), resolve(child))
  // The folder itself counts as inside (the app allows the profile root as a target).
  if (rel === '') return true
  if (isAbsolute(rel)) return false
  return !rel.split(/[\\/]/).includes('..')
}

export function dirSize(path) {
  let total = 0
  let entries
  try {
    entries = readdirSync(path, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    const full = join(path, entry.name)
    try {
      if (entry.isDirectory()) total += dirSize(full)
      else if (entry.isFile()) total += statSync(full).size
    } catch {
      // A file removed mid-walk only makes the number smaller; never fail the report for it.
    }
  }
  return total
}

export function listProfiles(base = tmpdir()) {
  const root = profileRoot(base)
  let names
  try {
    names = readdirSync(root, { withFileTypes: true })
  } catch {
    return []
  }
  return names
    .filter((entry) => entry.isDirectory() && PROFILE_NAME_PATTERN.test(entry.name))
    .map((entry) => ({ name: entry.name, path: join(root, entry.name) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

function mb(bytes) {
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

/**
 * Remove one profile folder. Renaming first is the running-instance check: Windows refuses to
 * rename a folder that holds a file another process has open (the profile's SQLite database,
 * Chromium's cache), so a live app leaves the folder untouched and says so instead of half
 * deleting it.
 */
export function removeProfile(name, base = tmpdir()) {
  const dir = profileDir(name, base)
  if (!isInsideDir(profileRoot(base), dir)) throw new Error('refusing to touch a folder outside the profile root')
  const freed = dirSize(dir)
  const moving = `${dir}.removing-${Date.now()}`
  try {
    renameSync(dir, moving)
  } catch (error) {
    if (error && error.code === 'ENOENT') return { removed: false, freed: 0 }
    throw new Error(
      `"${name}" looks like it is still running. Quit YomuVerse (the window marked TEST PROFILE: ${name}) and try again.`,
      { cause: error }
    )
  }
  rmSync(moving, { recursive: true, force: true })
  return { removed: true, freed }
}

async function confirm(question, expected) {
  if (!process.stdin.isTTY) {
    throw new Error(`${question} — run it in a terminal, or pass --yes when you mean it.`)
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    const answer = (await rl.question(`${question}\nType "${expected}" to continue: `)).trim()
    if (answer !== expected) throw new Error('nothing was changed.')
  } finally {
    rl.close()
  }
}

async function main(argv) {
  const [command, ...rest] = argv
  const yes = rest.includes('--yes')
  const positional = rest.filter((arg) => !arg.startsWith('--'))

  if (command === 'list') {
    const profiles = listProfiles()
    if (profiles.length === 0) {
      console.log('No test profiles.')
      return
    }
    for (const profile of profiles) {
      console.log(`${profile.name}\t${mb(dirSize(profile.path))}\t${profile.path}`)
    }
    return
  }

  if (command === 'reset') {
    const name = positional[0]
    if (!name) throw new Error('profile:reset needs a profile name: npm run profile:reset -- <name>')
    const dir = profileDir(name)
    if (!yes) await confirm(`Delete every file in ${dir} (${mb(dirSize(dir))})?`, name)
    const result = removeProfile(name)
    console.log(
      result.removed
        ? `Reset "${name}" — freed ${mb(result.freed)}. The next launch with this profile starts at the wizard.`
        : `"${name}" did not exist; nothing to reset.`
    )
    return
  }

  if (command === 'clean') {
    const profiles = listProfiles()
    if (profiles.length === 0) {
      console.log('No test profiles.')
      return
    }
    const total = profiles.reduce((sum, profile) => sum + dirSize(profile.path), 0)
    console.log(profiles.map((profile) => `  ${profile.name}\t${mb(dirSize(profile.path))}`).join('\n'))
    if (!yes) await confirm(`Delete ${profiles.length} profile(s), ${mb(total)}?`, 'clean')
    for (const profile of profiles) {
      const result = removeProfile(profile.name)
      console.log(`removed ${profile.name} (${mb(result.freed)})`)
    }
    return
  }

  if (command === 'dev') {
    // electron-vite dev, with the profile exported so the Electron child inherits it.
    const name = positional[0]
    if (!name) throw new Error('dev:profile needs a profile name: npm run dev:profile -- <name>')
    profileDir(name) // validate before spawning anything
    mkdirSync(profileRoot(), { recursive: true })
    const child = spawn('npm', ['run', 'dev'], {
      env: { ...process.env, YOMUVERSE_PROFILE: name },
      stdio: 'inherit',
      shell: true
    })
    child.on('exit', (code) => process.exit(code ?? 0))
    return
  }

  console.log(
    [
      'Usage:',
      '  npm run profile:list',
      '  npm run profile:reset -- <name> [--yes]',
      '  npm run profile:clean [--yes]',
      '  npm run dev:profile -- <name>',
      '',
      `Profiles live under ${profileRoot()}`
    ].join('\n')
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.argv.slice(2))
  } catch (error) {
    console.error(`\n${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}
