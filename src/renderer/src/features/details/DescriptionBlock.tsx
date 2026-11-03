import { useEffect, useRef, useState } from 'react'

/**
 * Long source descriptions are 400-900 characters and used to push the Read button and the
 * chapter list off the first screen. Four lines is enough to recognise a title; the rest is
 * one click away.
 *
 * The toggle only appears when the text actually overflows: a short synopsis should not offer
 * to expand into itself. `scrollHeight` is measured in the clamped state, where `clientHeight`
 * really is the four-line box.
 */
const CLAMP_CLASS = 'line-clamp-4'

export function DescriptionBlock({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const bodyRef = useRef<HTMLParagraphElement | null>(null)

  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const measure = (): void => {
      // While expanded the element is full height, so the comparison would always be false and
      // the "Show less" control would vanish the moment it was used.
      if (expanded) return
      setOverflows(el.scrollHeight > el.clientHeight + 1)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    // The window can widen while the reader is on another screen; the clamp height changes with
    // it, so re-check when the column's width changes too.
    const onResize = (): void => measure()
    window.addEventListener('resize', onResize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [expanded, text])

  return (
    <div data-testid="details-description">
      <p className="text-xs font-semibold text-text-subtle">Description</p>
      <p
        ref={bodyRef}
        id="details-description-body"
        className={`mt-1.5 max-w-[68ch] text-[15px] leading-7 text-text/90 ${
          expanded ? '' : CLAMP_CLASS
        }`}
        data-testid="details-description-text"
        data-expanded={expanded ? 'true' : 'false'}
      >
        {text}
      </p>
      {overflows && (
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
          aria-controls="details-description-body"
          data-testid="details-description-toggle"
          className="hit-target mt-1 cursor-pointer text-xs font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  )
}
