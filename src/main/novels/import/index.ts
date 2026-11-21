/**
 * Novel import orchestrator (FR-NOV-03).
 *
 * Entry points: file pick, drag-and-drop, multi-select, Import folder.
 * Formats: EPUB (priority), TXT, MD, HTML, DOCX. PDF is Stage B.
 *
 * Flow per file:
 *   1. Read file bytes, compute SHA-256 hash.
 *   2. Copy original to <Data>/novels/imports/<novelId>/original.<ext>.
 *   3. Parse (EPUB / TXT / MD / HTML / DOCX).
 *   4. Write chapters to disk, create novels + novel_chapters rows.
 *   5. Report progress per file.
 */

import { copyFile, mkdir } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileHash } from './hash'
import { parseEpub } from './epub'
import { parseTextFile } from './text'
import { parseHtmlFile, parseDocxFile } from './html'
import type { NovelService } from '../service'

/** Progress event reported to the renderer during import. */
export interface ImportProgressEvent {
  readonly kind: 'started' | 'file-started' | 'file-progress' | 'file-done' | 'done' | 'error'
  readonly file?: string
  readonly fileName?: string
  readonly index?: number
  readonly total?: number
  readonly message?: string
  readonly chapters?: number
}

/** Result of importing one file. */
interface ImportFileResult {
  readonly novelId: number
  readonly title: string
  readonly chapters: number
  readonly wasDuplicate: boolean
}

type ProgressCallback = (event: ImportProgressEvent) => void

/** Supported import extensions. */
const SUPPORTED_EXTENSIONS = new Set([
  '.epub',
  '.txt',
  '.md',
  '.markdown',
  '.html',
  '.htm',
  '.docx'
])

/** Import one file with a pre-configured NovelService. */
export async function importNovelFile(
  filePath: string,
  service: NovelService,
  progress: ProgressCallback
): Promise<ImportFileResult> {
  const fileName = filePath.split(/[\\/]/).pop() ?? 'Untitled'
  const ext = extname(fileName).toLowerCase()

  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file type: ${ext}`)
  }

  progress({ kind: 'file-started', file: filePath, fileName, message: 'Reading file…' })

  // 1. Compute hash for dedupe.
  const hash = await fileHash(filePath)
  progress({ kind: 'file-progress', file: filePath, fileName, message: 'Checking for duplicates…' })

  // 1b. Same bytes already in the library (NOVEL.md open question 5): skip parse/copy
  //     entirely and report the existing row so the UI can say "already in your library".
  const existing = service.findBySourceHash(hash)
  if (existing) {
    const existingChapters = service.listChapters(existing.id).length
    progress({
      kind: 'file-done',
      file: filePath,
      fileName,
      chapters: existingChapters,
      message: 'Already in your library'
    })
    return {
      novelId: existing.id,
      title: existing.title,
      chapters: existingChapters,
      wasDuplicate: true
    }
  }

  // 2. Copy original to storage folder (the imports/ subdirectory must exist first).
  const now = Date.now()
  const storageFileName = `${hash}${ext}`
  const storagePath = join(service.novelsDir, 'imports', storageFileName)
  await mkdir(join(service.novelsDir, 'imports'), { recursive: true })
  await copyFile(filePath, storagePath)

  // 3. Parse based on extension.
  progress({ kind: 'file-progress', file: filePath, fileName, message: 'Parsing…' })

  let parsed: {
    title: string
    author: string | null
    description: string | null
    language: string | null
    cover: string | null
    chapters: { number: number; title: string | null; html: string; textContent: string }[]
  }

  if (ext === '.epub') {
    const epub = await parseEpub(filePath)
    parsed = {
      title: epub.title,
      author: epub.author,
      description: epub.description,
      language: epub.language,
      cover: epub.cover,
      chapters: epub.chapters.map((c) => ({
        number: c.number,
        title: c.title,
        html: c.html,
        textContent: c.textContent
      }))
    }
  } else if (ext === '.docx') {
    const docx = await parseDocxFile(filePath)
    parsed = {
      title: docx.title,
      author: docx.author,
      description: docx.description,
      language: docx.language,
      cover: docx.cover,
      chapters: docx.chapters
    }
  } else if (ext === '.html' || ext === '.htm') {
    const html = await parseHtmlFile(filePath)
    parsed = {
      title: html.title,
      author: html.author,
      description: html.description,
      language: html.language,
      cover: html.cover,
      chapters: html.chapters
    }
  } else {
    const text = await parseTextFile(filePath)
    parsed = {
      title: text.title,
      author: text.author,
      description: text.description,
      language: text.language,
      cover: text.cover,
      chapters: text.chapters
    }
  }

  // 4. Create the novel row.
  const addedAt = now
  const updatedAt = now
  const createResult = await service.createNovel({
    source: 'local',
    title: parsed.title,
    author: parsed.author,
    thumbnail: parsed.cover ?? null,
    status: 'UNKNOWN',
    categoryIds: '',
    sourceHash: hash,
    addedAt,
    updatedAt
  })

  if (!createResult.ok) {
    throw new Error(createResult.error.message || 'Failed to create novel')
  }

  const novelId = createResult.data.id

  // 5. Write chapters to disk and create chapter rows.
  const chapterDir = join(service.novelsDir, 'imports', String(novelId))
  await mkdir(chapterDir, { recursive: true })

  for (const chapter of parsed.chapters) {
    const safeTitle = (chapter.title ?? `Chapter ${chapter.number}`).replace(/[^a-z0-9]+/gi, '-').slice(0, 60)
    const fileName = `${String(chapter.number).padStart(4, '0')}-${safeTitle}.html`
    const filePath = join(chapterDir, fileName)
    const { writeFile } = await import('node:fs/promises')
    await writeFile(filePath, chapter.html, 'utf8')

    await service.createChapter(novelId, {
      number: chapter.number,
      title: chapter.title,
      path: filePath,
      wordCount: chapter.textContent.split(/\s+/).filter(Boolean).length,
      updatedAt
    })
  }

  progress({ kind: 'file-done', file: filePath, fileName, chapters: parsed.chapters.length, message: 'Imported' })

  return {
    novelId,
    title: parsed.title,
    chapters: parsed.chapters.length,
    wasDuplicate: false
  }
}

/** Import multiple files, reporting progress for each. */
export async function importNovelFiles(
  filePaths: string[],
  service: NovelService,
  progress: ProgressCallback
): Promise<ImportFileResult[]> {
  progress({ kind: 'started', total: filePaths.length, message: `Importing ${filePaths.length} file(s)…` })

  const results: ImportFileResult[] = []
  for (let i = 0; i < filePaths.length; i += 1) {
    try {
      const result = await importNovelFile(filePaths[i], service, (event) =>
        progress({ ...event, index: i + 1, total: filePaths.length })
      )
      results.push(result)
    } catch (error) {
      progress({
        kind: 'error',
        file: filePaths[i],
        fileName: filePaths[i].split(/[\\/]/).pop(),
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }

  progress({ kind: 'done', message: `Import complete: ${results.length} of ${filePaths.length} file(s)` })
  return results
}

/** Scan a folder recursively for importable files. */
export async function scanFolder(folderPath: string): Promise<string[]> {
  const files: string[] = []
  const { readdir } = await import('node:fs/promises')
  const entries = await readdir(folderPath, { withFileTypes: true })

  for (const entry of entries) {
    const fullPath = join(folderPath, entry.name)
    if (entry.isDirectory()) {
      const nested = await scanFolder(fullPath)
      files.push(...nested)
    } else if (entry.isFile()) {
      const ext = extname(entry.name).toLowerCase()
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        files.push(fullPath)
      }
    }
  }

  return files.sort()
}
