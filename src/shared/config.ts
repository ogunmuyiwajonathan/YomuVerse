/**
 * Build-time configuration and flags (SRS §8.4).
 * Shared by the main and renderer processes — it must stay free of Node and DOM APIs.
 */

export const APP_NAME = 'YomuVerse'

/**
 * The sidebar / top-bar surface colour, as a literal for the main process.
 *
 * It MUST stay in step with `--color-surface` in `src/renderer/src/index.css`, because
 * `titleBarOverlay.color` is drawn by Windows on top of the renderer's own header. Keeping
 * one exported constant is what stops the caption strip from drifting a shade away from the
 * bar behind it (D-43).
 */
export const SURFACE_HEX = '#0B1533'

/**
 * Height of the renderer header AND of the native caption strip, in px (D-43).
 *
 * Owner 2026-11-27: 90 % of the original 64 px (57.6, rounded to 58) so the manga reader gives
 * six more pixels to the pages. This single number drives `titleBarOverlay.height`, `WindowBar`,
 * the sidebar's logo strip and the reader's own bar, so none of them can drift apart.
 */
export const TOP_BAR_PX = 58

/**
 * Width the caption buttons (minimise / maximise / close) occupy at the top-right, in px (D-43).
 * `WindowBar` hard-reserves it; no screen may place content there, because a CDP screenshot
 * cannot show the native buttons and would hide the collision (D-60).
 */
export const CAPTION_RESERVE_PX = 160

/** Community UI is a mock demo. Off in every real build (SRS 4.17, FR-COM-03). */
export const FEATURE_COMMUNITY = false

/**
 * Discover is a Browse tab fed by AniList (Stage 4.5, D-67/D-68). On since the real main-process
 * provider landed: with the flag off, Browse renders exactly as before and the demo lives only on
 * `/dev/discover-fixture`.
 */
export const FEATURE_DISCOVER = true

/** Adult content is off until the user confirms (SRS 4.15, FR-NSFW-01). */
export const ADULT_DEFAULT = false

/** JVM heap ceiling for the engine, in megabytes (SYS-02b). */
export const ENGINE_MAX_HEAP_MB = 1024

/**
 * The engine is pinned (SYS-14). Upgrades are deliberate, never automatic: re-run the
 * Stage 1a VERIFY checks, update docs/engine-api-notes.md, back up engine data first.
 */
export const ENGINE_VERSION = 'v2.4.2366'
export const ENGINE_JAR = `Suwayomi-Server-${ENGINE_VERSION}.jar`
export const ENGINE_SHA256 = 'af9feb20af9d7ebe9e30769e6c6ebc7fc7ab1c447388d42e0280b1da5fe07bfd'
/** Exact byte size of the pinned artifact; a cheap pre-check before the full SHA256. */
export const ENGINE_SIZE_BYTES = 182_952_426
/** Folder under the Data dir that holds the engine's rootDir (database, extensions, logs). */
export const ENGINE_DATA_DIR = 'engine'

/** Fixed while the engine is disabled, replaced by the live port in Stage 1b. */
export const ENGINE_DEV_PORT = 4571

/** Engine-ready budget (NFR-01, D-19). */
export const ENGINE_READY_TIMEOUT_MS = 60_000

/**
 * How long a screen may sit on its skeleton before it admits something is wrong and offers
 * Retry (owner request: 10–15 s). A skeleton with no end is the worst feedback there is; this
 * is the point where "loading" becomes "stuck".
 */
export const SCREEN_LOAD_TIMEOUT_MS = 15_000

/**
 * The same budget while the ENGINE itself is still booting.
 *
 * Measured on this machine: a cold start takes ~18 s (JVM + migrations + extensions), so a
 * 15 s Retry there would fire on every healthy launch and invite the owner to restart an engine
 * that was about to be ready. 20 s still bounds the wait without punishing a normal start.
 */
export const ENGINE_BOOT_TIMEOUT_MS = 20_000
