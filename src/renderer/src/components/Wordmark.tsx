import logoMark from '@/assets/logo-mark.png'
import { useRef } from 'react'
import { PanelLeftOpen } from 'lucide-react'
import { RailTooltip } from './RailTooltip'

/**
 * The sidebar lockup is a component, never an image (FR-NAV-02a, D-08).
 * `<img>` + styled text stays crisp at any DPI and follows the theme.
 * `logo-full.png` is for About and splash only.
 *
 * Sizes are rem-based so the later font-scale setting grows the whole lockup.
 *
 * Collapsed rail (D-41): the mark IS the expand control. There is no separate toggle in the
 * rail - the logo crossfades into an "open sidebar" icon on hover or keyboard focus, so the
 * rail never stacks a button under the logo. It is a real `<button>`: reachable with Tab,
 * activated by Enter/Space, and it shows a tooltip and a focus ring.
 */
export function Wordmark({ collapsed, onExpand }: { collapsed?: boolean; onExpand?: () => void }) {
  const openRef = useRef<HTMLButtonElement>(null)

  if (collapsed) {
    return (
      <div className="flex h-16 shrink-0 items-center justify-center">
        <button
          type="button"
          ref={openRef}
          onClick={onExpand}
          aria-label="Open sidebar (Ctrl+B)"
          data-testid="sidebar-open"
          className="app-no-drag group/logo relative flex size-11 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-hover-tint focus-visible:bg-hover-tint"
        >
          {/* The mark fades out as the panel icon fades in; both stay in the DOM for the
              crossfade and only one is ever visible. */}
          <img
            src={logoMark}
            alt=""
            aria-hidden="true"
            data-splash-target="logo"
            className="size-9 transition-opacity duration-150 group-hover/logo:opacity-0 group-focus-visible/logo:opacity-0"
          />
          <PanelLeftOpen
            aria-hidden="true"
            className="absolute size-6 text-text opacity-0 transition-opacity duration-150 group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100"
          />
        </button>
        {/* D-45: the same tooltip component every other rail control uses. It used to be a
            hand-rolled `group-hover/logo:` span, which is how the rail ended up with two
            different looking tooltips. */}
        <RailTooltip triggerRef={openRef} label="Open sidebar" shortcut="Ctrl+B" />
      </div>
    )
  }

  return (
    <span className="flex items-center gap-2">
      <img src={logoMark} alt="" data-splash-target="logo" className="size-9 shrink-0" />
      {/* 22px semibold: "Yomu" white, "Verse" in the accent colour. */}
      <span data-splash-target="wordmark" className="truncate text-[1.375rem] leading-none font-semibold tracking-tight">
        Yomu<span className="text-accent">Verse</span>
      </span>
    </span>
  )
}