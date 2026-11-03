import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

/**
 * Sources list a dozen translated titles for the same series, which made the description twice as
 * long as the synopsis. They are reference data, not reading matter: closed by default, one click
 * away, and absent entirely when the source does not publish them.
 */
export function AltTitlesBlock({ titles }: { titles: readonly string[] }) {
  const [open, setOpen] = useState(false)

  if (titles.length === 0) return null

  return (
    <div data-testid="details-alt-titles">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="details-alt-titles-list"
        data-testid="details-alt-toggle"
        onClick={() => setOpen((current) => !current)}
        className="hit-target -ml-1 inline-flex cursor-pointer items-center gap-1 rounded-pill px-1 text-xs font-semibold text-text-subtle transition-colors hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Alternative titles
        <ChevronDown
          className={`size-3.5 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <ul
          id="details-alt-titles-list"
          className="mt-2 grid max-w-[68ch] gap-x-6 gap-y-1 sm:grid-cols-2"
        >
          {titles.map((title) => (
            <li key={title} className="flex gap-2 text-sm leading-6 text-text-muted">
              <span aria-hidden="true" className="text-text-subtle">
                •
              </span>
              <span className="min-w-0">{title}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
