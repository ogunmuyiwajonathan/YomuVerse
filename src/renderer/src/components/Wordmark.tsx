import logoMark from '@/assets/logo-mark.png'

/**
 * The sidebar lockup is a component, never an image (FR-NAV-02a, D-08).
 * `<img>` + styled text stays crisp at any DPI and follows the theme.
 * `logo-full.png` is for About and splash only.
 */
export function Wordmark({ collapsed }: { collapsed?: boolean }) {
  if (collapsed) {
    return (
      <span className="flex items-center justify-center py-3" aria-label="YomuVerse">
        <img src={logoMark} alt="" className="size-7" />
      </span>
    )
  }

  return (
    <span className="flex items-center gap-2 px-3 py-3">
      <img src={logoMark} alt="" className="size-7 shrink-0" />
      <span className="truncate font-semibold tracking-tight">
        Yomu<span className="text-accent">Verse</span>
      </span>
    </span>
  )
}
