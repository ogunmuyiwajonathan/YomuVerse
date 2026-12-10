import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

import { summarizeTachibk } from './tachibk'

function varint(value: bigint): Buffer {
  const bytes: number[] = []
  let rest = value
  while (rest >= 0x80n) {
    bytes.push(Number((rest & 0x7fn) | 0x80n))
    rest >>= 7n
  }
  bytes.push(Number(rest))
  return Buffer.from(bytes)
}

function intField(field: number, value: bigint): Buffer {
  return Buffer.concat([varint(BigInt(field) << 3n), varint(value)])
}

function bytesField(field: number, payload: Buffer): Buffer {
  return Buffer.concat([varint((BigInt(field) << 3n) | 2n), varint(BigInt(payload.length)), payload])
}

function stringField(field: number, text: string): Buffer {
  return bytesField(field, Buffer.from(text, 'utf8'))
}

describe('summarizeTachibk (FR-DATA-15)', () => {
  it('counts titles and categories and collects distinct source ids', () => {
    const manga = (source: bigint, title: string) =>
      Buffer.concat([intField(1, source), stringField(3, title)])
    const backup = gzipSync(
      Buffer.concat([
        bytesField(1, manga(42n, 'First')),
        bytesField(1, manga(7n, 'Second')),
        bytesField(1, manga(42n, 'Third on the same source')),
        bytesField(2, Buffer.from('category one')),
        bytesField(2, Buffer.from('category two')),
        intField(101, 1n)
      ])
    )

    expect(summarizeTachibk(backup)).toEqual({
      titles: 3,
      categories: 2,
      sourceIds: ['42', '7']
    })
  })

  it('steps over unknown fields instead of guessing at them', () => {
    const manga = Buffer.concat([intField(1, 5n), stringField(3, 'Known'), stringField(99, 'future')])
    const backup = gzipSync(
      Buffer.concat([bytesField(1, manga), bytesField(9001, Buffer.from('later')), intField(101, 3n)])
    )
    expect(summarizeTachibk(backup)).toEqual({ titles: 1, categories: 0, sourceIds: ['5'] })
  })

  it('rejects a file that is not a gzipped backup', () => {
    expect(() => summarizeTachibk(Buffer.from('plain text'))).toThrow('not a gzipped backup file')
  })
})
