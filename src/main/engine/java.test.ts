import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { MIN_JAVA_MAJOR, javaCandidates, parseJavaMajor, probeJava } from './java'

describe('parseJavaMajor', () => {
  it('reads the modern openjdk line', () => {
    expect(parseJavaMajor('openjdk version "21.0.5" 2025-10-21 LTS')).toBe(21)
    expect(parseJavaMajor('openjdk version "17.0.12" 2024-07-16')).toBe(17)
  })

  it('reads the legacy 1.x form as major x', () => {
    expect(parseJavaMajor('java version "1.8.0_452"')).toBe(8)
    expect(parseJavaMajor('java version "1.7.0_80"')).toBe(7)
  })

  it('reads a single-number version and tolerates surrounding chatter', () => {
    expect(parseJavaMajor('java version "9"\nRuntime')).toBe(9)
    expect(parseJavaMajor('Picked up JAVA_TOOL_OPTIONS: -Xmx1g\nopenjdk version "21.0.5"')).toBe(
      21
    )
  })

  it('returns null rather than guessing', () => {
    expect(parseJavaMajor('')).toBeNull()
    expect(parseJavaMajor('command not found')).toBeNull()
    expect(parseJavaMajor('version')).toBeNull()
  })
})

describe('javaCandidates', () => {
  it('prefers JAVA_HOME, then falls back to PATH', () => {
    const binary = join('C:\\jdk-21', 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
    expect(javaCandidates({ JAVA_HOME: 'C:\\jdk-21' })).toEqual([binary, 'java'])
  })

  it('ignores an empty or whitespace JAVA_HOME', () => {
    expect(javaCandidates({ JAVA_HOME: '   ' })).toEqual(['java'])
    expect(javaCandidates({})).toEqual(['java'])
  })
})

describe('probeJava', () => {
  const okVersion = { stdout: '', stderr: 'openjdk version "21.0.5"' }

  it('accepts a modern JVM and reports where it came from', async () => {
    const seen: string[] = []
    const probe = await probeJava({
      env: { JAVA_HOME: '/opt/jdk' },
      exec: async (command) => {
        seen.push(command)
        return okVersion
      }
    })
    expect(probe).toMatchObject({ ok: true, major: 21, reason: null })
    expect(probe.path).toContain('bin')
    expect(seen.length).toBe(1)
  })

  it('falls back to PATH when JAVA_HOME points nowhere', async () => {
    const probe = await probeJava({
      env: { JAVA_HOME: '/broken/home' },
      exec: async (command) => {
        if (command !== 'java') throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' })
        return okVersion
      }
    })
    expect(probe).toMatchObject({ ok: true, path: 'java', major: 21 })
  })

  it('refuses a JVM too old for the jar, naming both versions', async () => {
    const probe = await probeJava({
      env: {},
      exec: async () => ({ stdout: '', stderr: 'java version "1.8.0_452"' })
    })
    expect(probe.ok).toBe(false)
    expect(probe.major).toBe(8)
    expect(probe.reason).toContain('Java 8')
    expect(probe.reason).toContain(String(MIN_JAVA_MAJOR))
  })

  it('fails with every candidate attempted when none exists', async () => {
    const commands: string[] = []
    const probe = await probeJava({
      env: { JAVA_HOME: '/broken' },
      exec: async (command) => {
        commands.push(command)
        throw Object.assign(new Error('spawn java ENOENT'), { code: 'ENOENT' })
      }
    })
    expect(probe.ok).toBe(false)
    expect(probe.path).toBeNull()
    expect(probe.reason).toContain(`no Java ${MIN_JAVA_MAJOR}+ found`)
    expect(probe.reason).toContain('ENOENT')
    expect(commands.length).toBe(2) // JAVA_HOME's binary, then PATH's
  })

  it('does not accept a JVM whose version output is unreadable', async () => {
    const probe = await probeJava({
      env: {},
      exec: async () => ({ stdout: '????', stderr: '' })
    })
    expect(probe.ok).toBe(false)
    expect(probe.reason).toContain('not readable')
  })
})
