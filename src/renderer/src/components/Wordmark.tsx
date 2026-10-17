import logoMark from '@/assets/logo-mark.png'

/**
 * The sidebar lockup is a component, never an image (FR-NAV-02a, D-08).
 * `<img>` + styled text stays crisp at any DPI and follows the theme.
 * `logo-full.png` is for About and splash only.
 *
 * Sizes are rem-based so the later font-scale setting grows the whole lockup.
 */
export function Wordmark({ collapsed }: { collapsed?: boolean }) {
  // Collapsed rail: the mark only, centred, because the toggle stacks directly beneath it.
  if (collapsed) {
    return (
      <span className="flex flex-col items-center" aria-label="YomuVerse">
        <img src={logoMark} alt="" className="size-9" />
      </span>
    )
  }

  return (
    <span className="flex items-center gap-2">
      <img src={logoMark} alt="" className="size-9 shrink-0" />
      {/* 22px semibold: "Yomu" white, "Verse" in the accent colour. */}
      <span className="truncate text-[1.375rem] leading-none font-semibold tracking-tight">
        Yomu<span className="text-accent">Verse</span>
      </span>
    </span>
  )
}