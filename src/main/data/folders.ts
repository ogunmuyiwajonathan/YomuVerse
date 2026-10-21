/**
 * Folder checks for the first-launch wizard (FR-SETUP-02).
 *
 * The check must be a **real write**, not `fs.access`: on Windows an ACL can deny writes while
 * `access(W_OK)` still answers yes for an elevated-ish token. We create the folder, write a
 * uniquely named probe file, remove it, and only then report the folder usable.
 *
 * Free space comes from `statfs`, which is why this module needs Node 18+ (the app ships Node 22
 * inside Electron).
 */

import { randomUUID } from 'node:crypto'
import { mkdir, open, statfs, unlink } from 'node:fs/promises'
import { join } from 'node:path'

import type { FolderCheck } from '@shared/setup'

/** The effective Downloads folder: the saved choice, or the SRS default under the Data folder. */
export function resolveDownloadsDir(dataDir: string, configured: string | null): string {
  const trimmed = configured?.trim() ?? ''
  return trimmed === '' ? join(dataDir, 'downloads') : trimmed
}

async function driveSpace(path: string): Promise<{ freeBytes: number; totalBytes: number }> {
  try {
    const stats = await statfs(path)
    return {
      freeBytes: Number(stats.bavail) * Number(stats.bsize),
      totalBytes: Number(stats.blocks) * Number(stats.bsize)
    }
  } catch {
    // A folder we cannot stat is about to fail the write check anyway; report zero rather than
    // throwing and hiding the real reason.
    return { freeBytes: 0, totalBytes: 0 }
  }
}

export async function checkFolder(path: string): Promise<FolderCheck> {
  const target = path.trim()
  if (target === '') {
    return { path, ok: false, writable: false, freeBytes: 0, totalBytes: 0, message: 'Choose a folder first.' }
  }

  try {
    await mkdir(target, { recursive: true })
  } catch (error) {
    return {
      path: target,
      ok: false,
      writable: false,
      freeBytes: 0,
      totalBytes: 0,
      message: `The folder could not be created: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  const probe = join(target, `.yomu-write-test-${process.pid}-${randomUUID()}`)
  try {
    const handle = await open(probe, 'w')
    await handle.writeFile('YomuVerse write check')
    await handle.close()
    await unlink(probe)
  } catch (error) {
    return {
      path: target,
      ok: false,
      writable: false,
      ...(await driveSpace(target)),
      message: `This folder is not writable: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  const space = await driveSpace(target)
  return { path: target, ok: true, writable: true, ...space, message: null }
}
