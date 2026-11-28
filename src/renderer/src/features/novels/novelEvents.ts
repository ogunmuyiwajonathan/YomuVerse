/**
 * Same-window signals for the Novels section.
 *
 * File imports already refresh the Library screen through `onNovelsImportProgress`. Two things
 * have no such channel, so they use plain DOM events instead: a NovelHub import changing the
 * shelf, and the Sources tab asking the layout to open the NovelHub panel. Same window only —
 * this is renderer state, not a main-process message.
 */

export const NOVEL_SHELF_CHANGED = 'novels:shelf-changed'
export const NOVELHUB_OPEN = 'novels:novelhub-open'

export function announceNovelShelfChange(): void {
  window.dispatchEvent(new Event(NOVEL_SHELF_CHANGED))
}

export function onNovelShelfChange(listener: () => void): () => void {
  window.addEventListener(NOVEL_SHELF_CHANGED, listener)
  return () => window.removeEventListener(NOVEL_SHELF_CHANGED, listener)
}

/** Used by the Sources tab, whose row lives outside the layout that owns the panel. */
export function openNovelHubPanel(): void {
  window.dispatchEvent(new Event(NOVELHUB_OPEN))
}

export function onOpenNovelHubPanel(listener: () => void): () => void {
  window.addEventListener(NOVELHUB_OPEN, listener)
  return () => window.removeEventListener(NOVELHUB_OPEN, listener)
}
