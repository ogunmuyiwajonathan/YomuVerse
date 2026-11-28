/**
 * Novels layout shell (FR-NOV-01).
 *
 * The ONE header for the whole Novels section: banner art, the "Novels" ScreenHeader
 * (Import lives in its right slot, Library tab only) and the internal tab bar —
 * Library, Browse, Updates, History, Sources — sitting at the banner's bottom edge
 * with the gradient underline. Tab screens render no banner of their own; their
 * content starts below the tab bar via the Outlet.
 *
 * Stage A ships Library + reader; the other tabs render a "not in this build"
 * state.
 */

import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Book } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'
import { useSettings } from '@/store/settings'
import { toast } from '@/store/toasts'
import { importFiles } from './importFiles'
import { onOpenNovelHubPanel } from './novelEvents'
import { NovelHubPanel } from './NovelHubPanel'

export function NovelsLayout() {
  const location = useLocation()
  const active = location.pathname.replace('/novels', '') || '/library'
  const novelsEnabled = useSettings((state) => state.novelsEnabled)
  const [importing, setImporting] = useState<string | null>(null)
  const [hubOpen, setHubOpen] = useState(false)
  const importFileRef = useRef<HTMLInputElement>(null)

  // Progress events arrive on their own channel while main parses each file.
  useEffect(() => {
    const unsubscribe = window.api.onNovelsImportProgress((progress) => {
      if (progress.kind === 'done') {
        setImporting(null)
      } else if (progress.kind === 'error') {
        setImporting(null)
        toast.error('An import failed', progress.message ?? 'Unknown error')
      } else if (progress.kind === 'started') {
        setImporting(progress.message ?? 'Importing…')
      } else if (progress.fileName) {
        setImporting(progress.message ?? `Importing ${progress.fileName}…`)
      }
    })
    return unsubscribe
  }, [])

  const startImport = (): void => {
    importFileRef.current?.click()
  }

  // The Sources tab's NovelHub row lives outside this component, so it asks through an event.
  useEffect(() => onOpenNovelHubPanel(() => setHubOpen(true)), [])

  const onLibrary = active === '/library'

  return (
    <div className="relative h-full">
      {/* Hidden file input backing the top-right Import button (renderer picker). */}
      <input
        ref={importFileRef}
        type="file"
        multiple
        accept=".epub,.txt,.md,.markdown,.html,.htm,.docx"
        className="hidden"
        onChange={(event) => {
          const files = event.target.files
          if (files) void importFiles(Array.from(files))
          event.target.value = ''
        }}
      />
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* No title bar here any more, but the frameless window still needs a drag strip. */}
        <WindowBar
          testid="novels-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>

        {/* Header block mirrors Discover/Downloads exactly: pt-5 wrapper, ScreenHeader,
            tabs in an mt-5 slot — no fixed height, no justify-end (that was the offset). */}
        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<Book aria-hidden="true" className="size-5" />}
            title="Novels"
            subtitle="Your novels and web fiction."
            actions={
              novelsEnabled && onLibrary ? (
                <div className="flex items-center gap-3">
                  {importing !== null ? (
                    <p
                      role="status"
                      data-testid="novels-import-status"
                      className="max-w-56 truncate text-xs text-text-subtle"
                    >
                      {importing}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    data-testid="novels-novelhub-button"
                    onClick={() => setHubOpen(true)}
                    className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm font-medium text-text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    Add from NovelHub
                  </button>
                  <button
                    type="button"
                    data-testid="novels-import-button"
                    disabled={importing !== null}
                    className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold disabled:cursor-default disabled:opacity-60"
                    onClick={() => void startImport()}
                  >
                    {importing ?? 'Import'}
                  </button>
                </div>
              ) : null
            }
          />

          <div className="mt-5">
            <div
              role="tablist"
              aria-label="Novels tabs"
              className="flex items-center gap-1 border-b border-border"
            >
              <NovelsTab to="/novels/library" label="Library" active={active === '/library'} />
              <NovelsTab
                to="/novels/browse/local"
                label="Browse"
                active={active.startsWith('/browse')}
              />
              <NovelsTab to="/novels/updates" label="Updates" active={active === '/updates'} />
              <NovelsTab to="/novels/history" label="History" active={active === '/history'} />
              <NovelsTab to="/novels/sources" label="Sources" active={active === '/sources'} />
            </div>
          </div>
        </div>

        <div className="mx-auto w-full max-w-5xl px-6 py-6">
          <Outlet />
        </div>
      </div>
      <NovelHubPanel open={hubOpen} onClose={() => setHubOpen(false)} />
    </div>
  )
}

function NovelsTab({ to, label, active }: { to: string; label: string; active: boolean }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }: { isActive: boolean }) => `
        relative -mb-px cursor-pointer px-3 py-2 text-sm transition-colors ${
          isActive || active
            ? 'font-medium text-text after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-gradient-to-r after:from-[var(--color-active-bar-from)] after:to-[var(--color-active-bar-to)]'
            : 'text-text-muted hover:text-text'
        }
      `}
      end
    >
      {label}
    </NavLink>
  )
}
