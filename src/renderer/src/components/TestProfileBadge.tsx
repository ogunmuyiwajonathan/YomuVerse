import { useEffect, useState } from 'react'

/**
 * The throwaway-profile marker (owner, 2026-12-07).
 *
 * A test profile exists so the first-run wizard and the tour can be walked on a clean slate
 * without touching the real library. A mode that writes somewhere else must say so on every
 * screen — during setup the shell is not mounted yet, so this lives at the app root and floats
 * over the bottom centre, clear of the toast host and the update icon.
 *
 * `ProfileBadge` is the marked-up half: given a name it renders, given null it renders nothing.
 * `TestProfileBadge` is the one that asks main which profile, if any, this launch is.
 */
export function ProfileBadge({ name }: { name: string | null }) {
  if (name === null) return null
  return (
    <div
      data-testid="test-profile-badge"
      role="status"
      title={`Throwaway test profile. Everything this launch writes lives under %TEMP%\\yomuverse-profiles\\${name}.`}
      className="fixed bottom-2 left-1/2 z-40 -translate-x-1/2 rounded-pill border border-warning/40 bg-warning/15 px-3 py-1 text-[11px] font-semibold tracking-[0.08em] text-warning shadow-lg"
    >
      TEST PROFILE: {name}
    </div>
  )
}

export function TestProfileBadge() {
  const [name, setName] = useState<string | null>(null)
  const [capture, setCapture] = useState(false)
  const [captureKnown, setCaptureKnown] = useState(
    () => typeof window === 'undefined' || !window.api?.appCapture
  )

  useEffect(() => {
    const api = typeof window === 'undefined' ? undefined : window.api
    if (!api?.appProfile) return
    let active = true
    void api
      .appProfile()
      .then((profile) => {
        if (active) setName(profile)
      })
      .catch(() => undefined)
    // Advert capture mode: footage must be clean, so the badge never renders.
    if (api.appCapture) {
      void api
        .appCapture()
        .then((flag) => {
          if (active) setCapture(flag)
        })
        .catch(() => undefined)
        .finally(() => {
          if (active) setCaptureKnown(true)
        })
    }
    return () => {
      active = false
    }
  }, [])

  if (capture || !captureKnown) return null
  return <ProfileBadge name={name} />
}
