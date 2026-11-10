/**
 * Automatic backup scheduler tests.
 *
 * The clock and backup creation are injected, so no timers actually elapse and no file
 * system is touched. Tests drive the scheduler through settings changes and manual timer
 * firing.
 */

import { describe, expect, it, vi } from 'vitest'

import { createBackupScheduler, type BackupScheduler, type BackupSchedulerDeps } from './backupScheduler'
import type { SettingsService } from './service'

function settingsServiceFor(autoBackup: 'off' | 'daily' | 'weekly', keepBackups = 5): SettingsService & { get: ReturnType<typeof vi.fn> } {
  const get = vi.fn().mockResolvedValue({
    storage: { autoBackup, keepBackups, backupDir: null, cacheLimitMb: 500 }
  } as never)
  const dataDir = vi.fn().mockResolvedValue('/data')
  return { get, dataDir } as unknown as SettingsService & { get: ReturnType<typeof vi.fn> }
}

function schedulerWith(
  overrides: Partial<BackupSchedulerDeps> = {}
): { scheduler: BackupScheduler; deps: BackupSchedulerDeps } {
  const settings = settingsServiceFor('off')
  const deps: BackupSchedulerDeps = {
    settings,
    appVersion: '1.0.0',
    createFullBackup: vi.fn().mockResolvedValue({
      file: 'yomuverse-auto.zip',
      bytes: 100,
      kind: 'auto',
      createdAt: new Date(),
      path: '/data/backups/yomuverse-auto.zip'
    } as never),
    ...overrides
  }
  return { scheduler: createBackupScheduler(deps), deps }
}

describe('createBackupScheduler arming', () => {
  it('does not arm a timer when autoBackup is off', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const { scheduler } = schedulerWith({
      settings: settingsServiceFor('off')
    })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))
    expect(setTimeoutSpy).not.toHaveBeenCalled()
    setTimeoutSpy.mockRestore()
  })

  it('arms a daily timer (24 h)', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const { scheduler } = schedulerWith({
      settings: settingsServiceFor('daily')
    })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), 24 * 60 * 60 * 1_000)
    setTimeoutSpy.mockRestore()
  })

  it('arms a weekly timer (7 days)', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const { scheduler } = schedulerWith({
      settings: settingsServiceFor('weekly')
    })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), 7 * 24 * 60 * 60 * 1_000)
    setTimeoutSpy.mockRestore()
  })

  it('reconfigures when settings change', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const settings = settingsServiceFor('off')
    const { scheduler } = schedulerWith({ settings })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))
    expect(setTimeoutSpy).not.toHaveBeenCalled()

    // Simulate a settings change while a timer is pending: reconfigure re-arms.
    settings.get.mockResolvedValueOnce({
      storage: { autoBackup: 'daily', keepBackups: 5, backupDir: null, cacheLimitMb: 500 }
    } as never)
    await scheduler.reconfigure()
    await new Promise((resolve) => setImmediate(resolve))
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), 24 * 60 * 60 * 1_000)
    setTimeoutSpy.mockRestore()
  })

  it('stops clears the timer', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout')
    const { scheduler } = schedulerWith({
      settings: settingsServiceFor('daily')
    })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))
    scheduler.stop()
    expect(clearTimeoutSpy).toHaveBeenCalled()
    clearTimeoutSpy.mockRestore()
  })
})

describe('createBackupScheduler tick', () => {
  it('arms a timer whose nextDue is 24 h out for daily', async () => {
    const now = new Date(2026, 10, 10, 12, 0, 0)
    const { scheduler } = schedulerWith({
      settings: settingsServiceFor('daily'),
      now: () => now
    })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))

    expect(scheduler.nextDue()?.getTime()).toBe(now.getTime() + 24 * 60 * 60 * 1_000)
  })

  it('arms a timer whose nextDue is 7 days out for weekly', async () => {
    const now = new Date(2026, 10, 10, 12, 0, 0)
    const { scheduler } = schedulerWith({
      settings: settingsServiceFor('weekly'),
      now: () => now
    })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))

    expect(scheduler.nextDue()?.getTime()).toBe(now.getTime() + 7 * 24 * 60 * 60 * 1_000)
  })

  it('clears nextDue when stopped', async () => {
    const { scheduler } = schedulerWith({
      settings: settingsServiceFor('daily')
    })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))
    expect(scheduler.nextDue()).not.toBeNull()
    scheduler.stop()
    expect(scheduler.nextDue()).toBeNull()
  })

  it('re-arms on reconfigure after a failure-like state', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const settings = settingsServiceFor('daily')
    const { scheduler } = schedulerWith({ settings })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)

    // Simulate a settings change while a timer is pending: reconfigure re-arms.
    settings.get.mockResolvedValueOnce({
      storage: { autoBackup: 'weekly', keepBackups: 5, backupDir: null, cacheLimitMb: 500 }
    } as never)
    await scheduler.reconfigure()
    await new Promise((resolve) => setImmediate(resolve))
    expect(setTimeoutSpy).toHaveBeenCalledTimes(2)
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), 7 * 24 * 60 * 60 * 1_000)
    setTimeoutSpy.mockRestore()
  })
})

describe('createBackupScheduler status', () => {
  it('reports disabled when off', () => {
    const { scheduler } = schedulerWith({ settings: settingsServiceFor('off') })
    scheduler.start()
    const st = scheduler.status(null)
    expect(st.enabled).toBe(false)
    expect(st.nextDue).toBeNull()
    expect(st.lastAutomatic).toBeNull()
  })

  it('reports next due when daily', async () => {
    const now = new Date(2026, 10, 10, 12, 0, 0)
    const { scheduler } = schedulerWith({
      settings: settingsServiceFor('daily'),
      now: () => now
    })
    scheduler.start()
    await new Promise((resolve) => setImmediate(resolve))
    const st = scheduler.status(null)
    expect(st.enabled).toBe(true)
    expect(st.intervalMs).toBe(24 * 60 * 60 * 1_000)
    expect(st.nextDue?.getTime()).toBe(now.getTime() + 24 * 60 * 60 * 1_000)
  })
})
