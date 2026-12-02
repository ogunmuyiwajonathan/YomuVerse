/**
 * Global shortcut registry (SRS §9) plus the FR-SET-03 binding layer: canonical
 * serialize/parse of stored override strings, resolution over the defaults, and the
 * conflict check the rebind UI (slice A2) needs. `settings.json`'s `shortcuts` map
 * holds only the user's deviations; an empty map means these defaults are in force.
 */

export interface Shortcut {
  readonly id: string
  /** Canonical form shown in the UI, e.g. "Ctrl+B". */
  readonly label: string
  readonly ctrl: boolean
  readonly shift: boolean
  readonly alt: boolean
  readonly key: string
}

export const GLOBAL_SHORTCUTS: readonly Shortcut[] = [
  { id: 'nav.library', label: 'Ctrl+1', ctrl: true, shift: false, alt: false, key: '1' },
  { id: 'nav.browse', label: 'Ctrl+2', ctrl: true, shift: false, alt: false, key: '2' },
  { id: 'nav.updates', label: 'Ctrl+3', ctrl: true, shift: false, alt: false, key: '3' },
  { id: 'nav.recent', label: 'Ctrl+4', ctrl: true, shift: false, alt: false, key: '4' },
  { id: 'nav.downloads', label: 'Ctrl+5', ctrl: true, shift: false, alt: false, key: '5' },
  { id: 'nav.extensions', label: 'Ctrl+6', ctrl: true, shift: false, alt: false, key: '6' },
  { id: 'nav.novels', label: 'Ctrl+7', ctrl: true, shift: false, alt: false, key: '7' },
  { id: 'nav.settings', label: 'Ctrl+,', ctrl: true, shift: false, alt: false, key: ',' },
  { id: 'nav.quickSearch', label: 'Ctrl+K', ctrl: true, shift: false, alt: false, key: 'k' },
  { id: 'nav.toggleSidebar', label: 'Ctrl+B', ctrl: true, shift: false, alt: false, key: 'b' }
]

export function matchesShortcut(e: KeyboardEvent, s: Shortcut): boolean {
  return (
    e.ctrlKey === s.ctrl &&
    e.shiftKey === s.shift &&
    e.altKey === s.alt &&
    e.key.toLowerCase() === s.key.toLowerCase()
  )
}

/* -------------------------------------------------------------------------- */
/* Binding layer (FR-SET-03): parse/serialize the stored override strings,     */
/* resolve them over the defaults, and detect conflicts for the A2 rebind UI.  */
/* -------------------------------------------------------------------------- */

/** A chord without a registry id — what `parseBinding` produces. */
export interface ParsedBinding {
  readonly ctrl: boolean
  readonly shift: boolean
  readonly alt: boolean
  /** Lower-case for single characters ("k"), as typed for named keys ("Escape"). */
  readonly key: string
  /** Canonical display form, e.g. "Ctrl+Shift+K". */
  readonly label: string
}

/**
 * The one place labels and stored strings are built, so every surface (sidebar tooltip,
 * `?` overlay, rebind board) shows the same chord: modifiers in the fixed order
 * Ctrl, Alt, Shift, then the key — single characters upper-cased, named keys as stored.
 */
export function bindingLabel(ctrl: boolean, shift: boolean, alt: boolean, key: string): string {
  const parts: string[] = []
  if (ctrl) parts.push('Ctrl')
  if (alt) parts.push('Alt')
  if (shift) parts.push('Shift')
  parts.push(key.length === 1 ? key.toUpperCase() : key)
  return parts.join('+')
}

/** Canonical string for a chord, e.g. `{ ctrl: true, shift: true, key: 'k' }` → `"Ctrl+Shift+K"`. */
export function serializeBinding(binding: {
  readonly ctrl: boolean
  readonly shift: boolean
  readonly alt: boolean
  readonly key: string
}): string {
  return bindingLabel(binding.ctrl, binding.shift, binding.alt, binding.key)
}

/**
 * Canonical string → chord. Returns null for anything structurally wrong: no key part,
 * a token that is not a known modifier in a non-final position, an empty token, or a bare
 * key with no modifier at all (a global shortcut must chord — a plain key would fire on
 * every keystroke). Single-character keys are stored lower-case so `"ctrl+k"`, `"Ctrl+K"`
 * and `"CTRL+k"` all resolve to the same binding and the same label.
 */
export function parseBinding(str: string): ParsedBinding | null {
  const parts = str.split('+').map((part) => part.trim())
  // At least one modifier plus one key; "" / "K" / "Ctrl+" / "+K" all fail here.
  if (parts.length < 2) return null
  if (parts.some((part) => part === '')) return null

  let ctrl = false
  let shift = false
  let alt = false
  let sawModifier = false
  for (let i = 0; i < parts.length - 1; i += 1) {
    const token = parts[i].toLowerCase()
    if (token === 'ctrl' || token === 'control') ctrl = true
    else if (token === 'shift') shift = true
    else if (token === 'alt') alt = true
    else return null
    sawModifier = true
  }
  if (!sawModifier) return null

  const rawKey = parts[parts.length - 1]
  const key = rawKey.length === 1 ? rawKey.toLowerCase() : rawKey
  return { ctrl, shift, alt, key, label: bindingLabel(ctrl, shift, alt, key) }
}

/**
 * The registry with the user's overrides applied: an entry whose id is in `overrides`
 * and whose string parses wins; every other entry (including unknown ids and unparseable
 * values in `overrides`) stays at its default. Order always matches `GLOBAL_SHORTCUTS`.
 */
export function resolveShortcuts(overrides: Record<string, string>): Shortcut[] {
  return GLOBAL_SHORTCUTS.map((base) => {
    const raw = overrides[base.id]
    if (typeof raw !== 'string') return base
    const parsed = parseBinding(raw)
    if (parsed === null) return base
    return {
      id: base.id,
      label: parsed.label,
      ctrl: parsed.ctrl,
      shift: parsed.shift,
      alt: parsed.alt,
      key: parsed.key
    }
  })
}

/**
 * The entry already bound to `candidate`'s exact chord, ignoring `exceptId` (the shortcut
 * being edited — re-saving its own chord is not a conflict). Key compare is case-insensitive;
 * every modifier must match, so Ctrl+Shift+B and Ctrl+B are different chords.
 */
export function findConflict(
  list: readonly Shortcut[],
  candidate: { readonly ctrl: boolean; readonly shift: boolean; readonly alt: boolean; readonly key: string },
  exceptId: string
): Shortcut | null {
  return (
    list.find(
      (s) =>
        s.id !== exceptId &&
        s.ctrl === candidate.ctrl &&
        s.shift === candidate.shift &&
        s.alt === candidate.alt &&
        s.key.toLowerCase() === candidate.key.toLowerCase()
    ) ?? null
  )
}

/** Display label for one registry id in a resolved list, with an optional default fallback. */
export function shortcutLabelFor(
  id: string,
  resolved: readonly Shortcut[],
  fallback?: string
): string | undefined {
  return resolved.find((s) => s.id === id)?.label ?? fallback
}
