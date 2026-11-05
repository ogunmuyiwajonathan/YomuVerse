import { Link, useLocation } from 'react-router-dom'

import { TopBar } from '@/components/TopBar'

import { AdvancedSettingsBoard } from './AdvancedSettingsBoard'
import { ContentSettingsBoard } from './ContentSettingsBoard'
import { NotInBuildBoard } from './NotInBuildBoard'
import { ReaderSettingsBoard } from './ReaderSettingsBoard'
import {
  SETTINGS_SECTIONS,
  sectionFromPath,
  settingsSectionPath,
  type SettingsSectionId
} from './sections'

function Board({ section }: { readonly section: SettingsSectionId }) {
  switch (section) {
    case 'reader':
      return <ReaderSettingsBoard />
    case 'content':
      return <ContentSettingsBoard />
    case 'advanced':
      return <AdvancedSettingsBoard />
    case 'appearance':
      return (
        <NotInBuildBoard
          title="Appearance"
          description="Theme, accent colour and text size for the whole app."
          planned="The app ships one dark palette, and every screen is drawn against it. Light, System, a custom accent and a font-size scale are listed in FR-SET-01 and arrive with the theme refactor; until then there is nothing here that would change what you see."
        />
      )
    case 'shortcuts':
      return (
        <NotInBuildBoard
          title="Shortcuts"
          description="The keys that move around the app."
          planned="Ctrl+1…6, Ctrl+, , Ctrl+K and Ctrl+B already work and are documented in the SRS (§9). Rebinding them, spotting conflicts and resetting to defaults (FR-SET-03) need a shortcut editor the key handler can read; today the bindings are a fixed table in lib/shortcuts.ts."
        />
      )
    case 'downloads':
      return (
        <NotInBuildBoard
          title="Downloads"
          description="How chapters are stored for offline reading."
          planned="Downloads have no queue in this build, so concurrency, auto-download, keeping files and compression (FR-SET-04) would have nothing to act on. The Download folder lives in Data and storage, where it can already be changed."
        />
      )
  }
}

/**
 * FR-SET-01…06, one board per SRS section, at `/settings/<board>`.
 *
 * The nav lists all six boards even where a board has no controls yet: the shape of Settings is
 * part of knowing the app, and an honest "not in this build" card is better than a hidden section
 * or a switch nothing reads. `/settings` opens Reader because it is the board that is fully wired.
 *
 * `sectionFromPath` also absorbs typos and old bookmarks, so no URL can render an empty pane.
 */
export function SettingsScreen() {
  const { pathname } = useLocation()
  const active = sectionFromPath(pathname)

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Settings" />

      <div className="flex min-h-0 flex-1">
        <nav
          aria-label="Settings sections"
          data-testid="settings-nav"
          className="w-44 shrink-0 overflow-y-auto border-r border-border px-3 py-5 sm:w-52"
        >
          <ul className="space-y-1">
            {SETTINGS_SECTIONS.map((section) => {
              const current = section.id === active
              return (
                <li key={section.id}>
                  <Link
                    to={settingsSectionPath(section.id)}
                    aria-current={current ? 'page' : undefined}
                    data-testid={`settings-nav-${section.id}`}
                    className={`block rounded-card px-3 py-2 text-sm transition-colors ${
                      current
                        ? 'bg-active-tint font-medium text-text'
                        : 'text-text-muted hover:bg-surface-raised hover:text-text'
                    }`}
                  >
                    {section.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl px-6 py-6" data-testid="settings-board">
            <Board section={active} />
          </div>
        </div>
      </div>
    </div>
  )
}
