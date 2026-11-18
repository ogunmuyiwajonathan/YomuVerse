/**
 * File hashing for import deduplication (FR-NOV-03).
 *
 * Computes a SHA-256 digest of a file's bytes so the same novel is never imported twice.
 * Reading is streamed so large files don't load entirely into memory.
 */

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

/** Compute the SHA-256 hex digest of a file. */
export async function fileHash(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk: Buffer) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}
