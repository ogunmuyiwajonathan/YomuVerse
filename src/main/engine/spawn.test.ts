import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { buildEngineArgs, engineJarPath, toEnginePath, verifyJar } from './spawn'

const tempDirs: string[] = []

async function tempFile(name: string, bytes: Buffer): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'yomu-jar-'))
  tempDirs.push(dir)
  const path = join(dir, name)
  await writeFile(path, bytes)
  return path
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) await rm(dir, { recursive: true, force: true })
  }
})

const base = {
  port: 4571,
  maxHeapMb: 1024,
  jarPath: 'C:/repo/resources/engine/Suwayomi-Server-v2.4.2366.jar',
  rootDir: 'C:\\Users\\me\\AppData\\Roaming\\yomuverse\\engine',
  credentials: { username: 'yomu', password: 'real-launch-secret' }
}

describe('buildEngineArgs', () => {
  it('passes the verified spike flags', () => {
    const args = buildEngineArgs(base).join(' ')
    expect(args).toContain('-Xmx1024m')
    expect(args).toContain('-Dsuwayomi.tachidesk.config.server.ip=127.0.0.1')
    expect(args).toContain('-Dsuwayomi.tachidesk.config.server.authMode=BASIC_AUTH')
    expect(args).toContain('-Dsuwayomi.tachidesk.config.server.webUIEnabled=false')
    expect(args).toContain('-Dsuwayomi.tachidesk.config.server.initialOpenInBrowserEnabled=false')
    expect(args).toContain('-Dsuwayomi.tachidesk.config.server.systemTrayEnabled=false')
    expect(args).toContain('-Dsuwayomi.tachidesk.config.server.kcefEnabled=false')
    expect(args.endsWith(`-jar ${base.jarPath}`)).toBe(true)
  })

  it('sends rootDir with forward slashes', () => {
    const args = buildEngineArgs(base).join(' ')
    expect(args).toContain('rootDir=C:/Users/me/AppData/Roaming/yomuverse/engine')
    expect(args).not.toContain('rootDir=C:\\')
  })

  it('carries the real credentials only as -D overrides', () => {
    const args = buildEngineArgs(base)
    expect(args).toContain('-Dsuwayomi.tachidesk.config.server.authPassword=real-launch-secret')
    expect(args.some((arg) => arg === '--password' || arg === '-p')).toBe(false)
  })

  it('honours the heap ceiling', () => {
    expect(buildEngineArgs({ ...base, maxHeapMb: 512 }).join(' ')).toContain('-Xmx512m')
  })
})

describe('toEnginePath', () => {
  it('normalises Windows separators', () => {
    expect(toEnginePath('C:\\a\\b')).toBe('C:/a/b')
    expect(toEnginePath('/already/posix')).toBe('/already/posix')
  })
})

describe('engineJarPath', () => {
  it('resolves under <resources>/engine', () => {
    expect(engineJarPath('C:/app/resources', 'x.jar')).toBe('C:\\app\\resources\\engine\\x.jar')
  })
})

describe('verifyJar', () => {
  it('rejects a file of the wrong size before hashing', async () => {
    const path = await tempFile('small.jar', Buffer.from('not the engine'))
    const result = await verifyJar(path)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('jar size')
  })

  it('rejects a missing file without throwing', async () => {
    const result = await verifyJar(join(tmpdir(), 'definitely-not-here.jar'))
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('unreadable')
  })
})
