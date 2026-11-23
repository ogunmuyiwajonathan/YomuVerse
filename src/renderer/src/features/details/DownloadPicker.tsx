import { Download as DownloadIcon, X } from 'lucide-react'
import { useState } from 'react'

import {
  pickChapterIds,
  pickCount,
  type DownloadPickMode,
  type PickableChapter
} from '@shared/downloadPick'

export interface DownloadPickerRow extends PickableChapter {
  readonly name: string
}

export interface DownloadPickerProps {
  readonly rows: readonly DownloadPickerRow[]
  readonly open: boolean
  readonly busy: boolean
  readonly onClose: () => void
  /** Receives the chosen ids in reading order; the screen batches and queues them. */
  readonly onQueue: (ids: number[]) => void
}

const MODES: readonly { readonly mode: DownloadPickMode; readonly label: string }[] = [
  { mode: 'all', label: 'All chapters' },
  { mode: 'unread', label: 'Unread only' },
  { mode: 'selected', label: 'Pick chapters…' }
]

/**
 * The owner's "download all, or pick which" chooser (FR-DL-02).
 *
 * Three intents, one queue call path: All, Unread only, or a hand-picked set. The count on each
 * option is the number that would actually queue, so a reader never commits to a batch blind.
 * "Pick" reveals the chapter list as checkboxes; the other two queue immediately on confirm.
 */
export function DownloadPicker({ rows, open, busy, onClose, onQueue }: DownloadPickerProps) {
  const [mode, setMode] = useState<DownloadPickMode>('unread')
  const [selected, setSelected] = useState<readonly number[]>([])

  if (!open) return null

  const ids = pickChapterIds(rows, mode, selected)
  const toggle = (id: number): void =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Download chapters"
        data-testid="download-picker"
        className="card w-full max-w-md p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text">Download chapters</h2>
          <button
            type="button"
            aria-label="Close"
            data-testid="download-picker-close"
            onClick={onClose}
            className="hit-target cursor-pointer rounded p-1 text-text-subtle transition-colors hover:text-text"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <div className="mt-4 space-y-1.5" role="radiogroup" aria-label="Which chapters">
          {MODES.map(({ mode: m, label }) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              data-testid={`download-picker-mode-${m}`}
              onClick={() => setMode(m)}
              className={`flex w-full cursor-pointer items-center justify-between rounded-card border px-3 py-2 text-sm transition-colors ${
                mode === m
                  ? 'border-accent bg-accent/10 text-text'
                  : 'border-border text-text-muted hover:border-accent/40 hover:text-text'
              }`}
            >
              <span>{label}</span>
              <span className="tabular-nums text-xs opacity-80">
                {pickCount(rows, m, selected)}
              </span>
            </button>
          ))}
        </div>

        {mode === 'selected' ? (
          <ul
            className="mt-3 max-h-56 space-y-0.5 overflow-y-auto rounded-card border border-border p-2"
            data-testid="download-picker-list"
          >
            {rows.map((row) => (
              <li key={row.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-hover-tint">
                  <input
                    type="checkbox"
                    checked={selected.includes(row.id)}
                    onChange={() => toggle(row.id)}
                    data-testid={`download-picker-check-${row.id}`}
                    className="size-4 cursor-pointer accent-[var(--accent)]"
                  />
                  <span className={`min-w-0 flex-1 truncate ${row.isRead ? 'text-text-subtle' : 'text-text'}`}>
                    {row.name}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="download-picker-queue"
            disabled={busy || ids.length === 0}
            onClick={() => onQueue(ids)}
            className="hit-target btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
          >
            <DownloadIcon aria-hidden="true" className="size-4" />
            {busy ? 'Queuing…' : `Queue ${ids.length} ${ids.length === 1 ? 'chapter' : 'chapters'}`}
          </button>
        </div>
      </div>
    </div>
  )
}
