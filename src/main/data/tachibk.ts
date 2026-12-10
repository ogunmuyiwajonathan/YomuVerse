import { gunzipSync } from 'node:zlib'

/**
 * FR-DATA-15: a read-only preview of a Mihon / Tachiyomi / engine `.tachibk` backup.
 *
 * The file is gzipped protobuf. This module walks only the fields the preview needs, so it can
 * never write anything and never depends on the engine being up:
 *
 *   Backup  { repeated Manga manga = 1; repeated Category categories = 2; … }
 *   Manga   { int64 source = 1; string url = 2; string title = 3; … }
 *
 * The field numbers were verified against a real engine backup (5 titles, 2 categories, the
 * source id read as a varint and the title as a UTF-8 string). Everything else in the file is
 * skipped by wire type, which is also what makes the walk forward-compatible: an unknown field
 * is stepped over, never guessed at.
 */

export interface TachibkSummary {
  readonly titles: number
  readonly categories: number
  /** Distinct engine source ids the backup's titles belong to, as decimal strings. */
  readonly sourceIds: readonly string[]
}

interface Field {
  readonly field: number
  readonly wire: number
  readonly value?: bigint
  readonly bytes?: Buffer
}

function readVarint(bytes: Buffer, start: number): [bigint, number] {
  let result = 0n
  let shift = 0n
  let position = start
  for (;;) {
    const byte = bytes[position]
    if (byte === undefined) throw new Error('truncated backup')
    position += 1
    result |= BigInt(byte & 0x7f) << shift
    if ((byte & 0x80) === 0) return [result, position]
    shift += 7n
  }
}

function walk(bytes: Buffer): Field[] {
  const fields: Field[] = []
  let position = 0
  while (position < bytes.length) {
    let tag: bigint
    ;[tag, position] = readVarint(bytes, position)
    const field = Number(tag >> 3n)
    const wire = Number(tag & 7n)
    if (wire === 0) {
      let value: bigint
      ;[value, position] = readVarint(bytes, position)
      fields.push({ field, wire, value })
    } else if (wire === 2) {
      let length: bigint
      ;[length, position] = readVarint(bytes, position)
      const end = position + Number(length)
      if (end > bytes.length) throw new Error('truncated backup')
      fields.push({ field, wire, bytes: bytes.subarray(position, end) })
      position = end
    } else if (wire === 5) {
      position += 4
    } else if (wire === 1) {
      position += 8
    } else {
      throw new Error(`unsupported protobuf wire type ${wire}`)
    }
  }
  return fields
}

export function summarizeTachibk(file: Buffer): TachibkSummary {
  let raw: Buffer
  try {
    raw = gunzipSync(file)
  } catch {
    throw new Error('not a gzipped backup file')
  }

  const sources: bigint[] = []
  let titles = 0
  let categories = 0
  for (const entry of walk(raw)) {
    if (entry.field === 1 && entry.bytes !== undefined) {
      titles += 1
      const source = walk(entry.bytes).find((inner) => inner.field === 1 && inner.wire === 0)
      if (source?.value !== undefined) sources.push(source.value)
    } else if (entry.field === 2) {
      categories += 1
    }
  }

  return {
    titles,
    categories,
    sourceIds: [...new Set(sources.map((value) => value.toString()))]
  }
}
