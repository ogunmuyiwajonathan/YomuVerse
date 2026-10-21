import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { PagePlaceholder } from '@/components/PagePlaceholder'
import { DevComponents } from '@/features/dev/DevComponents'
import { ScrollSpike } from '@/features/dev/ScrollSpike'
import { Reader } from '@/features/reader/Reader'
import { StorageScreen } from '@/features/storage/StorageScreen'

/**
 * Routes per SRS §10. `:id` segments carry the ENGINE's numeric ids only —
 * `manga_key` / `chapter_key` never appear in a URL (SRS 5.2, D-05).
 */
export function AppRoutes({ version }: { version: string }) {
  return (
    <Routes>
      <Route element={<AppLayout version={version} />}>
        <Route path="/" element={<Navigate to="/library" replace />} />

        {/* FR-SETUP: the wizard is rendered by SetupGate; a direct visit after setup is a no-op. */}
        <Route path="/setup" element={<Navigate to="/library" replace />} />

        <Route path="/library" element={<PagePlaceholder title="Library" route="/library" stage="Stage 4" />} />
        <Route path="/updates" element={<PagePlaceholder title="Updates" route="/updates" stage="Stage 6" />} />
        <Route path="/recent" element={<PagePlaceholder title="Recent" route="/recent" stage="Stage 4" />} />
        <Route path="/browse" element={<PagePlaceholder title="Browse" route="/browse" stage="Stage 2" />} />

        <Route
          path="/manga/:id"
          element={<PagePlaceholder title="Manga details" route="/manga/:id" stage="Stage 2" note=":id is the engine's numeric manga ID." />}
        />

        {/* FR-NAV-06: the reader takes the full window — the layout hides the sidebar here. */}
        <Route path="/read/:id" element={<Reader />} />

        <Route path="/downloads" element={<PagePlaceholder title="Downloads" route="/downloads" stage="Stage 5" />} />
        <Route path="/extensions" element={<PagePlaceholder title="Extensions" route="/extensions" stage="Stage 2" />} />
        <Route path="/categories" element={<PagePlaceholder title="Categories" route="/categories" stage="Stage 4" />} />
        <Route path="/statistics" element={<PagePlaceholder title="Statistics" route="/statistics" stage="Stage 7" />} />
        <Route path="/storage" element={<StorageScreen />} />
        <Route path="/settings/*" element={<PagePlaceholder title="Settings" route="/settings/*" stage="Stage 7" />} />
        <Route path="/about" element={<PagePlaceholder title="About" route="/about" stage="Stage 7" />} />

        {/* Hidden developer route: every shared component on one page (FR-UI-01). */}
        <Route path="/dev/components" element={<DevComponents />} />

        {/* Hidden developer route: Stage 0 scroll-performance spike (NFR-02, D-10). */}
        <Route path="/dev/scroll-spike" element={<ScrollSpike />} />
      </Route>
    </Routes>
  )
}
