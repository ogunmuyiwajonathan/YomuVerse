import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { reportFailure } from '@/lib/errors'

interface ExtensionIconProps {
  pkgName: string
  name: string
  className?: string
}

/**
 * Module-level cache shared by every row and every visit: icons never change for a given
 * package version, so fetching one twice is pure waste. A `null` entry is a real answer ("this
 * store ships no icon") and stops the row from retrying on every re-render.
 */
const cache = new Map<string, string | null>()
const inflight = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Extension artwork, fetched through main (the engine's BASIC_AUTH blocks a plain `<img>`).
 *
 * Loading is deferred until the row is near the viewport: the catalogue holds 1,435 rows but
 * only the visible page should cost a round trip. The initial letter stands in until then, and
 * stays if the store has no icon.
 */
export function ExtensionIcon({ pkgName, name, className = '' }: ExtensionIconProps) {
  const src = useSyncExternalStore(subscribe, () => cache.get(pkgName) ?? null)
  const [near, setNear] = useState(
    () => cache.has(pkgName) || typeof IntersectionObserver === 'undefined'
  )
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (near) return
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true)
          observer.disconnect()
        }
      },
      { rootMargin: '240px' }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [near])

  useEffect(() => {
    if (!near || cache.has(pkgName)) return
    let pending = inflight.get(pkgName)
    if (!pending) {
      pending = window.api
        .extensionsIcon(pkgName)
        .then((url) => {
          cache.set(pkgName, url)
        })
        .catch((cause: unknown) => {
          // A missing icon is cosmetic; keep the letter and do not retry this session.
          reportFailure(`extensions:icon ${pkgName}`, cause)
          cache.set(pkgName, null)
        })
        .finally(() => {
          inflight.delete(pkgName)
          emit()
        })
      inflight.set(pkgName, pending)
    }
  }, [near, pkgName])

  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-testid={`extension-icon-${pkgName}`}
      data-loaded={src !== null}
      className={`grid size-9 shrink-0 place-items-center overflow-hidden rounded-card bg-surface text-sm font-semibold text-text-muted ${className}`}
    >
      {src !== null ? (
        <img
          src={src}
          alt=""
          draggable={false}
          className="size-full object-cover"
          onError={() => {
            cache.set(pkgName, null)
            emit()
          }}
        />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  )
}
