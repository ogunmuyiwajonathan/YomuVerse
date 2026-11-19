import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, FolderPlus, Loader2, Tag, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { categoryDiff, categoryNameError, sameCategorySet } from '@shared/categories'
import type { DiscoveryManga } from '@shared/discovery'
import type { LibraryCategory } from '@shared/library'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/store/toasts'

/**
 * FR-LIB-14: the half of the category feature that was missing — filing a title.
 *
 * The Library's tab strip reads categories off the shelf rows, so until something can put a title
 * into a grouping the strip is correct and invisible. This is that something, and it lives on the
 * title page (FR-DET-10's category picker) because the shelf card menu is already six moves and a
 * removal long.
 *
 * Every click is one write. The engine's patch is two idempotent set operations, so the component
 * sends only the difference (`categoryDiff`) and adopts the categories the engine answers with —
 * a toggle can never leave the panel claiming a state the engine refused. The write is reversible,
 * so the confirmation is an Undo toast rather than a dialog (FR-UI-06).
 */
export function CategoryPicker({ manga }: { manga: DiscoveryManga }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<number[]>(() =>
    manga.categories.map((category) => category.id)
  )
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<LibraryCategory | null>(null)
  const [deleting, setDeleting] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  // The details query can refetch (the library toggle invalidates it), and the engine's answer is
  // the authority. This component is mounted per title (`key` at the call site), so a refetch that
  // is not ours — another window filing the same title — is the only case a remount does not cover.
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => window.api.categoriesList(),
    staleTime: 30_000
  })

  // A popover that stays open when the pointer leaves is a popover that traps the page.
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node | null
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return
      setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const all: readonly LibraryCategory[] = categories.data?.ok ? categories.data.data : []
  const named = new Map(all.map((category) => [category.id, category.name]))
  const current = manga.categories
  const shown = selected.map((id) => ({
    id,
    name: named.get(id) ?? current.find((category) => category.id === id)?.name ?? 'Category'
  }))

  async function write(
    from: readonly number[],
    next: readonly number[]
  ): Promise<number[] | null> {
    const { add, remove } = categoryDiff(from, next)
    if (add.length === 0 && remove.length === 0) return null
    setSaving(true)
    try {
      const result = await window.api.categoriesSet({ mangaId: manga.id, add, remove })
      if (!result.ok) {
        toast.error('Could not file that title', result.error.message)
        return null
      }
      const landed = result.data.categories.map((category) => category.id)
      setSelected(landed)
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      void queryClient.invalidateQueries({ queryKey: ['details', manga.id] })
      return landed
    } finally {
      setSaving(false)
    }
  }

  /** One write, and an Undo that writes the same title back to exactly what it was. */
  async function change(
    before: readonly number[],
    next: readonly number[],
    message: string
  ): Promise<void> {
    const landed = await write(before, next)
    if (landed === null) return
    // The engine's answer is not always the request: its virtual `Default` grouping accepts an add
    // and stores nothing. Saying "Filed under …" anyway would be the screen lying about the state
    // it just adopted, so a partial answer gets a warning and an Undo back to `before`.
    if (!sameCategorySet(landed, next)) {
      toast.error('That did not stick', 'The engine kept a different set of categories.', {
        label: 'Undo',
        run: () => {
          void write(landed, before)
        }
      })
      return
    }
    toast.success(message, manga.title, {
      label: 'Undo',
      run: () => {
        void write(landed, before)
      }
    })
  }

  function toggle(category: LibraryCategory, on: boolean): void {
    if (saving) return
    const before = [...selected]
    const next = on ? [...selected, category.id] : selected.filter((id) => id !== category.id)
    void change(before, next, on ? `Filed under ${category.name}` : `Removed from ${category.name}`)
  }

  /**
   * Deleting the grouping, not the titles in it. The engine drops the membership and keeps every
   * manga on the shelf, so this is confirmed (FR-UI-06) instead of offering an Undo that would have
   * to remember which titles were filed where.
   */
  async function remove(category: LibraryCategory): Promise<void> {
    if (deleting) return
    setDeleting(true)
    try {
      const result = await window.api.categoriesDelete({ categoryId: category.id })
      if (!result.ok) {
        toast.error('Could not delete that category', result.error.message)
        return
      }
      setSelected((ids) => ids.filter((id) => id !== category.id))
      void queryClient.invalidateQueries({ queryKey: ['categories'] })
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      void queryClient.invalidateQueries({ queryKey: ['details', manga.id] })
      toast.success('Category deleted', `${category.name} is gone; its titles stay on your shelf.`)
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  async function create(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    const problem = categoryNameError(name)
    setNameError(problem)
    if (problem !== null || creating) return
    setCreating(true)
    try {
      const result = await window.api.categoriesCreate({ name: name.trim() })
      if (!result.ok) {
        setNameError(result.error.message)
        return
      }
      const created = result.data.category
      setName('')
      void queryClient.invalidateQueries({ queryKey: ['categories'] })
      // Filing the title straight into it is what the reader meant by typing a name here.
      await change([...selected], [...selected, created.id], `Filed under ${created.name}`)
    } finally {
      setCreating(false)
    }
  }

  // Categories belong to the shelf: filing a title the reader does not have would show up nowhere,
  // so the picker is offered only once the title is in the library.
  if (!manga.inLibrary) return null

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-2">
        {shown.length === 0 ? (
          <span className="text-xs text-text-subtle" data-testid="details-categories-empty">
            Not filed under any category.
          </span>
        ) : (
          shown.map((category) => (
            <span
              key={category.id}
              data-testid="details-category-chip"
              className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-medium text-accent"
            >
              <Tag className="size-3" aria-hidden="true" />
              {category.name}
            </span>
          ))
        )}

        <button
          ref={buttonRef}
          type="button"
          data-testid="details-categories-toggle"
          aria-expanded={open}
          aria-haspopup="true"
          onClick={() => setOpen((value) => !value)}
          className="hit-target inline-flex cursor-pointer items-center gap-2 rounded-card border border-border px-4 py-2 text-sm font-medium text-text-muted transition-colors hover:border-accent hover:text-text"
        >
          <FolderPlus className="size-4" aria-hidden="true" />
          {shown.length === 0 ? 'Add to category' : 'Edit categories'}
        </button>
      </div>

      {open ? (
        <div
          ref={panelRef}
          role="group"
          aria-label="Categories"
          data-testid="details-categories-panel"
          className="absolute bottom-full left-0 z-20 mb-2 w-72 rounded-card border border-border bg-surface p-3 shadow-2xl"
        >
          {categories.isPending ? (
            <p className="flex items-center gap-2 px-1 py-2 text-xs text-text-muted">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Reading categories…
            </p>
          ) : categories.data && !categories.data.ok ? (
            <p className="px-1 py-2 text-xs text-text-muted">{categories.data.error.message}</p>
          ) : all.length === 0 ? (
            <p className="px-1 py-2 text-xs text-text-subtle">
              No categories yet. Name one below and this title is filed into it.
            </p>
          ) : (
            <ul className="max-h-56 space-y-0.5 overflow-y-auto">
              {all.map((category) => {
                const checked = selected.includes(category.id)
                return (
                  <li
                    key={category.id}
                    className="flex items-center rounded pr-1 hover:bg-white/5"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 py-1.5 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving}
                        onChange={(event) => toggle(category, event.target.checked)}
                        className="size-4 cursor-pointer accent-[var(--accent)]"
                      />
                      <span className="min-w-0 flex-1 truncate">{category.name}</span>
                      {checked ? (
                        <Check className="size-3.5 text-accent" aria-hidden="true" />
                      ) : null}
                    </label>
                    <button
                      type="button"
                      data-testid="details-category-delete"
                      aria-label={`Delete ${category.name}`}
                      title={`Delete ${category.name}`}
                      disabled={saving || deleting}
                      onClick={() => setPendingDelete(category)}
                      className="hit-target cursor-pointer rounded p-1 text-text-subtle transition-colors hover:text-danger disabled:cursor-wait"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          <form onSubmit={create} className="mt-3 border-t border-white/5 pt-3">
            <label className="block text-xs font-medium text-text-muted" htmlFor="category-new-name">
              New category
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="category-new-name"
                data-testid="details-categories-new"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setNameError(null)
                }}
                placeholder="Favourites"
                maxLength={64}
                className="min-w-0 flex-1 rounded border border-border bg-bg px-2 py-1.5 text-sm"
              />
              <button
                type="submit"
                disabled={creating || saving}
                data-testid="details-categories-create"
                className="cursor-pointer rounded border border-border px-3 py-1.5 text-xs font-semibold text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-wait"
              >
                {creating ? 'Adding…' : 'Add'}
              </button>
            </div>
            {nameError !== null ? (
              <p role="alert" className="mt-1.5 text-xs text-danger">
                {nameError}
              </p>
            ) : null}
          </form>
        </div>
      ) : null}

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
}
