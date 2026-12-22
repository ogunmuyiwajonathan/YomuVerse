import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ENGINE_LAUNCHER_FILE,
  ENGINE_PROCESS_NAME,
  javaHomeFromExecutable,
  launcherCacheKey,
  parseJavaHome,
  prepareNamedLauncher,
  removeNamedLauncher,
  resolveRealJavaExecutable
} from './launcher'

const temps: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'yomuverse-launcher-'))
  temps.push(dir)
  return dir
}

afterEach(async () => {
  for (const dir of temps.splice(0)) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
})

describe('named engine launcher helpers', () => {
  it('names the engine process YomuVerse Engine', () => {
    expect(ENGINE_PROCESS_NAME).toBe('YomuVerse Engine')
    expect(ENGINE_LAUNCHER_FILE).toBe('YomuVerse Engine.exe')
  })

  it('reads java.home from java -XshowSettings output', () => {
    const output =
      '    java.home = C:\\Program Files\\Java\\jdk-21\n    java.version = 21.0.5\n'
    expect(parseJavaHome(output)).toBe('C:\\Program Files\\Java\\jdk-21')
    expect(parseJavaHome('no settings here')).toBeNull()
  })

  it('derives the JDK home from <home>\\bin\\java.exe', () => {
    const home = 'C:\\Program Files\\Java\\jdk-21'
    expect(javaHomeFromExecutable(join(home, 'bin', 'java.exe'))).toBe(home)
    expect(javaHomeFromExecutable(join('C:\\tools', 'java.exe'))).toBeNull()
  })

  it('gives one stable cache folder name per Java install', () => {
    const a = launcherCacheKey(['c:\\jdk', '10:20', '30:40'])
    const b = launcherCacheKey(['c:\\jdk', '10:20', '30:40'])
    const c = launcherCacheKey(['c:\\jdk', '10:21', '30:40'])
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(a).toMatch(/^[0-9a-f]{12}$/u)
  })

  it('returns null instead of throwing when Java is missing', async () => {
    const root = await tempDir()
    const missing = join(root, 'nope', 'bin', 'java.exe')
    await expect(prepareNamedLauncher(missing, join(root, 'launcher'))).resolves.toBeNull()
    await expect(resolveRealJavaExecutable(missing)).resolves.toBeNull()
  })

  it('only removes its own launcher layout', async () => {
    const root = await tempDir()
    const foreign = join(root, 'bin', 'java.exe')
    await mkdir(join(root, 'bin'), { recursive: true })
    await writeFile(foreign, 'x')
    await removeNamedLauncher(foreign)
    await expect(stat(foreign)).resolves.toBeDefined()

    const ownRoot = join(root, 'cache', 'abc')
    const own = join(ownRoot, 'bin', ENGINE_LAUNCHER_FILE)
    await mkdir(join(ownRoot, 'bin'), { recursive: true })
    await writeFile(own, 'x')
    await removeNamedLauncher(own)
    await expect(stat(ownRoot)).rejects.toThrow()
  })
})
