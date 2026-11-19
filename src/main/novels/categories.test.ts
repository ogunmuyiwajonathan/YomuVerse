/**
 * Novel category service tests (batch c): rename, delete with undo, restore.
 *
 * Real SQLite in :memory:, no Electron, no real Data folder touched.
 * Fixtures are synthetic only — no real books or categories in the repo.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { runMigrations } from '../db/migrations.js'
import { createNovelService } from './service'
import type { NovelCategory } from '@shared/novel'

let dir: string
let db: Database.Database
let service: ReturnType<typeof createNovelService>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yv-cat-'))
  db = new Database(':memory:')
  runMigrations(db)
  service = createNovelService({ db, novelsDir: dir })
})

afterEach(async () => {
  db.close()
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

function addNovel(title: string, categoryIds = ''): number {
  const result = service.createNovel({
    source: 'local',
    title,
    author: null,
    thumbnail: null,
    status: 'UNKNOWN',
    categoryIds,
    addedAt: Date.now(),
    updatedAt: Date.now()
  })
  if (!result.ok) throw new Error(result.error.message)
  return result.data.id
}

function createCategory(name: string, color: string | null): NovelCategory {
  const result = service.createCategory(name, color)
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

describe('renameCategory', () => {
  it('renames a category', () => {
    const category = createCategory('Fiction', '#ff0000')

    const renamed = service.renameCategory(category.id, 'Science Fiction')
    if (!renamed.ok) throw new Error(renamed.error.message)
    expect(renamed.data.name).toBe('Science Fiction')
    expect(renamed.data.color).toBe('#ff0000')

    const listed = service.listCategories()
    expect(listed.map((c: NovelCategory) => c.name)).toEqual(['Science Fiction'])
  })

  it('rejects an empty name', () => {
    const category = createCategory('Fiction', null)

    const renamed = service.renameCategory(category.id, '   ')
    expect(renamed.ok).toBe(false)
    if (!renamed.ok) expect(renamed.error.message).toContain('empty')
    // Unchanged.
    expect(service.listCategories().map((c: NovelCategory) => c.name)).toEqual(['Fiction'])
  })

  it('rejects a duplicate name (case-insensitive)', () => {
    createCategory('Fiction', null)
    const second = createCategory('Nonfiction', null)

    const renamed = service.renameCategory(second.id, 'FICTION')
    expect(renamed.ok).toBe(false)
    if (!renamed.ok) expect(renamed.error.message).toContain('already exists')
    expect(service.listCategories().map((c: NovelCategory) => c.name)).toEqual([
      'Fiction',
      'Nonfiction'
    ])
  })

  it('returns not_found for a missing id', () => {
    const renamed = service.renameCategory(99999, 'Whatever')
    expect(renamed.ok).toBe(false)
    if (!renamed.ok) expect(renamed.error.message).toContain('no longer exists')
  })
})

describe('deleteCategory', () => {
  it('deletes an unused category', () => {
    const category = createCategory('Fiction', null)

    const deleted = service.deleteCategory(category.id)
    if (!deleted.ok) throw new Error(deleted.error.message)
    expect(deleted.data.name).toBe('Fiction')
    expect(deleted.data.removedFromNovels).toEqual([])
    expect(service.listCategories()).toHaveLength(0)
  })

  it('clears the shelf assignment from novels that had it, never deletes a novel', () => {
    const category = createCategory('Fiction', null)
    const novelId = addNovel('My Novel', String(category.id))

    const deleted = service.deleteCategory(category.id)
    if (!deleted.ok) throw new Error(deleted.error.message)
    expect(deleted.data.removedFromNovels).toEqual([
      { novelId, oldCategoryIds: String(category.id) }
    ])

    // Category gone, novel still there with empty categoryIds.
    expect(service.listCategories()).toHaveLength(0)
    const novel = service.getNovel(novelId)
    expect(novel).toBeDefined()
    expect(novel!.categoryIds).toBe('')
  })

  it('keeps other category assignments when deleting one of several', () => {
    const fiction = createCategory('Fiction', null).id
    const scifi = createCategory('Sci-Fi', null).id

    const novelId = addNovel('My Novel', `${fiction},${scifi}`)

    const deleted = service.deleteCategory(fiction)
    if (!deleted.ok) throw new Error(deleted.error.message)

    const novel = service.getNovel(novelId)
    expect(novel!.categoryIds).toBe(String(scifi))
    expect(service.listCategories().map((c: NovelCategory) => c.id)).toEqual([scifi])
  })

  it('returns not_found for a missing id', () => {
    const deleted = service.deleteCategory(99999)
    expect(deleted.ok).toBe(false)
    if (!deleted.ok) expect(deleted.error.message).toContain('no longer exists')
  })
})

describe('restoreCategory', () => {
  it('restores a deleted category and its shelf assignments', () => {
    const category = createCategory('Fiction', '#ff0000')
    const novelId = addNovel('My Novel', String(category.id))

    const deleted = service.deleteCategory(category.id)
    if (!deleted.ok) throw new Error(deleted.error.message)

    const restored = service.restoreCategory({
      id: category.id,
      name: 'Fiction',
      color: '#ff0000',
      removedFromNovels: deleted.data.removedFromNovels
    })
    expect(restored.ok).toBe(true)
    if (!restored.ok) throw new Error(restored.error.message)

    const listed = service.listCategories()
    expect(listed.map((c: NovelCategory) => c.id)).toContain(category.id)
    const novel = service.getNovel(novelId)
    expect(novel!.categoryIds).toBe(String(category.id))
  })
})
