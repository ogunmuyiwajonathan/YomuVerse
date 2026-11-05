import type { ReactNode } from 'react'

/**
 * The heading every Settings board shares: one h2, one plain sentence about what the board is
 * for, then the controls. Keeping it here is what makes the six boards look like one screen.
 */
export function SettingsBoard({
  title,
  description,
  children
}: {
  readonly title: string
  readonly description: string
  readonly children: ReactNode
}) {
  return (
    <section aria-label={title} data-testid={`settings-board-${title.toLowerCase()}`}>
      <header>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 max-w-prose text-sm text-text-muted">{description}</p>
      </header>
      <div className="mt-5 space-y-3">{children}</div>
    </section>
  )
}
