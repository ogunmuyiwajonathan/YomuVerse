import { SettingsBoard } from './SettingsBoard'

/**
 * A board that exists in the SRS but has no consumer in this build yet.
 *
 * The alternative — shipping the switches — would write settings nothing reads, which looks
 * finished and does nothing. One honest card is cheaper to trust than a dead control.
 */
export function NotInBuildBoard({
  title,
  description,
  planned
}: {
  readonly title: string
  readonly description: string
  readonly planned: string
}) {
  return (
    <SettingsBoard title={title} description={description}>
      <div className="rounded-card border border-border bg-surface-raised p-4">
        <p className="text-sm font-medium">Not in this build</p>
        <p className="mt-1 max-w-prose text-xs text-text-muted">{planned}</p>
      </div>
    </SettingsBoard>
  )
}
