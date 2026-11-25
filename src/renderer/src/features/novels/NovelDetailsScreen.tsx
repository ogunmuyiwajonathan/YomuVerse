/**
 * Novel Details (FR-NOV-04, Stage A).
 *
 * Cover, author/status line, Start/Continue into the reader, chapter list with
 * read/resume markers, and inline metadata editing (title/author/status/categories).
 * Categories can be renamed (validates empty/duplicate) and deleted (Undo toast
 * restores the category and its shelf assignments — no novel is ever deleted).
 * Back returns to the library.
 */

import { ArrowLeft, BookOpen, ImagePlus, Pencil, Check, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { NovelCover } from './NovelCover'
import { COVER_ACCEPT, canImportCover, checkCoverFile, fileToCoverDataUrl } from './coverImport'
import { toast } from '@/store/toasts'
import type {
  NovelCategory,
  NovelCategoryDeleteResult,
  NovelChapter,
  NovelEntry,
  NovelHistory,
  NovelResult,
  NovelStatus
} from '@shared/novel'

const STATUS_LABELS: Record<NovelStatus, string> = {
  UNKNOWN: 'Unknown',
  ONGOING: 'Ongoing',
  COMPLETED: 'Completed',
  LICENSED: 'Licensed',
  PUBLISHING_FINISHED: 'Finished',
  CANCELLED: 'Cancelled',
  ON_HIATUS: 'On hiatus'
}

export function NovelDetailsScreen() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const novelId = Number(id)

  const [novel, setNovel] = useState<NovelEntry | null>(null)
  const [chapters, setChapters] = useState<NovelChapter[]>([])
  const [history, setHistory] = useState<NovelHistory[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editAuthor, setEditAuthor] = useState('')
  const [editStatus, setEditStatus] = useState<NovelStatus>('UNKNOWN')
  const [categories, setCategories] = useState<NovelCategory[]>([])
  const [editCategoryIds, setEditCategoryIds] = useState('')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [deletePending, setDeletePending] = useState<{
    category: NovelCategory
    result: NovelResult<NovelCategoryDeleteResult>
  } | null>(null)
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [renameName, setRenameName] = useState('')
  const [coverBusy, setCoverBusy] = useState(false)
  const coverInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      if (!active || !Number.isInteger(novelId) || novelId <= 0) {
        if (active) setLoading(false)
        return
      }
      try {
        const [novelResult, chaptersResult, historyResult, categoriesResult] = await Promise.all([
          window.api.novelsGet(novelId),
          window.api.novelChapters(novelId),
          window.api.novelHistoryList(novelId),
          window.api.novelsCategories()
        ])
        if (!active) return
        if (novelResult.ok && novelResult.data) {
          setNovel(novelResult.data)
          setEditTitle(novelResult.data.title)
          setEditAuthor(novelResult.data.author ?? '')
          setEditStatus(novelResult.data.status)
          setEditCategoryIds(novelResult.data.categoryIds ?? '')
        }
        if (chaptersResult.ok) setChapters([...chaptersResult.data])
        if (historyResult.ok) setHistory([...historyResult.data])
        if (categoriesResult.ok) setCategories([...categoriesResult.data])
        if (!novelResult.ok) toast.error('That novel didn’t load', novelResult.error.message)
      } catch (error) {
        if (!active) return
        toast.error('That novel didn’t load', error instanceof Error ? error.message : String(error))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [novelId])

  const historyByChapter = new Map(history.map((h) => [h.chapterId, h]))
  const finished = new Set(history.filter((h) => h.finished).map((h) => h.chapterId))
  const assignedCategoryIds = new Set((novel?.categoryIds ?? '').split(',').filter(Boolean))
  const assignedCategories = categories.filter((c) => assignedCategoryIds.has(String(c.id)))

  // Continue = most recently opened unfinished chapter, else first unread, else chapter 1.
  const continueChapter = (() => {
    const unfinished = history.filter((h) => !h.finished)
    if (unfinished.length > 0) {
      const latest = unfinished.reduce((a, b) => (a.updatedAt > b.updatedAt ? a : b))
      const match = chapters.find((c) => c.id === latest.chapterId)
      if (match) return match
    }
    const firstUnread = chapters.find((c) => !finished.has(c.id))
    return firstUnread ?? chapters[0] ?? null
  })()

  const startLabel = (): string => {
    if (chapters.length === 0) return 'Start reading'
    if (finished.size >= chapters.length) return 'Read again'
    if (history.length === 0) return 'Start reading'
    return 'Continue reading'
  }

  const saveMetadata = async (): Promise<void> => {
    const result = await window.api.novelsMetadataEdit({
      id: novelId,
      title: editTitle,
      author: editAuthor.trim() === '' ? null : editAuthor,
      status: editStatus,
      categoryIds: editCategoryIds
    })
    if (!result.ok) {
      toast.error('Changes didn’t save', result.error.message)
      return
    }
    setNovel(result.data)
    setEditing(false)
    toast.success('Details saved')
  }

  /** A local novel with no embedded cover gets one from an image file the owner picks. */
  const importCover = async (file: File | undefined): Promise<void> => {
    if (file === undefined || novel === null || !canImportCover(novel)) return
    const problem = checkCoverFile(file)
    if (problem === 'not-an-image') {
      toast.error('That isn’t an image file')
      return
    }
    if (problem === 'too-large') {
      toast.error('That image is too large', 'Pick a file under 12 MB')
      return
    }
    setCoverBusy(true)
    try {
      const thumbnail = await fileToCoverDataUrl(file)
      const result = await window.api.novelsMetadataEdit({ id: novelId, thumbnail })
      if (!result.ok) {
        toast.error('Cover wasn’t saved', result.error.message)
        return
      }
      setNovel(result.data)
      toast.success('Cover added')
    } catch (error) {
      toast.error('Cover wasn’t read', error instanceof Error ? error.message : String(error))
    } finally {
      setCoverBusy(false)
    }
  }

  const toggleCategory = (categoryId: number): void => {
    setEditCategoryIds((prev) => {
      const ids = new Set(prev.split(',').filter(Boolean))
      const key = String(categoryId)
      if (ids.has(key)) ids.delete(key)
      else ids.add(key)
      return [...ids].join(',')
    })
  }

  const addCategory = async (): Promise<void> => {
    const name = newCategoryName.trim()
    if (name === '') return
    const result = await window.api.novelCategoryCreate({ name, color: null })
    if (!result.ok) {
      toast.error('Category wasn’t created', result.error.message)
      return
    }
    setCategories((prev) => [...prev, result.data].sort((a, b) => a.name.localeCompare(b.name)))
    setEditCategoryIds((prev) =>
      [...new Set([...prev.split(',').filter(Boolean), String(result.data.id)])].join(',')
    )
    setNewCategoryName('')
    toast.success(`Category “${result.data.name}” added`)
  }

  const deleteCategory = async (category: NovelCategory): Promise<void> => {
    const result = await window.api.novelCategoryDelete({ id: category.id })
    if (!result.ok) {
      toast.error("Category wasn't removed", result.error.message)
      return
    }
    setEditCategoryIds((prev) =>
      prev.split(',').filter(Boolean).filter((id) => id !== String(category.id)).join(',')
    )
    setCategories((prev) => prev.filter((c) => c.id !== category.id))
    setDeletePending({ category, result })
    toast.info(`Removed “${category.name}”`, undefined, {
      label: 'Undo',
      run: () => void restorePendingCategory()
    })
    const timer = window.setTimeout(() => {
      setDeletePending(null)
      if (deletePendingRef.current === timer) deletePendingRef.current = null
    }, 5000)
    deletePendingRef.current = timer
  }

  const restorePendingCategory = async (): Promise<void> => {
    if (!deletePending) return
    if (!deletePending.result.ok) {
      toast.error("Category wasn't restored", deletePending.result.error.message)
      return
    }
    const result = await window.api.novelCategoryRestore({
      id: deletePending.category.id,
      name: deletePending.category.name,
      color: deletePending.category.color,
      removedFromNovels: deletePending.result.data.removedFromNovels
    })
    if (!result.ok) {
      toast.error("Category wasn't restored", result.error.message)
      return
    }
    setCategories((prev) => [...prev, deletePending.category].sort((a, b) => a.name.localeCompare(b.name)))
    setEditCategoryIds((prev) =>
      [...new Set([...prev.split(',').filter(Boolean), String(deletePending.category.id)])].join(',')
    )
    setDeletePending(null)
    if (deletePendingRef.current) window.clearTimeout(deletePendingRef.current)
    deletePendingRef.current = null
    toast.success(`Category “${deletePending.category.name}” restored`)
  }

  const renameCategory = async (category: NovelCategory): Promise<void> => {
    const name = renameName.trim()
    if (name === '') {
      toast.error("Category name can't be empty")
      return
    }
    const result = await window.api.novelCategoryRename({ id: category.id, name })
    if (!result.ok) {
      toast.error('Category wasn’t renamed', result.error.message)
      return
    }
    setCategories((prev) =>
      prev.map((c) => (c.id === category.id ? { ...c, name } : c)).sort((a, b) => a.name.localeCompare(b.name))
    )
    setRenamingId(null)
    setRenameName('')
    toast.success(`Renamed to “${name}”`)
  }

  const deletePendingRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-text-subtle" data-testid="novel-details-loading">
        Loading…
      </div>
    )
  }

  if (!novel) {
    return (
      <div className="py-16">
        <EmptyState
          title="Novel not found"
          description="It may have been deleted."
          glyph={<BookOpen aria-hidden="true" className="size-7" />}
          action={
            <button
              type="button"
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
              onClick={() => navigate('/novels/library')}
            >
              Back to library
            </button>
          }
        />
      </div>
    )
  }

  return (
    <div className="pb-10" data-testid="novel-details">
      <button
        type="button"
        onClick={() => navigate('/novels/library')}
        className="hit-target mb-4 inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-3 py-1.5 text-sm text-text-muted transition-colors hover:bg-white/5 hover:text-text"
        data-testid="novel-details-back"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Library
      </button>

      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="w-40 shrink-0 pb-10">
          <NovelCover
            src={novel.thumbnail}
            title={novel.title}
            author={novel.author}
            className="aspect-[2/3] w-full rounded-card ring-1 ring-white/5"
          />
          {/* Only a local novel with no cover of its own may take an imported one: an embedded
              EPUB cover is the book's art and must not be replaceable here. */}
          {canImportCover(novel) ? (
            <div className="mt-2">
              <input
                ref={coverInputRef}
                type="file"
                accept={COVER_ACCEPT}
                className="hidden"
                data-testid="novel-cover-input"
                onChange={(event) => {
                  void importCover(event.target.files?.[0])
                  event.target.value = ''
                }}
              />
              <button
                type="button"
                disabled={coverBusy}
                onClick={() => coverInputRef.current?.click()}
                data-testid="novel-cover-import"
                className="hit-target flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-pill border border-border px-2 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-wait disabled:opacity-60"
              >
                <ImagePlus aria-hidden="true" className="size-3.5" />
                {coverBusy ? 'Reading image…' : 'Add cover image'}
              </button>
            </div>
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="flex flex-col gap-3 rounded-card bg-surface-raised/60 p-4 ring-1 ring-white/5" data-testid="novel-edit-form">
              <label className="flex flex-col gap-1 text-xs text-text-subtle">
                Title
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="hit-target rounded-md bg-bg px-3 py-2 text-sm text-text ring-1 ring-white/10 focus:outline-none focus:ring-accent/60"
                  data-testid="novel-edit-title"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-text-subtle">
                Author
                <input
                  value={editAuthor}
                  onChange={(e) => setEditAuthor(e.target.value)}
                  placeholder="Unknown"
                  className="hit-target rounded-md bg-bg px-3 py-2 text-sm text-text ring-1 ring-white/10 focus:outline-none focus:ring-accent/60"
                  data-testid="novel-edit-author"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-text-subtle">
                Status
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as NovelStatus)}
                  className="hit-target rounded-md bg-bg px-3 py-2 text-sm text-text ring-1 ring-white/10 focus:outline-none focus:ring-accent/60"
                  data-testid="novel-edit-status"
                >
                  {(Object.keys(STATUS_LABELS) as NovelStatus[]).map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-col gap-1 text-xs text-text-subtle">
                <span>Categories</span>
                <div className="flex flex-wrap gap-1.5" data-testid="novel-edit-categories">
                  {categories.length === 0 && (
                    <span className="text-text-subtle">None yet — add one below.</span>
                  )}
                  {categories.map((category) => {
                    const selected = editCategoryIds.split(',').includes(String(category.id))
                    const isRenaming = renamingId === category.id
                    return (
                      <div
                        key={category.id}
                        className="flex items-center gap-1"
                      >
                        <button
                          type="button"
                          onClick={() => toggleCategory(category.id)}
                          aria-pressed={selected}
                          data-testid={`novel-edit-category-${category.id}`}
                          className={`hit-target cursor-pointer rounded-pill px-2.5 py-1 text-xs transition-colors ${
                            selected
                              ? 'bg-accent/70 font-semibold text-bg'
                              : 'bg-white/10 text-text-subtle hover:bg-white/15 hover:text-text'
                          }`}
                        >
                          {category.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(category.id)
                            setRenameName(category.name)
                          }}
                          aria-label={`Rename ${category.name}`}
                          className="hit-target cursor-pointer rounded p-1 text-text-muted hover:bg-white/5 hover:text-text"
                          data-testid={`novel-edit-category-rename-${category.id}`}
                        >
                          <Pencil aria-hidden="true" className="size-3.5" />
                        </button>
                        {isRenaming ? (
                          <>
                            <input
                              value={renameName}
                              onChange={(e) => setRenameName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  void renameCategory(category)
                                }
                              }}
                              className="hit-target rounded-md bg-bg px-2 py-1 text-xs text-text ring-1 ring-white/10 focus:outline-none focus:ring-accent/60"
                              data-testid={`novel-edit-category-rename-input-${category.id}`}
                            />
                            <button
                              type="button"
                              onClick={() => void renameCategory(category)}
                              className="hit-target cursor-pointer rounded-md py-1 px-2 text-xs ring-1 ring-white/10 transition-colors hover:bg-white/5 hover:text-text"
                              data-testid={`novel-edit-category-rename-done-${category.id}`}
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(null)
                                setRenameName('')
                              }}
                              className="hit-target cursor-pointer rounded p-1 text-text-muted hover:bg-white/5 hover:text-text"
                              data-testid={`novel-edit-category-rename-cancel-${category.id}`}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void deleteCategory(category)}
                            aria-label={`Delete ${category.name}`}
                            className="hit-target cursor-pointer rounded p-1 text-red-400 hover:bg-red-400/10 hover:text-red-400"
                            data-testid={`novel-edit-category-delete-${category.id}`}
                          >
                            <Trash2 aria-hidden="true" className="size-3.5" />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void addCategory()
                    }
                  }}
                  placeholder="New category name"
                  className="hit-target min-w-0 flex-1 rounded-md bg-bg px-3 py-2 text-sm text-text ring-1 ring-white/10 focus:outline-none focus:ring-accent/60"
                  data-testid="novel-edit-new-category"
                />
                <button
                  type="button"
                  onClick={() => void addCategory()}
                  className="hit-target cursor-pointer rounded-pill px-3 py-1.5 text-xs text-text-muted ring-1 ring-white/10 transition-colors hover:bg-white/5 hover:text-text"
                  data-testid="novel-edit-add-category"
                >
                  Add
                </button>
              </div>
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => void saveMetadata()}
                  className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
                  data-testid="novel-edit-save"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="hit-target cursor-pointer rounded-pill px-4 text-sm text-text-muted hover:text-text"
                  data-testid="novel-edit-cancel"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <h1 className="text-xl font-semibold leading-snug text-text" data-testid="novel-details-title">
                  {novel.title}
                </h1>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="hit-target inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs text-text-muted ring-1 ring-white/10 transition-colors hover:bg-white/5 hover:text-text"
                  data-testid="novel-edit-button"
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                  Edit
                </button>
              </div>
              <p className="mt-1.5 text-sm text-text-subtle" data-testid="novel-details-author">
                {novel.author ?? 'Unknown author'}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-accent/70 px-2 py-0.5 font-semibold text-bg">
                  {STATUS_LABELS[novel.status]}
                </span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-text-subtle">
                  {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
                </span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-text-subtle">
                  {novel.source === 'local' ? 'Imported' : novel.source}
                </span>
                {assignedCategories.map((category) => (
                  <span
                    key={category.id}
                    data-testid={`novel-details-category-${category.id}`}
                    className={`rounded-full px-2 py-0.5 ${
                      category.color ? 'text-bg' : 'bg-white/10 text-text-subtle'
                    }`}
                    style={category.color ? { backgroundColor: category.color } : undefined}
                  >
                    {category.name}
                  </span>
                ))}
              </div>
            </>
          )}

          <div className="mt-5 flex gap-2">
            <button
              type="button"
              disabled={continueChapter === null}
              onClick={() =>
                continueChapter && navigate(`/novels/read/${continueChapter.id}`)
              }
              className="hit-target btn-primary cursor-pointer rounded-pill px-5 text-sm font-semibold disabled:cursor-default disabled:opacity-50"
              data-testid="novel-start-button"
            >
              {startLabel()}
            </button>
          </div>
        </div>
      </div>

      <section aria-label="Chapters" className="mt-8">
        <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
          <h2 className="text-sm font-semibold text-text">Chapters</h2>
          <span className="text-xs text-text-subtle tabular-nums" data-testid="novel-chapter-count">
            {chapters.length} total
          </span>
        </div>

        {chapters.length === 0 ? (
          <p className="py-8 text-sm text-text-subtle">This novel has no chapters yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-white/5" data-testid="novel-chapter-list">
            {chapters.map((chapter) => {
              const isRead = finished.has(chapter.id)
              const resume = historyByChapter.get(chapter.id)
              return (
                <li key={chapter.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/novels/read/${chapter.id}`)}
                    className="group flex w-full cursor-pointer items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-white/5"
                    data-testid={`novel-chapter-${chapter.id}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] ${
                        isRead ? 'bg-accent/80 text-bg' : 'bg-white/10 text-text-subtle'
                      }`}
                    >
                      {isRead ? <Check className="size-3" /> : chapter.number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-text">
                        {chapter.title ?? `Chapter ${chapter.number}`}
                      </span>
                      {chapter.wordCount !== null ? (
                        <span className="mt-0.5 block text-xs text-text-subtle">
                          {chapter.wordCount.toLocaleString()} words
                        </span>
                      ) : null}
                    </span>
                    {resume && !resume.finished ? (
                      <span className="shrink-0 text-xs text-accent">Resume</span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
