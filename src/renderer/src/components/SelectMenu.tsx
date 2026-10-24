import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

export interface SelectMenuOption<T extends string> {
  value: T
  label: string
}

interface SelectMenuProps<T extends string> {
  value: T
  options: readonly SelectMenuOption<T>[]
  onChange: (next: T) => void
  /** Accessible name, announced before the current value. */
  label: string
  /** Base `data-testid`: the trigger takes it, the panel `${testId}-menu`, options `${testId}-option-${value}`. */
  testId: string
  /**
   * Which edge the panel hangs from. `right` (the default) suits controls at the end of a bar;
   * a control near the left edge needs `left`, or a wide panel grows off the layout.
   */
  align?: 'left' | 'right'
  /** Extra trigger classes: width caps and truncation for long values. */
  triggerClassName?: string
}

/**
 * A single-choice menu with a panel we control.
 *
 * The native `<select>` was replaced because of two things the owner can see: Chromium pins its
 * arrow to the far right of the box, so it never sits beside the value, and the popup is an OS
 * menu that cannot be styled at all. This is the ARIA combobox pattern instead: focus stays on
 * the trigger and `aria-activedescendant` names the highlighted row, so arrow keys work without
 * moving focus into the list, and Escape always lands back on the trigger.
 *
 * The panel is only in the DOM while open. It used to stay mounted as `invisible` so it could
 * fade in and out, but `visibility: hidden` still contributes to scrollable overflow: the
 * Browse filter panel's Creators list is ~300 rows, and its closed panel stretched the screen's
 * scroll area from ~2.4k to 11.7k pixels — a long, empty scroll below the pagination. The CSS
 * entrance animation gives the same feel without the layout debt.
 */
export function SelectMenu<T extends string>({
  value,
  options,
  onChange,
  label,
  testId,
  align = 'right',
  triggerClassName = ''
}: SelectMenuProps<T>) {
  const [open, setOpen] = useState(false)
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  )
  const [active, setActive] = useState(selectedIndex)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const baseId = useId()
  const listId = `${baseId}-listbox`
  const labelId = `${baseId}-label`
  const current = options[selectedIndex]

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  function openMenu(): void {
    setActive(selectedIndex)
    setOpen(true)
  }

  function commit(next: T): void {
    onChange(next)
    setOpen(false)
    triggerRef.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault()
        openMenu()
      }
      return
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActive((index) => (index + 1) % options.length)
        break
      case 'ArrowUp':
        event.preventDefault()
        setActive((index) => (index - 1 + options.length) % options.length)
        break
      case 'Home':
        event.preventDefault()
        setActive(0)
        break
      case 'End':
        event.preventDefault()
        setActive(options.length - 1)
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        commit(options[active].value)
        break
      case 'Escape':
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
        break
      case 'Tab':
        setOpen(false)
        break
    }
  }

  return (
    <div ref={rootRef} onKeyDown={onKeyDown} className="relative">
      <span id={labelId} className="sr-only">
        {label}
      </span>

      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelId}
        aria-activedescendant={open ? `${listId}-${options[active].value}` : undefined}
        data-testid={testId}
        data-value={value}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`hit-target inline-flex max-w-[22rem] cursor-pointer items-center gap-1.5 rounded-pill border border-border bg-surface py-2 pl-3 pr-2.5 text-sm text-text transition-colors hover:border-accent focus:border-accent focus:outline-none ${triggerClassName}`}
      >
        <span className="truncate">{current.label}</span>
        <ChevronDown
          aria-hidden="true"
          className={`size-3.5 text-text-muted transition-transform duration-150 motion-reduce:transition-none ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          data-testid={`${testId}-menu`}
          className={`absolute top-full z-20 mt-1.5 max-h-[min(18rem,50vh)] w-max min-w-full max-w-[min(34rem,calc(100vw-4rem))] animate-[menu-in_120ms_ease-out] overflow-y-auto overscroll-contain rounded-card border border-border bg-surface-raised p-1 shadow-xl ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value
            const isActive = index === active
            return (
              <li key={`${option.value}-${index}`} role="none">
                <button
                  type="button"
                  role="option"
                  id={`${listId}-${option.value}`}
                  aria-selected={isSelected}
                  tabIndex={-1}
                  data-testid={`${testId}-option-${option.value}`}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => commit(option.value)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-6 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-active-tint text-accent'
                      : 'text-text-muted hover:bg-hover-tint hover:text-text'
                  }`}
                >
                  <span className="min-w-0 truncate">{option.label}</span>
                  {isSelected ? (
                    <Check aria-hidden="true" className="size-3.5 shrink-0" />
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
