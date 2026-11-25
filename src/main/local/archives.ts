/**
 * FR-DL-05: Suwayomi has no local source (checked on engine v2.4.2366: no `local` type, query or
 * mutation, and `/api/v1/local` answers 404), so the SRS fallback applies and the app reads
 * dropped comic archives itself. A `.cbz` is a zip of page images; this module turns one into a
 * folder under `<dataDir>/local-archives/<id>/` and reports the page names in reading order.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'

import JSZip from 'jszip'

/** The image types a Chromium `<img>` can paint without a converter. */
const PAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'])

/** FR-DL-05: refuse absurd archives rather than let a drop exhaust the disk. */
export const LOCAL_ARCHIVE_MAX_BYTES = 512 * 1024 * 1024

const ARCHIVE_DIR = 'local-archives'
const META_FILE = 'archive.json'

export interface LocalArchive {
  readonly id: string
  readonly name: string
  readonly pages: readonly string[]
}

/** Where unpacked archives live; the protocol handler serves pages from here. */
export function archiveRoot(dataDir: string): string {
  return join(dataDir, ARCHIVE_DIR)
}

/** Page names sort naturally, so "2.jpg" comes before "10.jpg". */
function isPageEntry(name: string): boolean {
  if (name.startsWith('__MACOSX/')) return false
  if (name.endsWith('/')) return false
  return PAGE_EXTENSIONS.has(extname(name).toLowerCase())
}

function archiveId(bytes: Uint8Array): string {
  return createHash('sha1').update(bytes).digest('hex').slice(0, 16)
}

function pageFile(index: number, entryName: string): string {
  return `${String(index + 1).padStart(4, '0')}${extname(entryName).toLowerCase()}`
}

/**
 * Unpack dropped bytes. `name` is the title to show in the reader (the file's base name without
 * its extension); the id is a hash of the bytes, so dropping the same file twice reuses one
 * folder instead of growing the disk.
 */
export async function openArchiveBytes(
  dataDir: string,
  name: string,
  bytes: Uint8Array
): Promise<LocalArchive> {
  if (bytes.byteLength > LOCAL_ARCHIVE_MAX_BYTES) {
    throw new Error('This archive is larger than 512 MB; unzip it and read the images from disk.')
  }
  const zip = await JSZip.loadAsync(bytes)
  const entries = Object.values(zip.files)
    .filter((entry) => !entry.dir && isPageEntry(entry.name))
    .sort((a, b) =>
      basename(a.name).localeCompare(basename(b.name), undefined, {
        numeric: true,
        sensitivity: 'base'
      })
    )
  if (entries.length === 0) {
    throw new Error('This archive has no page images (.jpg, .png, .webp, .gif or .avif).')
  }

  const id = archiveId(bytes)
  const dir = join(archiveRoot(dataDir), id)
  const title = (name.split(/[\\/]/).pop() ?? name).replace(/\.(cbz|zip)$/i, '').trim() || 'Untitled archive'
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })

  const pages: string[] = []
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]
    const data = await entry.async('nodebuffer')
    const file = pageFile(index, entry.name)
    await writeFile(join(dir, file), data)
    pages.push(file)
  }
  await writeFile(join(dir, META_FILE), JSON.stringify({ name: title }), 'utf8')
  return { id, name: title, pages }
}

/** Open a `.cbz`/`.zip` by path. The extension is checked before the bytes are read. */
export async function openArchiveFile(dataDir: string, filePath: string): Promise<LocalArchive> {
  const extension = extname(filePath).toLowerCase()
  if (extension !== '.cbz' && extension !== '.zip') {
    throw new Error('Drop a .cbz or .zip of page images to read it here.')
  }
  const info = await stat(filePath)
  if (info.size > LOCAL_ARCHIVE_MAX_BYTES) {
    throw new Error('This archive is larger than 512 MB; unzip it and read the images from disk.')
  }
  const bytes = await readFile(filePath)
  const name = basename(filePath, extname(filePath))
  return openArchiveBytes(dataDir, name, bytes)
}

/**
 * Re-open an archive already unpacked in this data folder. Used when the reader route is reloaded
 * or visited directly, where the drop's navigation state is gone.
 */
export async function readArchiveInfo(dataDir: string, id: string): Promise<LocalArchive> {
  if (!/^[a-f0-9]{16}$/.test(id)) {
    throw new Error('That archive id is not one of ours.')
  }
  const dir = join(archiveRoot(dataDir), id)
  const names = await readdir(dir).catch(() => {
    throw new Error('That archive is not unpacked any more. Drop the file again to read it.')
  })
  const pages = names.filter((name) => isPageEntry(name)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  if (pages.length === 0) {
    throw new Error('That archive is not unpacked any more. Drop the file again to read it.')
  }
  let name = id
  try {
    const meta = JSON.parse(await readFile(join(dir, META_FILE), 'utf8')) as { name?: unknown }
    if (typeof meta.name === 'string' && meta.name.length > 0) name = meta.name
  } catch {
    // A folder from an interrupted unpack still reads; only its title is generic.
  }
  return { id, name, pages }
}
