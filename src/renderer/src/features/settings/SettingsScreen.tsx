import { Link, useLocation } from 'react-router-dom'
import { Settings2 } from 'lucide-react'

import { Badge } from '@/components/Badge'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'
import { hasUpdate } from '@shared/updater/policy'
import { useUpdaterStore } from '@/store/updater'
import { useDemoStore } from '@/store/demo'

import { AdvancedSettingsBoard } from './AdvancedSettingsBoard'
import { AppearanceSettingsBoard } from './AppearanceSettingsBoard'
import { ContentSettingsBoard } from './ContentSettingsBoard'
import { DownloadsSettingsBoard } from './DownloadsSettingsBoard'
import { TraySettingsBoard } from './TraySettingsBoard'
import { ReaderSettingsBoard } from './ReaderSettingsBoard'
import { ShortcutsSettingsBoard } from './ShortcutsSettingsBoard'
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
      return <AppearanceSettingsBoard />
    case 'shortcuts':
      return <ShortcutsSettingsBoard />
    case 'downloads':
      return <DownloadsSettingsBoard />
    case 'tray':
      return <TraySettingsBoard />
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
  // FR-ABOUT-05g: the tab that holds the update controls carries the same accent dot as the
  // sidebar, read from the one updater store (FR-ABOUT-05j).
  const updateAvailableRaw = useUpdaterStore((store) => hasUpdate(store))
  const demoActive = useDemoStore((store) => store.active)
  const updateAvailable = updateAvailableRaw && !demoActive

  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* The banner replaces the title bar; the frameless window still needs a drag strip. */}
        <WindowBar
          testid="settings-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>

        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<Settings2 aria-hidden="true" className="size-5" />}
            title="Settings"
            subtitle="Reading, content and advanced behaviour for this installation."
          />
        </div>

        <div className="mx-auto flex w-full max-w-5xl gap-6 px-6 pt-6 pb-8">
          <nav
            aria-label="Settings sections"
            data-testid="settings-nav"
            className="w-40 shrink-0 border-r border-border pr-3 sm:w-48"
          >
            <ul className="space-y-1">
              {SETTINGS_SECTIONS.map((section) => {
                const current = section.id === active
                // FR-ABOUT-05g: the dot sits on Tray & updates while a release is waiting; the
                // link's name says it too, so the colour is never the only signal.
                const marked = updateAvailable && section.id === 'tray'
                return (
                  <li key={section.id}>
                    <Link
                      to={settingsSectionPath(section.id)}
                      aria-current={current ? 'page' : undefined}
                      aria-label={marked ? `${section.label}, update available` : undefined}
                      data-testid={`settings-nav-${section.id}`}
                      className={`block rounded-card px-3 py-2 text-sm transition-colors ${
                        current
                          ? 'bg-active-tint font-medium text-text'
                          : 'text-text-muted hover:bg-surface-raised hover:text-text'
                      }`}
                    >
                      {section.label}
                      {marked ? (
                        <Badge
                          variant="dot"
                          tone="accent"
                          count={1}
                          label="update available"
                          decorative
                          testId="settings-nav-tray-dot"
                          className="ml-1.5 align-middle"
                        />
                      ) : null}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>

          <div className="min-w-0 flex-1" data-testid="settings-board">
            <Board section={active} />
          </div>
        </div>
      </div>
    </div>
  )
}
