/**
 * `settings.json` v1 validation (SRS 5.5). Regression guard for the reader mode enum:
 * the SRS defines `'webtoon' | 'horizontal' | 'paged'` (FR-RDR-07, FR-RDR-30), so a
 * persisted `horizontal` must survive a load/save round trip instead of being coerced
 * back to `webtoon`.
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, MAX_PAGE_WIDTH_MAX, UI_ZOOM_MAX, clampMaxPageWidth, clampUiZoom, validateSettings } from './settings.js'

describe('validateSettings — reader mode', () => {
  it('keeps every mode the SRS defines, including horizontal', () => {
    for (const mode of ['webtoon', 'horizontal', 'paged'] as const) {
      expect(validateSettings({ reader: { mode } }).reader.mode).toBe(mode)
    }
  })

  it('falls back to the default for a mode the SRS does not define', () => {
    expect(validateSettings({ reader: { mode: 'diagonal' } }).reader.mode).toBe('webtoon')
  })

  it('returns full defaults for a non-object', () => {
    expect(validateSettings(null)).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps Novels shut down until the desktop release (owner 2026-12-03)', () => {
    expect(DEFAULT_SETTINGS.novelsEnabled).toBe(false)
    expect(validateSettings(null).novelsEnabled).toBe(false)
    // Forced off even when an older profile stored true.
    expect(validateSettings({ novelsEnabled: true }).novelsEnabled).toBe(false)
    expect(validateSettings({ novelsEnabled: false }).novelsEnabled).toBe(false)
  })

  it('defaults both first-run tours to unfinished', () => {
    expect(DEFAULT_SETTINGS.tours).toEqual({ app: false, reader: false })
    expect(validateSettings(null).tours).toEqual({ app: false, reader: false })
    expect(validateSettings({ tours: { app: true } }).tours).toEqual({ app: true, reader: false })
    expect(validateSettings({ tours: 'yes' }).tours).toEqual({ app: false, reader: false })
  })

  it('keeps a paused tour resume point and clamps a hand-edited one (FR-UI-09)', () => {
    expect(DEFAULT_SETTINGS.tourProgress).toEqual({ app: 0, reader: 0 })
    expect(validateSettings(null).tourProgress).toEqual({ app: 0, reader: 0 })
    // A quit mid-tour must resume at the same step, not restart at 0.
    expect(validateSettings({ tourProgress: { app: 3 } }).tourProgress).toEqual({
      app: 3,
      reader: 0
    })
    // A stale or hand-edited index is clamped, never trusted past the list.
    expect(validateSettings({ tourProgress: { app: -5 } }).tourProgress.app).toBe(0)
    expect(validateSettings({ tourProgress: { app: 99 } }).tourProgress.app).toBe(24)
    expect(validateSettings({ tourProgress: { app: 2.9 } }).tourProgress.app).toBe(2)
    expect(validateSettings({ tourProgress: { app: '3' } }).tourProgress.app).toBe(0)
    expect(validateSettings({ tourProgress: 'yes' }).tourProgress).toEqual({ app: 0, reader: 0 })
  })

  it('keeps the sidebar pinned by default and honours an explicit auto-hide', () => {
    // FR-NAV-09: a rail that hides itself is a choice, so a fresh profile never starts hidden.
    expect(DEFAULT_SETTINGS.sidebarAutoHide).toBe(false)
    expect(validateSettings(null).sidebarAutoHide).toBe(false)
    expect(validateSettings({ sidebarAutoHide: true }).sidebarAutoHide).toBe(true)
    expect(validateSettings({ sidebarAutoHide: 'yes' }).sidebarAutoHide).toBe(false)
  })

  it('starts non-incognito unless the launch default says otherwise (FR-LIB-08)', () => {
    expect(DEFAULT_SETTINGS.incognitoOnLaunch).toBe(false)
    expect(validateSettings(null).incognitoOnLaunch).toBe(false)
    expect(validateSettings({ incognitoOnLaunch: true }).incognitoOnLaunch).toBe(true)
    expect(validateSettings({ incognitoOnLaunch: 'yes' }).incognitoOnLaunch).toBe(false)
  })

  it('keeps a local source folder only when it is a real path (FR-DL-08)', () => {
    expect(validateSettings(null).localSourceDir).toBeNull()
    expect(validateSettings({ localSourceDir: 'C:/comics' }).localSourceDir).toBe('C:/comics')
    expect(validateSettings({ localSourceDir: '   ' }).localSourceDir).toBeNull()
    expect(validateSettings({ localSourceDir: 7 }).localSourceDir).toBeNull()
  })

  it('opens the reader at 1:1 on a fresh profile', () => {
    expect(validateSettings(null).reader.fit).toBe('original')
    expect(DEFAULT_SETTINGS.reader.fit).toBe('original')
  })

  it('falls back to 1:1 for a fit value the reader does not define', () => {
    expect(validateSettings({ reader: { fit: 'stretch' } }).reader.fit).toBe('original')
  })

  it('defaults brightness to 100 and holds it inside 30..100', () => {
    expect(validateSettings(null).reader.brightness).toBe(100)
    expect(validateSettings({ reader: { brightness: 12 } }).reader.brightness).toBe(30)
    expect(validateSettings({ reader: { brightness: 400 } }).reader.brightness).toBe(100)
    expect(validateSettings({ reader: { brightness: 'dim' } }).reader.brightness).toBe(100)
  })

  it('defaults the reader chrome to the shipped surface and snaps to the ladder (FR-RDR-52)', () => {
    expect(validateSettings(null).reader.controlsAlpha).toBe(100)
    expect(DEFAULT_SETTINGS.reader.controlsAlpha).toBe(100)
    expect(validateSettings({ reader: { controlsAlpha: 70 } }).reader.controlsAlpha).toBe(70)
    // A hand-edited value becomes the nearest step rather than an opacity nothing can draw.
    expect(validateSettings({ reader: { controlsAlpha: 91 } }).reader.controlsAlpha).toBe(85)
    expect(validateSettings({ reader: { controlsAlpha: 12 } }).reader.controlsAlpha).toBe(50)
    expect(validateSettings({ reader: { controlsAlpha: 400 } }).reader.controlsAlpha).toBe(100)
    expect(validateSettings({ reader: { controlsAlpha: 'ghost' } }).reader.controlsAlpha).toBe(100)
  })

  it('defaults the pages to their own colours and only accepts a known filter (FR-RDR-46)', () => {
    expect(validateSettings(null).reader.colourFilter).toBe('none')
    expect(DEFAULT_SETTINGS.reader.colourFilter).toBe('none')
    for (const value of ['gray', 'invert', 'night']) {
      expect(validateSettings({ reader: { colourFilter: value } }).reader.colourFilter).toBe(value)
    }
    // A typo must not leave the reader on a filter nobody chose.
    expect(validateSettings({ reader: { colourFilter: 'grayscale' } }).reader.colourFilter).toBe('none')
    expect(validateSettings({ reader: { colourFilter: 7 } }).reader.colourFilter).toBe('none')
    expect(validateSettings({ reader: { colourFilter: null } }).reader.colourFilter).toBe('none')
  })

  it('keeps the screen awake by default and accepts an explicit off', () => {
    expect(validateSettings(null).reader.keepAwake).toBe(true)
    expect(validateSettings({ reader: { keepAwake: false } }).reader.keepAwake).toBe(false)
    expect(validateSettings({ reader: { keepAwake: 'yes' } }).reader.keepAwake).toBe(true)
  })

  it('drops the retired pages-ahead key instead of storing it', () => {
    // The reader now always preloads DEFAULT_PRELOAD_PAGES; a file written by an older build
    // must not smuggle the old steering wheel back into the validated settings.
    const out = validateSettings({ reader: { preloadPages: 3 } })
    expect(out.reader).not.toHaveProperty('preloadPages')
  })

  it('caps the page column at 40..100 % and repairs a stored outlier (FR-RDR-43)', () => {
    expect(validateSettings(null).reader.maxPageWidth).toBe(100)
    expect(validateSettings({ reader: { maxPageWidth: 10 } }).reader.maxPageWidth).toBe(40)
    expect(validateSettings({ reader: { maxPageWidth: 250 } }).reader.maxPageWidth).toBe(100)
    expect(validateSettings({ reader: { maxPageWidth: 72.6 } }).reader.maxPageWidth).toBe(73)
    expect(clampMaxPageWidth(Number.NaN)).toBe(MAX_PAGE_WIDTH_MAX)
  })

  it('keeps the shell zoom inside 80..150 % and rounds to whole percent (D-71)', () => {
    expect(validateSettings(null).uiZoom).toBe(1)
    expect(validateSettings({ uiZoom: 1.25 }).uiZoom).toBe(1.25)
    expect(validateSettings({ uiZoom: 0.9 }).uiZoom).toBe(0.9)
    // Below 80 % the scaled UI stops being readable; above 150 % the header stops looking native.
    expect(validateSettings({ uiZoom: 0.4 }).uiZoom).toBe(0.8)
    expect(validateSettings({ uiZoom: 9 }).uiZoom).toBe(UI_ZOOM_MAX)
    expect(clampUiZoom(1.234)).toBe(1.23)
    expect(clampUiZoom(0.5)).toBe(0.8)
    expect(clampUiZoom(Number.NaN)).toBe(1)
    expect(clampUiZoom(Number.POSITIVE_INFINITY)).toBe(1)
  })

  it('drops unknown keys and repairs individual bad values', () => {
    const out = validateSettings({ sidebarCollapsed: 'yes', nonsense: 1, reader: { brightness: 'bright' } })
    expect(out).not.toHaveProperty('nonsense')
    expect(out.sidebarCollapsed).toBe(DEFAULT_SETTINGS.sidebarCollapsed)
    expect(out.reader.brightness).toBe(DEFAULT_SETTINGS.reader.brightness)
  })

  it('defaults the page surface to the themed background (FR-RDR-04 polish)', () => {
    expect(validateSettings(null).reader.background).toBe('default')
    expect(validateSettings(null).reader.backgroundCustom).toBe(DEFAULT_SETTINGS.reader.backgroundCustom)
  })

  it('keeps the four presets and migrates the old dark/light values', () => {
    for (const background of ['default', 'black', 'light', 'sepia', 'custom'] as const) {
      expect(validateSettings({ reader: { background } }).reader.background).toBe(background)
    }
    // `dark` was the old default and meant "use the themed surface"; `light` is still a preset.
    expect(validateSettings({ reader: { background: 'dark' } }).reader.background).toBe('default')
    expect(validateSettings({ reader: { background: 'light' } }).reader.background).toBe('light')
    expect(validateSettings({ reader: { background: 'purple' } }).reader.background).toBe('default')
  })

  it('normalises a custom surface and refuses an unsafe one', () => {
    expect(validateSettings({ reader: { backgroundCustom: '#11223380' } }).reader.backgroundCustom).toBe(
      'rgba(17, 34, 51, 0.502)'
    )
    expect(validateSettings({ reader: { backgroundCustom: 'red; display: none' } }).reader.backgroundCustom).toBe(
      DEFAULT_SETTINGS.reader.backgroundCustom
    )
  })
})

describe('validateSettings — the queue preferences (FR-SET-04)', () => {
  it('starts with two at a time, no auto-download, files kept, no compression', () => {
    expect(validateSettings({}).downloads).toEqual({
      maxConcurrent: 2,
      maxSourcesInParallel: 6,
      autoDownloadNext: false,
      keepAfterRead: true,
      compress: false,
      nextWhileReading: 0,
      autoDeleteAfterRead: false,
      keepLastPerManga: 0,
      storageCapMb: 0,
      dataSaver: false
    })
  })

  it('keeps a data saver the user chose, and rejects anything but a boolean', () => {
    expect(validateSettings({ downloads: { dataSaver: true } }).downloads.dataSaver).toBe(true)
    expect(validateSettings({ downloads: { dataSaver: 'on' } }).downloads.dataSaver).toBe(false)
  })

  it('accepts the AMOLED theme and falls back on an unknown one (FR-SET-10)', () => {
    expect(validateSettings({ theme: 'amoled' }).theme).toBe('amoled')
    expect(validateSettings({ theme: 'neon' }).theme).toBe('dark')
  })

  it('keeps a concurrency the user chose inside 1..8', () => {
    expect(validateSettings({ downloads: { maxConcurrent: 5 } }).downloads.maxConcurrent).toBe(5)
    expect(validateSettings({ downloads: { maxConcurrent: 0 } }).downloads.maxConcurrent).toBe(1)
    expect(validateSettings({ downloads: { maxConcurrent: 40 } }).downloads.maxConcurrent).toBe(8)
    expect(validateSettings({ downloads: { maxConcurrent: 2.7 } }).downloads.maxConcurrent).toBe(2)
    expect(validateSettings({ downloads: { maxConcurrent: 'many' } }).downloads.maxConcurrent).toBe(2)
  })

  it('clamps the smart-download numbers and defaults them off (FR-DL-09)', () => {
    expect(validateSettings(null).downloads).toMatchObject({
      nextWhileReading: 0,
      autoDeleteAfterRead: false,
      keepLastPerManga: 0,
      storageCapMb: 0
    })
    expect(validateSettings({ downloads: { nextWhileReading: 3 } }).downloads.nextWhileReading).toBe(3)
    expect(validateSettings({ downloads: { nextWhileReading: 99 } }).downloads.nextWhileReading).toBe(10)
    expect(validateSettings({ downloads: { nextWhileReading: -2 } }).downloads.nextWhileReading).toBe(0)
    expect(validateSettings({ downloads: { keepLastPerManga: 12 } }).downloads.keepLastPerManga).toBe(12)
    expect(validateSettings({ downloads: { keepLastPerManga: 5000 } }).downloads.keepLastPerManga).toBe(1000)
    expect(validateSettings({ downloads: { storageCapMb: 2048 } }).downloads.storageCapMb).toBe(2048)
    expect(validateSettings({ downloads: { storageCapMb: -1 } }).downloads.storageCapMb).toBe(0)
    expect(validateSettings({ downloads: { autoDeleteAfterRead: 'yes' } }).downloads.autoDeleteAfterRead).toBe(false)
  })

  it('keeps source parallelism inside the engine range 1..20, default 6', () => {
    expect(validateSettings({ downloads: { maxSourcesInParallel: 12 } }).downloads.maxSourcesInParallel).toBe(12)
    expect(validateSettings({ downloads: { maxSourcesInParallel: 0 } }).downloads.maxSourcesInParallel).toBe(1)
    expect(validateSettings({ downloads: { maxSourcesInParallel: 40 } }).downloads.maxSourcesInParallel).toBe(20)
    expect(validateSettings({ downloads: { maxSourcesInParallel: 4.7 } }).downloads.maxSourcesInParallel).toBe(4)
    expect(validateSettings({}).downloads.maxSourcesInParallel).toBe(6)
  })

  it('reads the two paths as real booleans, not truthy strings', () => {
    const on = validateSettings({ downloads: { autoDownloadNext: true, compress: true } }).downloads
    expect(on.autoDownloadNext).toBe(true)
    expect(on.compress).toBe(true)
    expect(validateSettings({ downloads: { keepAfterRead: 'no' } }).downloads.keepAfterRead).toBe(true)
    expect(validateSettings({ downloads: { keepAfterRead: false } }).downloads.keepAfterRead).toBe(false)
  })
})
