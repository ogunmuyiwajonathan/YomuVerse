import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  PROFILE_NAME_PATTERN,
  PROFILE_ROOT_DIR,
  isInsideDir,
  parseProfileRequest,
  profileDataDir,
  profilePaths,
  profileProblem
} from './profile'

const TMP = join('C:', 'Users', 'User', 'AppData', 'Local', 'Temp')

describe('profileProblem', () => {
  it('accepts plain names, dashes and underscores', () => {
    for (const name of ['a', 'test', 'wizard-2', 'clean_slate', 'A1']) {
      expect(profileProblem(name)).toBeNull()
    }
  })

  it('rejects anything that could reach outside the profiles root', () => {
    for (const name of ['', '..', '../real', 'a/b', 'a\\b', 'C:\\Users\\User', '.hidden', 'a b', 'é']) {
      expect(profileProblem(name)).not.toBeNull()
    }
    expect(profileProblem('a'.repeat(64))).toBeNull()
    expect(profileProblem('a'.repeat(65))).not.toBeNull()
  })
})

describe('profilePaths', () => {
  it('puts userData under the temp profiles root', () => {
    const paths = profilePaths(TMP, 'wizard')
    expect(paths.root).toBe(join(TMP, PROFILE_ROOT_DIR, 'wizard'))
    expect(paths.userData).toBe(join(paths.root, 'userData'))
    expect(isInsideDir(paths.root, paths.userData)).toBe(true)
    // The data folder falls back to userData when no pointer exists, so the wizard's default
    // folder is the profile too.
    expect(profileDataDir(paths)).toBe(paths.userData)
  })

  it('refuses to build paths for a bad name', () => {
    expect(() => profilePaths(TMP, '../real')).toThrow(/Invalid profile name/)
  })
})

describe('isInsideDir', () => {
  const root = join(TMP, PROFILE_ROOT_DIR, 'wizard')

  it('includes the folder itself and its children', () => {
    expect(isInsideDir(root, root)).toBe(true)
    expect(isInsideDir(root, join(root, 'data'))).toBe(true)
  })

  it('excludes siblings that only share a prefix, and any escape', () => {
    expect(isInsideDir(root, join(TMP, PROFILE_ROOT_DIR, 'wizard-2'))).toBe(false)
    expect(isInsideDir(root, join(root, '..', '..', 'real'))).toBe(false)
    expect(isInsideDir(root, resolve(TMP, 'elsewhere'))).toBe(false)
    // A folder with the root's name as a prefix is still a different folder.
    expect(isInsideDir(join(TMP, PROFILE_ROOT_DIR, 'wiz'), join(TMP, PROFILE_ROOT_DIR, 'wizard'))).toBe(false)
  })
})

describe('parseProfileRequest', () => {
  it('is off when nothing asks for a profile', () => {
    expect(parseProfileRequest(undefined, ['electron.exe', '.'])).toEqual({ kind: 'none' })
  })

  it('reads the environment and both command-line shapes', () => {
    expect(parseProfileRequest('wizard', ['.'])).toEqual({ kind: 'profile', name: 'wizard' })
    expect(parseProfileRequest(undefined, ['.', '--profile=clean_slate'])).toEqual({
      kind: 'profile',
      name: 'clean_slate'
    })
    expect(parseProfileRequest(undefined, ['.', '--profile', 'clean_slate'])).toEqual({
      kind: 'profile',
      name: 'clean_slate'
    })
    expect(parseProfileRequest('  wizard  ', ['.'])).toEqual({ kind: 'profile', name: 'wizard' })
  })

  it('reports a bad name, a missing value and two sources instead of guessing', () => {
    expect(parseProfileRequest('', ['.'])).toMatchObject({ kind: 'invalid' })
    expect(parseProfileRequest(undefined, ['--profile='])).toMatchObject({ kind: 'invalid' })
    expect(parseProfileRequest(undefined, ['--profile'])).toMatchObject({
      kind: 'invalid',
      reason: '--profile needs a name right after it'
    })
    expect(parseProfileRequest(undefined, ['--profile', '--remote-debugging-port=1'])).toMatchObject({
      kind: 'invalid'
    })
    expect(parseProfileRequest('wizard', ['--profile=clean'])).toMatchObject({ kind: 'invalid' })
    expect(parseProfileRequest('../real', ['.'])).toMatchObject({ kind: 'invalid' })
  })
})

/**
 * The CLI (`scripts/profile.mjs`) cannot import the TypeScript module — Node runs it directly,
 * with no build step — so it repeats the name rule and the boundary test. This suite is what
 * stops the two copies from drifting: a change on either side that the other does not share fails
 * here, before a profile command can touch a folder the app would refuse.
 */
describe('scripts/profile.mjs agrees with profile.ts', () => {
  interface ProfileCli {
    PROFILE_NAME_PATTERN: RegExp
    PROFILE_ROOT_DIR: string
    isInsideDir(parent: string, child: string): boolean
  }

  async function loadCli(): Promise<ProfileCli> {
    // @ts-expect-error — the script is plain ESM with no declarations; vitest still loads it.
    return (await import('../../scripts/profile.mjs')) as ProfileCli
  }

  it('uses the same name rule and the same root folder', async () => {
    const cli = await loadCli()
    expect(cli.PROFILE_NAME_PATTERN.source).toBe(PROFILE_NAME_PATTERN.source)
    expect(cli.PROFILE_NAME_PATTERN.flags).toBe(PROFILE_NAME_PATTERN.flags)
    expect(cli.PROFILE_ROOT_DIR).toBe(PROFILE_ROOT_DIR)
  })

  it('accepts and rejects exactly the names the app does', async () => {
    const cli = await loadCli()
    for (const name of ['a', 'test', 'wizard-2', 'clean_slate', 'A1', 'a'.repeat(64)]) {
      expect(cli.PROFILE_NAME_PATTERN.test(name)).toBe(profileProblem(name) === null)
    }
    for (const name of ['', '..', '../real', 'a/b', 'a\\b', 'C:\\Users\\User', '.x', 'a b', 'a'.repeat(65)]) {
      expect(cli.PROFILE_NAME_PATTERN.test(name)).toBe(profileProblem(name) === null)
      expect(cli.PROFILE_NAME_PATTERN.test(name)).toBe(false)
    }
  })

  it('draws the folder boundary where the app does', async () => {
    const cli = await loadCli()
    const root = profilePaths(TMP, 'wizard').root
    for (const child of [
      root,
      join(root, 'data'),
      join(root, 'userData'),
      join(TMP, PROFILE_ROOT_DIR, 'wizard-2'),
      join(root, '..', '..', 'real'),
      join(TMP, PROFILE_ROOT_DIR, 'wiz'),
      resolve(TMP, 'elsewhere')
    ]) {
      expect(cli.isInsideDir(root, child)).toBe(isInsideDir(root, child))
    }
  })
})
