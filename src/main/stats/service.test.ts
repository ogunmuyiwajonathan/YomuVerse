import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { openDatabase } from '@main/db'
import { CHAPTER_OPENED, CHAPTER_READ, createStatsService } from './service'

let dir: string | null = null

afterEach(async () => {
  if (dir !== null) await rm(dir, { recursive: true, force: true })
  dir = null
})

async function service() {
  dir = await mkdtemp(join(tmpdir(), 'yomu-stats-'))
  const db = await openDatabase(dir, { backup: false })
  return { db, stats: createStatsService(db) }
}

describe('stats service', () => {
  it('writes a reader event with its manga and chapter keys', async () => {
    const { db, stats } = await service()
    stats.recordEvent({
      type: CHAPTER_OPENED,
      mangaKey: 'source:1',
      chapterKey: 'source:1:7',
      pageIndex: 1
    })
    stats.recordEvent({ type: CHAPTER_READ, mangaKey: 'source:1', chapterKey: 'source:1:7' })
    const rows = db.prepare('SELECT type, manga_key, chapter_key, page_index FROM events ORDER BY ts').all()
    expect(rows).toEqual([
      { type: 'chapter_opened', manga_key: 'source:1', chapter_key: 'source:1:7', page_index: 1 },
      { type: 'chapter_read', manga_key: 'source:1', chapter_key: 'source:1:7', page_index: null }
    ])
    db.close()
  })

  it('adds seconds to the same local day, never replacing earlier time', async () => {
    const { db, stats } = await service()
    stats.addReadingTime({ day: '2026-11-23', mangaKey: 'source:1', seconds: 7 })
    stats.addReadingTime({ day: '2026-11-23', mangaKey: 'source:1', seconds: 5 })
    stats.addReadingTime({ day: '2026-11-24', mangaKey: 'source:1', seconds: 3 })
    stats.addReadingTime({ day: '2026-11-23', mangaKey: 'source:1', seconds: 0 })
    expect(
      db.prepare('SELECT day, seconds FROM reading_time ORDER BY day').all()
    ).toEqual([
      { day: '2026-11-23', seconds: 12 },
      { day: '2026-11-24', seconds: 3 }
    ])
    db.close()
  })
})
