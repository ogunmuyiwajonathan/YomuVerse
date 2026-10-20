import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ENGINE_SHA256, ENGINE_VERSION } from '@shared/config'

/**
 * Guard rails for the generated client (Stage 1a, item 3).
 *
 * The schema is generated from a *running* engine rather than hand-written, so these tests check
 * the two things that can silently rot:
 *
 *  1. the committed artifacts still describe the **pinned** engine (version + jar hash), and
 *  2. every root field the hand-written client in `client.ts` selects still exists.
 *
 * A deliberate engine bump makes this fail until `npm run engine:codegen` is re-run and the diff
 * reviewed - which is the point.
 */

const dir = join(__dirname, 'generated')

const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')) as {
  engineVersion: string
  sha256: string
  typeCount: number
  queryType: string | null
  mutationType: string | null
}

const sdl = readFileSync(join(dir, 'schema.graphql'), 'utf8')
const types = readFileSync(join(dir, 'types.ts'), 'utf8')

describe('generated engine schema', () => {
  it('was generated from the pinned engine version and jar', () => {
    expect(meta.engineVersion).toBe(ENGINE_VERSION)
    expect(meta.sha256).toBe(ENGINE_SHA256)
  })

  it('has a query and mutation root and a realistic type count', () => {
    expect(meta.queryType).toBe('Query')
    expect(meta.mutationType).toBe('Mutation')
    expect(meta.typeCount).toBeGreaterThan(200)
    expect(sdl).toContain('type Query {')
    expect(sdl).toContain('type Mutation {')
  })

  it('contains every root field the hand-written client uses', () => {
    const rootFields = [
      'aboutServer',
      'sources(',
      'fetchSourceManga(',
      'mangas(',
      'fetchMangaAndChapters(',
      'fetchChapterPages('
    ]
    for (const field of rootFields) {
      expect(sdl, `schema is missing ${field}`).toContain(field)
    }
  })

  it('exposes the key payload types the client depends on', () => {
    for (const name of ['AboutServerPayload', 'SourceNodeList', 'MangaNodeList', 'ChapterNodeList']) {
      expect(types).toContain(`export interface ${name} {`)
    }
  })

  it('never embeds a generation timestamp, so re-runs diff only on real change', () => {
    expect(sdl).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u)
    expect(types).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u)
  })
})
