import { Navigate, Route, Routes } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import { AppLayout } from './AppLayout'
import { AboutScreen } from '@/features/about/AboutScreen'
import { DevComponents } from '@/features/dev/DevComponents'
import { DevDiscover } from '@/features/dev/DevDiscover'
import { DevSplash } from '@/features/dev/DevSplash'
import { DevUpdater } from '@/features/dev/DevUpdater'
import { ReaderFixture } from '@/features/dev/ReaderFixture'
import { ScrollSpike } from '@/features/dev/ScrollSpike'
import { BrowseScreen } from '@/features/browse/BrowseScreen'
import { CategoriesScreen } from '@/features/categories/CategoriesScreen'
import { DetailsScreen } from '@/features/details/DetailsScreen'
import { DownloadsScreen } from '@/features/downloads/DownloadsScreen'
import { ExtensionsScreen } from '@/features/extensions/ExtensionsScreen'
import { TitlePage } from '@/features/discover/TitlePage'
import { LibraryScreen } from '@/features/library/LibraryScreen'
import { Reader } from '@/features/reader/Reader'
import { RecentScreen } from '@/features/recent/RecentScreen'
import { SettingsScreen } from '@/features/settings/SettingsScreen'
import { StatisticsScreen } from '@/features/statistics/StatisticsScreen'
import { StorageScreen } from '@/features/storage/StorageScreen'
import { UpdatesScreen } from '@/features/updates/UpdatesScreen'
// FR-NOV-01: Novels is forced off until the desktop release (owner, 2026-12-15: disabled so
// it cannot slow the app). Lazy routes keep every novel screen out of the startup bundle;
// the chunk loads only if the section is ever switched on in Settings.
const NovelsLayout = lazy(() =>
  import('@/features/novels/NovelsLayout').then((m) => ({ default: m.NovelsLayout }))
)
const NovelsLibraryScreen = lazy(() =>
  import('@/features/novels/NovelsLibraryScreen').then((m) => ({ default: m.NovelsLibraryScreen }))
)
const NovelBrowseScreen = lazy(() =>
  import('@/features/novels/NovelBrowseScreen').then((m) => ({ default: m.NovelBrowseScreen }))
)
const NovelDetailsScreen = lazy(() =>
  import('@/features/novels/NovelDetailsScreen').then((m) => ({ default: m.NovelDetailsScreen }))
)
const NovelReader = lazy(() =>
  import('@/features/novels/NovelReader').then((m) => ({ default: m.NovelReader }))
)
const NovelsUpdatesScreen = lazy(() =>
  import('@/features/novels/NovelsUpdatesScreen').then((m) => ({ default: m.NovelsUpdatesScreen }))
)
const NovelsHistoryScreen = lazy(() =>
  import('@/features/novels/NovelsHistoryScreen').then((m) => ({ default: m.NovelsHistoryScreen }))
)
const NovelsSourcesScreen = lazy(() =>
  import('@/features/novels/NovelsSourcesScreen').then((m) => ({ default: m.NovelsSourcesScreen }))
)

function NovelsFallback() {
  return <div className="grid h-full place-items-center text-sm text-text-muted">Loading…</div>
}
import { LocalReader } from '@/features/local/LocalReader'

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
      {import.meta.env.DEV ? <Route path="/dev/reader-fixture" element={<ReaderFixture />} /> : null}

      {import.meta.env.DEV ? <Route path="/dev/updater-fixture" element={<DevUpdater />} /> : null}

      {/* FR-DL-05: a dropped .cbz/.zip reads outside the layout, like the readers. */}
      <Route path="/local/read/:id" element={<LocalReader />} />

      <Route element={<AppLayout version={version} />}>
        <Route path="/" element={<Navigate to="/library" replace />} />

        {/* FR-SETUP: the wizard is rendered by SetupGate; a direct visit after setup is a no-op. */}
        <Route path="/setup" element={<Navigate to="/library" replace />} />

        <Route path="/library" element={<LibraryScreen />} />
        <Route path="/updates" element={<UpdatesScreen />} />
        <Route path="/recent" element={<RecentScreen />} />
        <Route path="/browse" element={<BrowseScreen />} />

        {/* FR-DSC-16 / D-72: the Discover title page — a route, so Back and reload work. */}
        <Route path="/discover/:id" element={<TitlePage />} />

        <Route
          path="/manga/:id"
          element={<DetailsScreen />}
        />

        {/* FR-NAV-06: the reader takes the full window — the layout hides the sidebar here. */}
        <Route path="/read/:id" element={<Reader />} />

        {/* FR-NOV-05 / D-95: the novel reader is full-window too — it mounts outside
            AppLayout so no sidebar, banner or tab bar sits between reader and text. */}
        <Route
          path="/novels/read/:chapterId"
          element={
            <Suspense fallback={<NovelsFallback />}>
              <NovelReader />
            </Suspense>
          }
        />

        {/* Novels section (Stage A): shell with Library + reader; the rest of the tabs are
              reserved for Stage B/C and render a "not in this build" state for now. */}
        <Route
          path="/novels"
          element={
            <Suspense fallback={<NovelsFallback />}>
              <NovelsLayout />
            </Suspense>
          }
        >
          <Route index element={<Navigate to="/novels/library" replace />} />
          <Route path="library" element={<NovelsLibraryScreen />} />
          <Route path="browse/:source" element={<NovelBrowseScreen />} />
          <Route path="novel/:id" element={<NovelDetailsScreen />} />
          <Route path="updates" element={<NovelsUpdatesScreen />} />
          <Route path="history" element={<NovelsHistoryScreen />} />
          <Route path="sources" element={<NovelsSourcesScreen />} />
        </Route>

        <Route path="/downloads" element={<DownloadsScreen />} />
        <Route path="/downloads/:mangaId" element={<DownloadsScreen />} />
        <Route path="/extensions" element={<ExtensionsScreen />} />
        <Route path="/categories" element={<CategoriesScreen />} />
        <Route path="/statistics" element={<StatisticsScreen />} />
        <Route path="/storage" element={<StorageScreen />} />
        {/* Stage 2 shipped only the Content section; Settings now has the six boards. */}
        <Route path="/settings/*" element={<SettingsScreen />} />
        <Route path="/about" element={<AboutScreen version={version} />} />

        {/* Hidden developer route: every shared component on one page (FR-UI-01). */}
        {import.meta.env.DEV ? <Route path="/dev/components" element={<DevComponents />} /> : null}

        {/* Hidden developer route: the Discover demo on fixture data (FR-DSC-12, D-68). */}
        {import.meta.env.DEV ? <Route path="/dev/discover-fixture" element={<DevDiscover />} /> : null}

        {/* Hidden developer route: the startup splash in every state, without a cold start. */}
        {import.meta.env.DEV ? <Route path="/dev/splash" element={<DevSplash />} /> : null}

        {/* Hidden developer route: Stage 0 scroll-performance spike (NFR-02, D-10). */}
        {import.meta.env.DEV ? <Route path="/dev/scroll-spike" element={<ScrollSpike />} /> : null}
      </Route>
    </Routes>
  )
}
