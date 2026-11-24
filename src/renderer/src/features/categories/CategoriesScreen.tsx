import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderOpen, Loader2, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'
import { CATEGORIES_EMPTY_STATE } from '@/features/empty-states'
import { useViewPref } from '@/lib/useViewPref'
import { toast } from '@/store/toasts'
import {
  MAX_CATEGORY_NAME,
  categoryNameConflict,
  categoryNameError,
  categoryShelfRows,
  formatCategoryOrder,
  moveCategoryTab,
  normalizeCategoryOrder,
  parseCategoryOrder,
  type CategoryShelfRow
} from '@shared/categories'
import type { LibraryCategory, LibraryEntry } from '@shared/library'

import { CategoryShelfList, type ShelfMove } from './CategoryShelfList'

/**
 * FR-LIB-06: the Categories screen actually manages shelves.
 *
 * The existing category feature filed titles (the Details picker) and filtered the Library, but
 * this screen was still the designed empty state and its button only explained that categories
 * come with a library — so a reader with a shelf but no way to rename or delete it had to find the
 * picker inside a title page. This screen is the home for it: one row per category, with how many
 * titles are filed under it, a move pair, and a delete that is confirmed because the engine's
 * delete has no undo.
 *
 * Counts are joined from the shelf, not stored: `categoriesList()` is the authority on which
 * shelves exist (an empty shelf is exactly the one to manage), and the library rows are the
 * authority on what is filed where, so the two can never disagree about the same shelf.
 *
 * The screen does **not** rename yet, and that is a missing engine call rather than a design
 * choice: Suwayomi's `updateCategory` mutation exists but this app's engine client has no
 * `updateLibraryCategory`, and adding it means changing `engine/client.ts`, the IPC handler,
 * the preload bridge and `shared/api.ts` — all held by another in-flight slice. Until then a
 * rename would have to delete and recreate the shelf, silently dropping every filed title.
 */
export function CategoriesScreen() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [orderRaw, setOrder] = useViewPref('libraryCategoryOrder')
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<CategoryShelfRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [updating, setUpdating] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => window.api.categoriesList(),
    staleTime: 30_000
  })
  // Counts come from the shelf, and the shelf is a snapshot that changes elsewhere (Details, the
  // reader), so this visit asks again instead of trusting the global freshness window.
  const library = useQuery({
    queryKey: ['library'],
    queryFn: () => window.api.libraryList(),
    staleTime: 0,
    retry: false
  })

  const all: readonly LibraryCategory[] = useMemo(
    () => (categories.data?.ok ? categories.data.data : []),
    [categories.data]
  )
  const shelf = useMemo(() => (library.data?.ok ? library.data.data : []), [library.data])
  const rows = useMemo(
    () => categoryShelfRows(all, shelf, parseCategoryOrder(orderRaw)),
    [all, shelf, orderRaw]
  )
  // A handful of covers per shelf, joined from the same shelf rows that feed the counts. Cards are
  // capped at four: a shelf with a hundred titles is still one card, and the grid stays cheap.
  const previews = useMemo(() => {
    const map = new Map<number, LibraryEntry[]>()
    for (const entry of shelf) {
      for (const category of entry.categories) {
        const list = map.get(category.id) ?? []
        if (list.length < 4) list.push(entry)
        map.set(category.id, list)
      }
    }
    return map
  }, [shelf])

  const failed = categories.isError || library.isError
  const failedWithAnswer =
    (categories.data !== undefined && !categories.data.ok) ||
    (library.data !== undefined && !library.data.ok)
  const loading = categories.isPending || library.isPending

  useEffect(() => {
    if (formOpen) inputRef.current?.focus()
  }, [formOpen])

  /**
   * A click anywhere outside the form closes it, and Escape is handled on the input. The buttons
   * that open the form carry `data-categories-form-open` so their own click does not close and
   * immediately reopen it — with a plain outside-click test the trigger would be "outside".
   */
  useEffect(() => {
    if (!formOpen) return
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (formRef.current?.contains(target)) return
      if (target.closest('[data-categories-form-open]') !== null) return
      // Inlined rather than calling `closeForm`: a state write inside a listener is fine, but the
      // React Compiler lint cannot see through a hoisted helper that mutates three states.
      setFormOpen(false)
      setName('')
      setNameError(null)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [formOpen])

  function openForm(): void {
    setNameError(null)
    setFormOpen(true)
  }

  function closeForm(): void {
    setFormOpen(false)
    setName('')
    setNameError(null)
  }

  async function create(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    const problem =
      categoryNameError(name) ?? categoryNameConflict(name, rows.map((row) => row.name))
    setNameError(problem)
    if (problem !== null || creating) return
    setCreating(true)
    try {
      const result = await window.api.categoriesCreate({ name: name.trim() })
      if (!result.ok) {
        setNameError(result.error.message)
        return
      }
      closeForm()
      await queryClient.invalidateQueries({ queryKey: ['categories'] })
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      toast.success(
        'Category added',
        `${result.data.category.name} is ready to file titles into.`
      )
    } finally {
      setCreating(false)
    }
  }

  /** One local write: the arrangement is a `uiPrefs` string, because the engine has no order field. */
  function move(id: number, direction: ShelfMove): void {
    const from = rows.findIndex((row) => row.id === id)
    if (from < 0) return
    const to = direction === 'up' ? from - 1 : from + 1
    if (to < 0 || to >= rows.length) return
    setOrder(formatCategoryOrder(moveCategoryTab(parseCategoryOrder(orderRaw), all, from, to)))
  }

  /** The grouping goes, the titles stay. No Undo exists for an engine delete, so this confirms. */
  async function remove(row: CategoryShelfRow): Promise<void> {
    if (deleting) return
    setDeleting(true)
    try {
      const result = await window.api.categoriesDelete({ categoryId: row.id })
      if (!result.ok) {
        toast.error('Could not delete that category', result.error.message)
        return
      }
      await queryClient.invalidateQueries({ queryKey: ['categories'] })
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      // The order string is local, so it has to forget the id itself; otherwise a later shelf that
      // happens to reuse it would inherit this position.
      setOrder(
        formatCategoryOrder(
          normalizeCategoryOrder(
            parseCategoryOrder(orderRaw),
            all.filter((category) => category.id !== row.id)
          )
        )
      )
      toast.success('Category deleted', `${row.name} is gone; its titles stay on your shelf.`)
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  function startRename(row: CategoryShelfRow): void {
    if (updating || renamingId !== null) return
    setRenamingId(row.id)
    setRenameValue(row.name)
    setRenameError(null)
  }

  function cancelRename(): void {
    setRenamingId(null)
    setRenameValue('')
    setRenameError(null)
  }

  /** Enter / blur commits; the engine's answer replaces the local name, so no optimistic guess. */
  async function commitRename(): Promise<void> {
    if (renamingId === null || updating) return
    const problem =
      categoryNameError(renameValue) ??
      categoryNameConflict(
        renameValue,
        rows.map((row) => row.name),
        rows.find((row) => row.id === renamingId)?.name
      )
    setRenameError(problem)
    if (problem !== null) return
    const id = renamingId
    setUpdating(true)
    try {
      const result = await window.api.categoriesUpdate({ categoryId: id, name: renameValue.trim() })
      if (!result.ok) {
        setRenameError(result.error.message)
        return
      }
      await queryClient.invalidateQueries({ queryKey: ['categories'] })
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      toast.success('Category renamed', `It is now called ${result.data.category.name}.`)
      cancelRename()
    } finally {
      setUpdating(false)
    }
  }

  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* No title bar here any more, but the frameless window still needs a drag strip. */}
        <WindowBar
          testid="categories-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<FolderOpen aria-hidden="true" className="size-5" />}
            title="Categories"
            subtitle="Sort your library into shelves."
          />

          {loading ? (
            <p
              role="status"
              data-testid="categories-loading"
              className="mt-10 flex items-center justify-center gap-2 text-sm text-text-muted"
            >
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Reading your shelves…
            </p>
          ) : failed || failedWithAnswer ? (
            <div className="mt-8">
              <ErrorState
                title="Your categories didn’t load"
                cause={categories.error ?? library.error}
                message="The shelf didn’t answer. Try again."
                onRetry={() => {
                  void categories.refetch()
                  void library.refetch()
                }}
              />
            </div>
          ) : rows.length === 0 ? (
            <>
              <EmptyState
                title={CATEGORIES_EMPTY_STATE.title}
                description={CATEGORIES_EMPTY_STATE.description}
                glyph={<FolderOpen aria-hidden="true" className="size-7" />}
                action={
                  <button
                    type="button"
                    data-testid="categories-empty-add"
                    data-categories-form-open
                    onClick={openForm}
                    className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
                  >
                    {CATEGORIES_EMPTY_STATE.actionLabel}
                  </button>
                }
              />
              {formOpen ? renderForm() : null}
            </>
          ) : (
            <>
              <div className="mt-6 flex items-center justify-between gap-4">
                <p className="text-xs text-text-muted" data-testid="categories-total">
                  {rows.length === 1 ? '1 shelf' : `${rows.length} shelves`}
                </p>
                {formOpen ? null : (
                  <button
                    type="button"
                    data-testid="categories-new-button"
                    data-categories-form-open
                    onClick={openForm}
                    className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-4 py-2 text-sm font-medium text-text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    New category
                  </button>
                )}
              </div>
              <CategoryShelfList
                rows={rows}
                previews={previews}
                busy={deleting || updating}
                onMove={move}
                onDelete={setPendingDelete}
                onOpen={(id) => navigate(`/library?category=${id}`)}
                renamingId={renamingId}
                renameValue={renameValue}
                renameError={renameError}
                onRenameStart={startRename}
                onRenameChange={setRenameValue}
                onRenameCommit={() => void commitRename()}
                onRenameCancel={cancelRename}
              />
              {formOpen ? renderForm() : null}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={pendingDelete ? `Delete ${pendingDelete.name}?` : 'Delete category?'}
        description="Its titles stay on your shelf and become unfiled. The category itself is gone."
        confirmLabel="Delete category"
        destructive
        onConfirm={() => {
          if (pendingDelete) void remove(pendingDelete)
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )

  function renderForm(): React.ReactElement {
    return (
      <form
        ref={formRef}
        onSubmit={create}
        data-testid="categories-create-form"
        className="mt-6 rounded-card border border-border bg-surface/60 p-4"
      >
        <label className="block text-xs font-medium text-text-muted" htmlFor="category-name">
          Shelf name
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            ref={inputRef}
            id="category-name"
            data-testid="categories-new-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setNameError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') closeForm()
            }}
            placeholder="Reading"
            maxLength={MAX_CATEGORY_NAME}
            className="min-w-0 flex-1 rounded border border-border bg-bg px-2 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={creating}
            data-testid="categories-create"
            className="btn-primary hit-target cursor-pointer rounded-pill px-4 text-sm font-semibold disabled:cursor-wait"
          >
            {creating ? 'Adding…' : 'Add category'}
          </button>
          <button
            type="button"
            onClick={closeForm}
            data-testid="categories-create-cancel"
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            Cancel
          </button>
        </div>
        {nameError !== null ? (
          <p role="alert" data-testid="categories-name-error" className="mt-1.5 text-xs text-danger">
            {nameError}
          </p>
        ) : null}
      </form>
    )
  }
}
