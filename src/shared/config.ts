/**
 * Build-time configuration and flags (SRS §8.4).
 * Shared by the main and renderer processes — it must stay free of Node and DOM APIs.
 */

export const APP_NAME = 'YomuVerse'

/** Community UI is a mock demo. Off in every real build (SRS 4.17, FR-COM-03). */
export const FEATURE_COMMUNITY = false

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

/** Fixed while the engine is disabled, replaced by the live port in Stage 1b. */
export const ENGINE_DEV_PORT = 4571

/** Engine-ready budget (NFR-01, D-19). */
export const ENGINE_READY_TIMEOUT_MS = 60_000
