import { mkdtemp, readFile, rm } from 'node:fs/promises'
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
    expect(configKeyOf('ip = 127.0.0.1')).toBe('ip')
    expect(configKeyOf('  port: 4571')).toBe('port')
    expect(configKeyOf('# ip = 0.0.0.0')).toBeNull()
    expect(configKeyOf('   ')).toBeNull()
    expect(configKeyOf('{')).toBeNull()
  })
})

describe('mergeServerConf', () => {
  it('forces loopback, BASIC_AUTH and throwaway credentials', () => {
    const out = mergeServerConf('', 4571, creds)
    expect(out).toContain('ip = 127.0.0.1')
    expect(out).toContain('port = 4571')
    expect(out).toContain('authMode = BASIC_AUTH')
    expect(out).toContain(`authUsername = ${creds.username}`)
    expect(out).toContain(`authPassword = ${creds.password}`)
  })

  it('kills the unsafe defaults the spike found', () => {
    const out = mergeServerConf('', 4571, creds)
    expect(out).toContain('webUIEnabled = false')
    expect(out).toContain('initialOpenInBrowserEnabled = false')
    expect(out).toContain('systemTrayEnabled = false')
    expect(out).toContain('kcefEnabled = false')
  })

  it('preserves keys it does not own', () => {
    const existing = [
      '# written by the engine',
      'rootDir = C:/somewhere/else',
      'downloadsPath = C:/downloads',
      'ip = 0.0.0.0',
      'authMode = NONE',
      ''
    ].join('\n')
    const out = mergeServerConf(existing, 5000, creds)
    expect(out).toContain('rootDir = C:/somewhere/else')
    expect(out).toContain('downloadsPath = C:/downloads')
    expect(out).toContain('# written by the engine')
    expect(out).toContain('ip = 127.0.0.1')
    expect(out).toContain('authMode = BASIC_AUTH')
    expect(out).not.toContain('ip = 0.0.0.0')
    expect(out).not.toContain('authMode = NONE')
  })

  it('collapses duplicate owned keys so the last writer wins', () => {
    const out = mergeServerConf('ip = 10.0.0.1\nip = 0.0.0.0\n', 4571, creds)
    expect(out.match(/^ip = /gmu)).toHaveLength(1)
    expect(out).toContain('ip = 127.0.0.1')
  })

  it('is idempotent', () => {
    const once = mergeServerConf('rootDir = C:/x\n', 4571, creds)
    const twice = mergeServerConf(once, 4571, creds)
    expect(twice).toBe(once)
  })
})

describe('writeSafeAtRestConfig', () => {
  it('replaces a real password already on disk with the throwaway', async () => {
    const dir = await tempDir()
    const path = serverConfPath(dir)
    await writeSafeAtRestConfig(dir, 4000, creds)

    const first = await readFile(path, 'utf8')
    expect(first).toContain(`authPassword = ${creds.password}`)

    await writeSafeAtRestConfig(dir, 4000, { ...creds, password: 'second-throwaway' })
    const second = await readFile(path, 'utf8')
    expect(second).toContain('authPassword = second-throwaway')
    expect(second).not.toContain(`authPassword = ${creds.password}`)
    expect(second.match(/^authPassword = /gmu)).toHaveLength(1)
  })

  it('hands out a different throwaway every launch', () => {
    expect(throwawayCredentials().password).not.toBe(throwawayCredentials().password)
  })
})
