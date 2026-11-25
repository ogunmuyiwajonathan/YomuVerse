import { useEffect } from 'react'

import { useSettings } from '@/store/settings'

/**
 * FR-SET-09: apply the motion preference globally by tagging the document root.
 *
 * CSS reads `html[data-reduce-motion="true"]` to make shimmer/pulse/fades static; existing
 * `motion-reduce:` utilities and `prefers-reduced-motion` checks still follow the OS, so 'system'
 * leaves those untouched. The override is one attribute, not a change to every component.
 */
export function useApplyReduceMotion(): void {
  const reduceMotion = useSettings((state) => state.reduceMotion)

  useEffect(() => {
    const root = document.documentElement
    if (reduceMotion === 'system') {
      root.removeAttribute('data-reduce-motion')
      return
    }
    root.setAttribute('data-reduce-motion', reduceMotion === 'on' ? 'true' : 'false')
    return () => root.removeAttribute('data-reduce-motion')
  }, [reduceMotion])
}

/** Renderless host so main.tsx has no component declarations (fast-refresh friendly). */
export function MotionRoot(): null {
  useApplyReduceMotion()
  return null
}
