import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { PagePlaceholder } from '@/components/PagePlaceholder'
import { DevComponents } from '@/features/dev/DevComponents'
import { ReaderFixture } from '@/features/dev/ReaderFixture'
import { ScrollSpike } from '@/features/dev/ScrollSpike'
import { BrowseScreen } from '@/features/browse/BrowseScreen'
import { CategoriesScreen } from '@/features/categories/CategoriesScreen'
import { DetailsScreen } from '@/features/details/DetailsScreen'
import { DownloadsScreen } from '@/features/downloads/DownloadsScreen'
import { ExtensionsScreen } from '@/features/extensions/ExtensionsScreen'
import { LibraryScreen } from '@/features/library/LibraryScreen'
import { Reader } from '@/features/reader/Reader'
import { RecentScreen } from '@/features/recent/RecentScreen'
import { SettingsScreen } from '@/features/settings/SettingsScreen'
import { StatisticsScreen } from '@/features/statistics/StatisticsScreen'
import { StorageScreen } from '@/features/storage/StorageScreen'
import { UpdatesScreen } from '@/features/updates/UpdatesScreen'

/**
 * Routes per SRS §10. `:id` segments carry the ENGINE's numeric ids only —
 * `manga_key` / `chapter_key` never appear in a URL (SRS 5.2, D-05).
 */
export function AppRoutes({ version }: { version: string }) {
  return (
    <Routes>
      {/*
        Hidden developer route: the real Reader over the 150-page scroll-spike fixture, used for
        the D-53 window-policy run. Nothing links here; no navigation entry, no query hook.
        Outside AppLayout so the reader owns the full window as it does on /read.
      */}
      <Route path="/dev/reader-fixture" element={<ReaderFixture />} />

      <Route element={<AppLayout version={version} />}>
        <Route path="/" element={<Navigate to="/library" replace />} />

        {/* FR-SETUP: the wizard is rendered by SetupGate; a direct visit after setup is a no-op. */}
        <Route path="/setup" element={<Navigate to="/library" replace />} />

        <Route path="/library" element={<LibraryScreen />} />
        <Route path="/updates" element={<UpdatesScreen />} />
        <Route path="/recent" element={<RecentScreen />} />
        <Route path="/browse" element={<BrowseScreen />} />

        <Route
          path="/manga/:id"
          element={<DetailsScreen />}
        />

        {/* FR-NAV-06: the reader takes the full window — the layout hides the sidebar here. */}
        <Route path="/read/:id" element={<Reader />} />

        <Route path="/downloads" element={<DownloadsScreen />} />
        <Route path="/extensions" element={<ExtensionsScreen />} />
        <Route path="/categories" element={<CategoriesScreen />} />
        <Route path="/statistics" element={<StatisticsScreen />} />
        <Route path="/storage" element={<StorageScreen />} />
        {/* Stage 2 ships only the Content section here; the rest of Settings is Stage 7. */}
        <Route path="/settings/*" element={<SettingsScreen />} />
        <Route path="/about" element={<PagePlaceholder title="About" route="/about" stage="Stage 7" />} />

        {/* Hidden developer route: every shared component on one page (FR-UI-01). */}
        <Route path="/dev/components" element={<DevComponents />} />

        {/* Hidden developer route: Stage 0 scroll-performance spike (NFR-02, D-10). */}
        <Route path="/dev/scroll-spike" element={<ScrollSpike />} />
      </Route>
    </Routes>
  )
}
