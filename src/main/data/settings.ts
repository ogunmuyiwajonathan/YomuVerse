/**
 * `settings.json` file I/O entry point (Stage 1b, DAT-03).
 *
 * The schema, defaults and validation live in `@shared/settings` so main, preload and
 * renderer share one contract. This module only re-exports it; the read/write helpers
 * live in `dataLocation.ts`.
 */

export * from '@shared/settings'
