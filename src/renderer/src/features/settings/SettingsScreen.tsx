import { useState } from 'react'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { TopBar } from '@/components/TopBar'
import { useSettings } from '@/store/settings'

/**
 * FR-SET-01 (Content section only, for now) and FR-NSFW-05/07.
 *
 * Stage 2 needs exactly one thing here: the place the 18+ gate points at. The Details screen tells
 * a locked title to turn "Show adult content" on in Setup or Settings, so Settings has to offer it.
 * The rest of the sections belong to Stage 7 and are listed as such rather than shipped as dead
 * switches.
 *
 * The lock is deliberately asymmetric: turning the setting ON asks for confirmation, turning it OFF
 * is one click with no dialog. A confirmation on the way out would make re-locking harder than
 * unlocking, which is the wrong way round for the person who needs it.
 */
export function SettingsScreen() {
  const showAdultContent = useSettings((state) => state.showAdultContent)
  const adultConfirmedAt = useSettings((state) => state.adultConfirmedAt)
  const setShowAdultContent = useSettings((state) => state.setShowAdultContent)
  const [confirming, setConfirming] = useState(false)

  const confirmedDate = adultConfirmedAt ? new Date(adultConfirmedAt) : null
  const confirmedLabel =
    confirmedDate && !Number.isNaN(confirmedDate.getTime())
      ? confirmedDate.toLocaleDateString()
      : null

  return (
    <>
      <TopBar title="Settings" />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-6 py-6">
          <p className="text-sm text-text-muted">
            Preferences that apply to the whole app. Reading, downloads and appearance arrive in a
            later stage.
          </p>

          <section className="mt-5 space-y-3" aria-label="Content">
            <h2 className="text-xs font-semibold tracking-wide text-text-subtle uppercase">Content</h2>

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
                    Off by default. Turning it on asks you to confirm that you are an adult. Turning
                    it off hides adult extensions, sources and titles again straight away.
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
          </section>

          <section className="mt-8 space-y-2" aria-label="Coming later">
            <h2 className="text-xs font-semibold tracking-wide text-text-subtle uppercase">
              Not in this build
            </h2>
            <p className="text-xs text-text-muted">
              Appearance, reading, downloads, updates and shortcuts are Stage 7. They are listed in
              the stage tracker, not shown here as switches that would do nothing.
            </p>
          </section>
        </div>
      </div>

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
    </>
  )
}
