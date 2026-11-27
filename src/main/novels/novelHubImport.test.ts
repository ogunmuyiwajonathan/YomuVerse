import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { NovelHubDetail } from '@shared/novel'
import {
  chapterHtmlPath,
  chaptersMapPath,
  importNovelByNovelId,
  materializeChapter,
  novelStatusFromDesc,
  NOVELHUB_SOURCE,
  novelHubIdFromPath,
  type NovelHubImportDeps
} from './novelHubImport'
import { chapterTextToHtml } from './novelHubHtml'

const ID = '1626278406411666880'
const detail: NovelHubDetail = {
  novelId: ID,
  title: 'Super Gene',
  author: 'Twelve-Winged Dark Seraphim',
  cover: { url: 'https://x/cover.jpg' },
  summary: 'A book',
  novelStatusDesc: 'Completed',
  lastUpdateTime: 1739427165
}
const chapters = [
  { seq: 1, chapterName: 'Chapter 1', fileUrl: 'https://x/1.txt', totalWords: 100, lastUpdateTime: 1739427165 },
  { seq: 2, chapterName: 'Chapter 2', fileUrl: 'https://x/2.txt', totalWords: 80, lastUpdateTime: 1739427200 }
]

let dir: string
let created: number
let replaced: number
let fetches: number
let deps: NovelHubImportDeps
let dbRuns: unknown[][]

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'novelhub-'))
  created = 0
  replaced = 0
  fetches = 0
  dbRuns = []
  deps = {
    novelsDir: dir,
    db: {
      prepare: () => ({
        run: (...args: unknown[]) => {
          dbRuns.push(args)
          return { changes: 1 }
        }
      })
    } as unknown as NovelHubImportDeps['db'],
    client: {
      detail: async () => detail,
      chapterList: async () => chapters,
      fetchCoverDataUrl: async () => 'data:image/jpeg;base64,AAAA',
      fetchChapterText: async () => { fetches++; return 'Hello <world>\n\nSecond para' }
    },
    service: {
      findBySourceHash: () => undefined,
      createNovel: (request) => {
        created++
        expect(request.thumbnail).toBe('data:image/jpeg;base64,AAAA')
        return { ok: true, data: { id: 7, title: request.title } }
      },
      replaceChapters: () => {
        replaced++
        return { ok: true, data: undefined }
      }
    }
  }
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('NovelHub import', () => {
  it('maps status and dedupes by the novelId + detail stamp hash', async () => {
    expect(novelHubIdFromPath(chapterHtmlPath('/data/novels', ID, 1))).toBe(ID)
    expect(novelHubIdFromPath('/data/other/1.html')).toBeNull()
    expect(novelStatusFromDesc('Completed')).toBe('COMPLETED')
    expect(novelStatusFromDesc('Ongoing')).toBe('ONGOING')
    expect(novelStatusFromDesc(null)).toBe('UNKNOWN')

    const first = await importNovelByNovelId(deps, ID)
    expect(first).toEqual({ ok: true, data: { novelId: 7, title: 'Super Gene', chapters: 2, duplicate: false } })
    expect(created).toBe(1)
    expect(replaced).toBe(1)
    expect(dbRuns.some((args) => args[0] === NOVELHUB_SOURCE)).toBe(true)

    const map = JSON.parse(await readFile(chaptersMapPath(deps.novelsDir, ID), 'utf8')) as Record<string, string>
    expect(map).toEqual({ 1: 'https://x/1.txt', 2: 'https://x/2.txt' })

    deps.service.findBySourceHash = () => ({ id: 7, title: 'Super Gene' })
    const second = await importNovelByNovelId(deps, ID)
    expect(second).toEqual({ ok: true, data: { novelId: 7, title: 'Super Gene', chapters: 2, duplicate: true } })
    expect(created).toBe(1)
  })

  it('rejects a non-numeric novelId without touching the network', async () => {
    const result = await importNovelByNovelId(deps, 'not-an-id')
    expect(result.ok).toBe(false)
    expect(created).toBe(0)
  })
})

describe('lazy chapter cache', () => {
  it('fetches once, stores safe HTML, then serves from disk', async () => {
    await importNovelByNovelId(deps, ID)
    const path = chapterHtmlPath(deps.novelsDir, ID, 1)
    const first = await materializeChapter(deps, ID, path)
    expect(first).toContain('<p>Hello &lt;world&gt;</p>')
    expect(fetches).toBe(1)
    const second = await materializeChapter(deps, ID, path)
    expect(second).toBe(first)
    expect(fetches).toBe(1)
  })

  it('refuses a path outside the novels folder', async () => {
    const result = await materializeChapter(deps, ID, join(tmpdir(), 'elsewhere.html'))
    expect(result).toBeNull()
    expect(fetches).toBe(0)
  })

  it('does nothing when there is no chapters.json mapping', async () => {
    const path = chapterHtmlPath(deps.novelsDir, ID, 10)
    expect(await materializeChapter(deps, ID, path)).toBeNull()
    expect(fetches).toBe(0)
    expect(chapterTextToHtml('x')).toContain('<p>x</p>')
  })
})
