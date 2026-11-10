/**
 * The archive format behind FR-DATA-06/07: one `.zip` carrying the engine's backup,
 * `yomuverse.db` and `settings.json`.
 *
 * Why hand-rolled: `package.json` is owner-owned and never grows a dependency from this side,
 * and the payload is three files plus a manifest — the format is the smaller half of the
 * problem. Only what a backup needs exists here: single disk, no encryption, no zip64, methods
 * 0 (store) and 8 (deflate). An archive over 4 GB or 65535 entries is out of scope by design;
 * both are larger than any library this app will keep.
 *
 * Reads treat the buffer as untrusted: every name is checked against zip-slip before a caller
 * can write it anywhere, every payload's CRC-32 is verified, and a malformed structure throws
 * `ZipFormatError` instead of returning slices of unrelated bytes.
 */

import { deflateRawSync, inflateRawSync } from 'node:zlib'

export class ZipFormatError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ZipFormatError'
  }
}

export interface ZipEntry {
  readonly name: string
  readonly data: Buffer
}

const LOCAL_SIG = 0x04034b50
const CENTRAL_SIG = 0x02014b50
const EOCD_SIG = 0x06054b50
const METHOD_STORE = 0
const METHOD_DEFLATE = 8
const UTF8_FLAG = 0x0800

/**
 * CRC-32 (IEEE) as a computed table — `node:zlib` only gained a `crc32` export in newer
 * Node typings than this project pins, and the table is ten lines.
 */
const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** MS-DOS date/time, the only timestamps a ZIP entry has. Clamped to the 1980–2107 range. */
function dosDateTime(now: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, now.getFullYear()))
  const time =
    (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)
  const date = ((year - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  return { time: time & 0xffff, date: date & 0xffff }
}

/**
 * A name that may never be written to disk by a restore: no drive letters, no absolute paths,
 * no backslashes (ZIP mandates `/`), no `..` segment. Directory entries are not written by
 * this module at all, so an empty segment is rejected too.
 */
export function assertSafeEntryName(name: string): void {
  if (name === '') throw new ZipFormatError('entry name is empty')
  if (name.includes('\\') || name.startsWith('/') || /^[a-zA-Z]:/.test(name)) {
    throw new ZipFormatError(`entry name is not relative: ${name}`)
  }
  for (const segment of name.split('/')) {
    if (segment === '..' || segment === '') {
      throw new ZipFormatError(`entry name escapes the archive root: ${name}`)
    }
  }
}

/**
 * Build a ZIP in memory. Entries are deflated, except when deflate does not shrink them —
 * an already-compressed engine backup is stored as-is rather than burned through the CPU.
 *
 * Throws `ZipFormatError` on duplicate or unsafe names, or on more than 65535 entries.
 */
export function createZip(entries: readonly ZipEntry[], now: Date = new Date()): Buffer {
  if (entries.length > 0xffff) {
    throw new ZipFormatError(`too many entries: ${entries.length}`)
  }
  const { time, date } = dosDateTime(now)
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0
  const seen = new Set<string>()

  for (const entry of entries) {
    if (seen.has(entry.name)) throw new ZipFormatError(`duplicate entry: ${entry.name}`)
    seen.add(entry.name)
    assertSafeEntryName(entry.name)

    const raw = entry.data
    const crc = crc32(raw)
    let method: number = METHOD_DEFLATE
    let body: Buffer = deflateRawSync(raw, { level: 6 })
    if (body.length >= raw.length) {
      method = METHOD_STORE
      body = raw
    }

    const nameBytes = Buffer.from(entry.name, 'utf8')
    const flags = /^[\x20-\x7e]*$/.test(entry.name) ? 0 : UTF8_FLAG

    const local = Buffer.alloc(30)
    local.writeUInt32LE(LOCAL_SIG, 0)
    local.writeUInt16LE(20, 4) // version needed
    local.writeUInt16LE(flags, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    local.writeUInt16LE(0, 28) // extra length
    localParts.push(local, nameBytes, body)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(CENTRAL_SIG, 0)
    central.writeUInt16LE(20, 4) // version made by
    central.writeUInt16LE(20, 6) // version needed
    central.writeUInt16LE(flags, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(date, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt16LE(0, 30) // extra length
    central.writeUInt16LE(0, 32) // comment length
    central.writeUInt16LE(0, 34) // disk number
    central.writeUInt16LE(0, 36) // internal attributes
    central.writeUInt32LE(0, 38) // external attributes
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, nameBytes)

    offset += local.length + nameBytes.length + body.length
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(EOCD_SIG, 0)
  eocd.writeUInt16LE(0, 4) // this disk
  eocd.writeUInt16LE(0, 6) // disk with central directory
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralSize, 12)
  eocd.writeUInt32LE(offset, 16) // central directory offset
  eocd.writeUInt16LE(0, 20) // comment length

  return Buffer.concat([...localParts, ...centralParts, eocd])
}

/** Locate the end-of-central-directory record by scanning backwards from the tail. */
function findEocd(buffer: Buffer): number {
  const minimum = Math.max(0, buffer.length - 22 - 0xffff)
  for (let p = buffer.length - 22; p >= minimum; p--) {
    if (buffer.readUInt32LE(p) === EOCD_SIG) return p
  }
  throw new ZipFormatError('not a ZIP archive (no end-of-central-directory record)')
}

/**
 * Parse a ZIP into memory. Every entry's CRC-32 is verified against its inflated payload, so a
 * truncated or bit-rotted archive fails here rather than half-restore. Zip-slip names throw.
 */
export function readZip(buffer: Buffer): ZipEntry[] {
  const eocd = findEocd(buffer)
  const total = buffer.readUInt16LE(eocd + 10)
  const cdSize = buffer.readUInt32LE(eocd + 12)
  const cdOffset = buffer.readUInt32LE(eocd + 16)
  if (cdOffset + cdSize > buffer.length || cdOffset + 46 > buffer.length) {
    throw new ZipFormatError('central directory lies outside the archive')
  }

  const out: ZipEntry[] = []
  let p = cdOffset
  for (let i = 0; i < total; i++) {
    if (p + 46 > buffer.length || buffer.readUInt32LE(p) !== CENTRAL_SIG) {
      throw new ZipFormatError(`central directory entry ${i} is malformed`)
    }
    const method = buffer.readUInt16LE(p + 10)
    const expectedCrc = buffer.readUInt32LE(p + 16)
    const compSize = buffer.readUInt32LE(p + 20)
    const uncompSize = buffer.readUInt32LE(p + 24)
    const nameLen = buffer.readUInt16LE(p + 28)
    const extraLen = buffer.readUInt16LE(p + 30)
    const commentLen = buffer.readUInt16LE(p + 32)
    const localOffset = buffer.readUInt32LE(p + 42)
    const name = buffer.subarray(p + 46, p + 46 + nameLen).toString('utf8')

    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIG) {
      throw new ZipFormatError(`local header for ${name || `entry ${i}`} is missing`)
    }
    const localNameLen = buffer.readUInt16LE(localOffset + 26)
    const localExtraLen = buffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    if (dataStart + compSize > buffer.length) {
      throw new ZipFormatError(`payload for ${name} runs past the end of the archive`)
    }
    const body = buffer.subarray(dataStart, dataStart + compSize)

    let data: Buffer
    if (method === METHOD_STORE) {
      data = Buffer.from(body)
    } else if (method === METHOD_DEFLATE) {
      try {
        data = inflateRawSync(body)
      } catch (error) {
        throw new ZipFormatError(`payload for ${name} does not inflate`, { cause: error })
      }
    } else {
      throw new ZipFormatError(`unsupported compression method ${method} for ${name}`)
    }

    if (data.length !== uncompSize) {
      throw new ZipFormatError(`size mismatch for ${name}`)
    }
    if (crc32(data) !== expectedCrc) {
      throw new ZipFormatError(`checksum mismatch for ${name}`)
    }
    assertSafeEntryName(name)
    out.push({ name, data })

    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}
