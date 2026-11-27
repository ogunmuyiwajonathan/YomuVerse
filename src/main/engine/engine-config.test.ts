import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  configKeyOf,
  mergeServerConf,
  serverConfPath,
  throwawayCredentials,
  writeSafeAtRestConfig
} from './engine-config'

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'yomu-conf-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) await rm(dir, { recursive: true, force: true })
  }
})

const creds = { username: 'yomu', password: 'throwaway-not-a-real-secret' }

describe('configKeyOf', () => {
  it('reads both separators, ignores comments and blanks', () => {
    expect(configKeyOf('server.ip = "127.0.0.1"')).toBe('server.ip')
    expect(configKeyOf('  server.port: 4571')).toBe('server.port')
    expect(configKeyOf('# ip = 0.0.0.0')).toBeNull()
    expect(configKeyOf('   ')).toBeNull()
    expect(configKeyOf('{')).toBeNull()
  })
})

describe('mergeServerConf', () => {
  it('writes the engine-qualified keys, not bare ones', () => {
    const out = mergeServerConf('', 4571, creds)
    expect(out).toContain('server.ip = "127.0.0.1"')
    expect(out).toContain('server.port = 4571')
    expect(out).toContain('server.authMode = "BASIC_AUTH"')
    expect(out).not.toMatch(/^ip = /mu)
    expect(out).not.toMatch(/^authMode = /mu)
  })

  it('forces loopback, BASIC_AUTH and throwaway credentials', () => {
    const out = mergeServerConf('', 4571, creds)
    expect(out).toContain(`server.authUsername = "${creds.username}"`)
    expect(out).toContain(`server.authPassword = "${creds.password}"`)
  })

  it('kills the unsafe defaults the spike found', () => {
    const out = mergeServerConf('', 4571, creds)
    expect(out).toContain('server.webUIEnabled = false')
    expect(out).toContain('server.initialOpenInBrowserEnabled = false')
    expect(out).toContain('server.systemTrayEnabled = false')
    expect(out).toContain('server.kcefEnabled = false')
  })

  it('preserves keys it does not own', () => {
    const existing = [
      '# written by the engine',
      'server.rootDir = C:/somewhere/else',
      'server.downloadsPath = C:/downloads',
      'server.ip = "0.0.0.0"',
      'server.authMode = "NONE"',
      ''
    ].join('\n')
    const out = mergeServerConf(existing, 5000, creds)
    expect(out).toContain('server.rootDir = C:/somewhere/else')
    expect(out).toContain('server.downloadsPath = C:/downloads')
    expect(out).toContain('# written by the engine')
    expect(out).toContain('server.ip = "127.0.0.1"')
    expect(out).toContain('server.authMode = "BASIC_AUTH"')
    expect(out).not.toContain('"0.0.0.0"')
    expect(out).not.toContain('"NONE"')
  })

  it('collapses duplicate owned keys so the last writer wins', () => {
    const out = mergeServerConf('server.ip = "10.0.0.1"\nserver.ip = "0.0.0.0"\n', 4571, creds)
    expect(out.match(/^server\.ip = /gmu)).toHaveLength(1)
    expect(out).toContain('server.ip = "127.0.0.1"')
  })

  it('is idempotent', () => {
    const once = mergeServerConf('server.rootDir = C:/x\n', 4571, creds)
    const twice = mergeServerConf(once, 4571, creds)
    expect(twice).toBe(once)
  })

  it('owns the downloads path only when the app passes one', () => {
    const untouched = mergeServerConf('server.downloadsPath = "D:/old"\n', 4571, creds)
    expect(untouched).toContain('server.downloadsPath = "D:/old"')

    const out = mergeServerConf('', 4571, creds, 'C:\\Users\\me\\Yomu\\downloads')
    expect(out).toContain('server.downloadsPath = "C:/Users/me/Yomu/downloads"')
    expect(mergeServerConf(out, 4571, creds, 'C:\\Users\\me\\Yomu\\downloads')).toBe(out)
  })

  it('writes the engine source-parallelism key as an owned value', () => {
    const out = mergeServerConf('server.maxSourcesInParallel = 3\n', 4571, creds, null, 12)
    expect(out).toContain('server.maxSourcesInParallel = 12')
    expect(out.match(/server\.maxSourcesInParallel/gu)).toHaveLength(1)
    expect(mergeServerConf(out, 4571, creds, null, 12)).toBe(out)
  })

  it('leaves the engine default alone when no parallelism is passed', () => {
    const out = mergeServerConf('server.maxSourcesInParallel = 6\n', 4571, creds)
    expect(out).toContain('server.maxSourcesInParallel = 6')
    expect(mergeServerConf('', 4571, creds)).not.toContain('maxSourcesInParallel')
  })

  it('ignores a parallelism outside the engine range', () => {
    expect(mergeServerConf('', 4571, creds, null, 0)).not.toContain('maxSourcesInParallel')
    expect(mergeServerConf('', 4571, creds, null, 21)).not.toContain('maxSourcesInParallel')
    expect(mergeServerConf('', 4571, creds, null, 2.5)).not.toContain('maxSourcesInParallel')
  })
})

describe('writeSafeAtRestConfig', () => {
  it('replaces a real password already on disk with the throwaway', async () => {
    const dir = await tempDir()
    const path = serverConfPath(dir)
    await writeSafeAtRestConfig(dir, 4000, creds)

    const first = await readFile(path, 'utf8')
    expect(first).toContain(`server.authPassword = "${creds.password}"`)

    await writeSafeAtRestConfig(dir, 4000, { ...creds, password: 'second-throwaway' })
    const second = await readFile(path, 'utf8')
    expect(second).toContain('server.authPassword = "second-throwaway"')
    expect(second).not.toContain(`server.authPassword = "${creds.password}"`)
    expect(second.match(/^server\.authPassword = /gmu)).toHaveLength(1)
  })

  it('rewrites an engine-generated default file instead of appending to it', async () => {
    const dir = await tempDir()
    // Shape of the file the engine writes on first boot (defaults, with comments).
    await writeFile(
      serverConfPath(dir),
      [
        '# Network',
        'server.ip = "0.0.0.0" # default: "0.0.0.0"',
        'server.port = 4567 # default: 4567 ; range: [1, 65535]',
        '',
        '# Authentication',
        'server.authUsername = ""',
        'server.authPassword = ""',
        'server.authMode = "NONE" # default: NONE ; options: NONE, BASIC_AUTH',
        'server.webUIEnabled = true # default: true',
        ''
      ].join('\n'),
      'utf8'
    )

    await writeSafeAtRestConfig(dir, 4321, creds)
    const out = await readFile(serverConfPath(dir), 'utf8')

    expect(out).toContain('server.ip = "127.0.0.1"')
    expect(out).toContain('server.port = 4321')
    expect(out).toContain('server.authMode = "BASIC_AUTH"')
    expect(out).toContain('server.webUIEnabled = false')
    expect(out).not.toContain('"0.0.0.0"')
    expect(out).not.toContain('"NONE"')
    expect(out).not.toContain('server.webUIEnabled = true')
  })

  it('hands out a different throwaway every launch', () => {
    expect(throwawayCredentials().password).not.toBe(throwawayCredentials().password)
  })
})
