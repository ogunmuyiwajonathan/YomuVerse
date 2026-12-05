import { useState } from 'react'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useSettings } from '@/store/settings'

import { SettingsBoard } from './SettingsBoard'

/**
 * FR-SET-05 and FR-NSFW-05/07.
 *
 * Stage 2 needed exactly one thing here: the place the 18+ gate points at. The Details screen
 * tells a locked title to turn "Show adult content" on in Setup or Settings, so Settings has to
 * offer it. It is the part of this board that has a shipped consumer today; blur-18+-covers is
 * named in FR-SET-05 but is not wired, so it is not shown as a switch that would do nothing.
 * Incognito reading, unlike that, is wired end to end (FR-LIB-08): the switch here, the chip on
 * the Library and the pill in the reader all read and write the same flag.
 *
 * The lock is deliberately asymmetric: turning the setting ON asks for confirmation, turning it
 * OFF is one click with no dialog. A confirmation on the way out would make re-locking harder
 * than unlocking, which is the wrong way round for the person who needs it.
 */
export function ContentSettingsBoard() {
  const showAdultContent = useSettings((state) => state.showAdultContent)
  const adultConfirmedAt = useSettings((state) => state.adultConfirmedAt)
  const setShowAdultContent = useSettings((state) => state.setShowAdultContent)
  const discoveryEnabled = useSettings((state) => state.discoveryEnabled)
  const setDiscoveryEnabled = useSettings((state) => state.setDiscoveryEnabled)
  const incognito = useSettings((state) => state.incognito)
  const setIncognito = useSettings((state) => state.setIncognito)
  const incognitoOnLaunch = useSettings((state) => state.incognitoOnLaunch)
  const setIncognitoOnLaunch = useSettings((state) => state.setIncognitoOnLaunch)
  const [confirming, setConfirming] = useState(false)

  const confirmedDate = adultConfirmedAt ? new Date(adultConfirmedAt) : null
  const confirmedLabel =
    confirmedDate && !Number.isNaN(confirmedDate.getTime())
      ? confirmedDate.toLocaleDateString()
      : null

  return (
    <SettingsBoard
      title="Content"
      description="What YomuVerse is allowed to show you. These choices apply to every source and every screen."
    >
      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-discovery-section">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            data-testid="settings-discovery-toggle"
            type="checkbox"
            checked={discoveryEnabled}
            onChange={(event) => void setDiscoveryEnabled(event.target.checked)}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">Online discovery</span>
            <span className="mt-1 block text-xs text-text-muted">
              Lists popular manga from AniList in Browse → Discover. Your search terms and IP
              address reach AniList; your library, reading history and sources never do. Off means
              no request of any kind is made.
            </span>
          </span>
        </label>
      </div>

      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-adult-section">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            data-testid="settings-adult-toggle"
            type="checkbox"
            checked={showAdultContent}
            onChange={(event) => {
              if (event.target.checked) {
                setConfirming(true)
                return
              }
              void setShowAdultContent(false)
            }}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">Show 18+ content</span>
            <span className="mt-1 block text-xs text-text-muted">
              Off by default. Turning it on asks you to confirm that you are an adult. Turning it
              off hides adult extensions, sources and titles again straight away.
            </span>
            {confirmedLabel ? (
              <span
                data-testid="settings-adult-confirmed-at"
                className="mt-2 block text-xs text-text-subtle"
              >
                Adult content last confirmed on {confirmedLabel}.
              </span>
            ) : null}
          </span>
        </label>

        {showAdultContent ? (
          <p data-testid="settings-adult-on" className="mt-3 text-xs text-warning">
            18+ content is visible in Extensions, Browse and Details.
          </p>
        ) : null}
      </div>

      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-incognito-section">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            data-testid="settings-incognito-toggle"
            type="checkbox"
            checked={incognito}
            onChange={(event) => void setIncognito(event.target.checked)}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">Incognito reading</span>
            <span className="mt-1 block text-xs text-text-muted">
              While on, the reader keeps nothing: no resume point, no Recent entry and no
              statistics. The Library chip shows the same switch, and a pill marks the reader
              while it is on.
            </span>
          </span>
        </label>

        <label className="mt-3 flex cursor-pointer items-start gap-3 border-t border-white/5 pt-3">
          <input
            data-testid="settings-incognito-launch-toggle"
            type="checkbox"
            checked={incognitoOnLaunch}
            onChange={(event) => void setIncognitoOnLaunch(event.target.checked)}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">Start in Incognito</span>
            <span className="mt-1 block text-xs text-text-muted">
              Turns the same Incognito switch on at every launch. It is not a second privacy
              mode: the chip, the reader pill and what is kept are exactly the same, and you can
              still turn it off for the session.
            </span>
          </span>
        </label>
      </div>

      <p className="text-xs text-text-muted">
        Blurring 18+ covers is listed for a later build and is not shown here yet because it is
        not applied by the screens that would use it.
      </p>

      {/* FR-NOV-01 shut down until the GitHub release + auto-updater stage (owner 2026-12-03).
          The Enable Novels switch returns with the section; novelsEnabled is forced off in
          validateSettings so the rail and /novels stay hidden even on older profiles. */}
      <p data-testid="settings-novels-disabled" className="text-xs text-text-muted">
        Novels is temporarily unavailable and will return after the desktop release.
      </p>

      <ConfirmDialog
        open={confirming}
        title="Show 18+ content?"
        description="Adult extensions, sources and titles become visible until you turn this off. YomuVerse records the date you confirmed so the setting can be audited later."
        confirmLabel="I am 18 or older"
        cancelLabel="Cancel"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false)
          void setShowAdultContent(true)
        }}
      />
    </SettingsBoard>
  )
}
