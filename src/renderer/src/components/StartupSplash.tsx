import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

import logoMark from '@/assets/logo-mark.png'
import {
  landingTransform,
  SPLASH_TAGLINE,
  SPLASH_TIPS,
  splashStatusLine,
  splashTipIndex,
  type LandingTransform,
  type Rect
} from '@/lib/splash'

/**
 * FR-NAV-14 (D-69/D-100): the engine-status-driven opening overlay.
 *
 * The shell is mounted underneath but unpainted until this overlay resolves, so the first paint
 * is always the splash surface. On hand-off the mark and wordmark are measured against the REAL
 * sidebar targets and glide onto them; nothing is positioned by a guessed viewport offset.
 */
export interface StartupSplashProps {
  readonly leaving: boolean
  readonly reducedMotion: boolean
  readonly elapsedMs: number
  /** DEV preview only: slows every animation so states can be studied. */
  readonly speed?: number
  readonly collapsed?: boolean
}

interface Landing {
  readonly mark: LandingTransform
  readonly word: LandingTransform | null
}

const rectOf = (element: Element | null): Rect | null => {
  if (element === null) return null
  const r = element.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return null
  return { x: r.x, y: r.y, width: r.width, height: r.height }
}

/** Deterministic star positions: no randomness between renders, no canvas needed. */
const STARS = Array.from({ length: 24 }, (_, index) => {
  const hash = (index * 2654435761) % 100000
  return {
    left: 4 + (hash % 92),
    top: 6 + ((hash >> 4) % 74),
    size: index % 5 === 0 ? 2 : 1,
    delay: (index % 8) * 0.45,
    duration: 2.8 + (index % 6) * 0.35
  }
})

function Starfield({ alive, speed }: { readonly alive: boolean; readonly speed: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0" data-testid="splash-stars">
      {STARS.map((star, index) => (
        <motion.span
          key={index}
          className="absolute rounded-full bg-white"
          style={{
            left: `${star.left}%`,
            top: `${star.top}%`,
            width: star.size,
            height: star.size
          }}
          initial={{ opacity: 0.12 }}
          animate={alive ? { opacity: [0.12, 0.75, 0.12] } : { opacity: 0.28 }}
          transition={
            alive
              ? {
                  duration: star.duration / speed,
                  delay: star.delay / speed,
                  repeat: Infinity,
                  ease: 'easeInOut'
                }
              : { duration: 0 }
          }
        />
      ))}
    </div>
  )
}

export function StartupSplash({
  leaving,
  reducedMotion,
  elapsedMs,
  speed = 1,
  collapsed = false
}: StartupSplashProps) {
  const markWrapRef = useRef<HTMLDivElement>(null)
  const wordWrapRef = useRef<HTMLSpanElement>(null)
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState === 'visible')
  const [landing, setLanding] = useState<Landing | null>(null)
  const alive = !leaving && !reducedMotion && pageVisible
  const t = (seconds: number): number => seconds / speed

  useEffect(() => {
    const onVisibility = (): void => setPageVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Measure the real sidebar targets when the landing starts and whenever the window resizes.
  useEffect(() => {
    if (!leaving || reducedMotion) return
    const measure = (): void => {
      const fromMark = rectOf(markWrapRef.current)
      const fromWord = rectOf(wordWrapRef.current)
      const toMark = rectOf(document.querySelector('[data-splash-target="logo"]'))
      const toWord = collapsed ? null : rectOf(document.querySelector('[data-splash-target="wordmark"]'))
      if (fromMark === null || toMark === null) return
      setLanding({
        mark: landingTransform(fromMark, toMark),
        word: fromWord !== null && toWord !== null ? landingTransform(fromWord, toWord) : null
      })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [leaving, reducedMotion, collapsed])

  const tipIndex = splashTipIndex(elapsedMs)
  const status = splashStatusLine(elapsedMs)
  const markTravel = leaving && landing !== null && !reducedMotion ? landing.mark : null
  const wordTravel = leaving && landing?.word != null && !reducedMotion ? landing.word : null

  return (
    <motion.div
      data-testid="startup-splash"
      role="status"
      aria-label="Starting YomuVerse"
      className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden"
      style={{ background: 'var(--color-bg)' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: t(reducedMotion ? 0.12 : 0.35) } }}
      transition={{ duration: t(0.3) }}
    >
      {/* Three soft gradients, drifting slowly in opposite directions — no blur filter (D-38).
          Every colour is derived from the accent token, so a picked accent repaints the splash. */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[20%]"
        style={{
          background:
            'radial-gradient(45% 42% at 42% 42%, color-mix(in srgb, var(--color-accent) 22%, transparent), transparent 70%)'
        }}
        animate={alive ? { x: ['-2%', '3%', '-2%'], y: ['1%', '-2%', '1%'] } : { x: 0, y: 0 }}
        transition={alive ? { duration: t(42), repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
      />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[20%]"
        style={{
          background:
            'radial-gradient(38% 44% at 64% 58%, color-mix(in srgb, var(--color-accent) 18%, transparent), transparent 72%)'
        }}
        animate={alive ? { x: ['2%', '-3%', '2%'], y: ['-1%', '2%', '-1%'] } : { x: 0, y: 0 }}
        transition={alive ? { duration: t(56), repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
      />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[10%]"
        style={{
          background:
            'radial-gradient(16% 22% at 80% 12%, color-mix(in srgb, var(--color-accent) 26%, transparent), transparent 70%)'
        }}
        animate={alive ? { opacity: [0.7, 1, 0.7] } : { opacity: 0.8 }}
        transition={alive ? { duration: t(30), repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
      />
      <Starfield alive={alive} speed={speed} />

      <motion.div
        className="relative flex items-center gap-4"
        data-testid="startup-splash-lockup"
        animate={{ opacity: leaving && collapsed && !reducedMotion ? 0 : 1 }}
        transition={{ duration: t(0.35) }}
      >
        {/* The mark and the wordmark travel independently onto their measured sidebar rects. */}
        <motion.div
          ref={markWrapRef}
          data-testid="startup-splash-mark-wrap"
          className="relative size-14 shrink-0"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{
            opacity: 1,
            scale: 1,
            x: markTravel?.x ?? 0,
            y: markTravel?.y ?? 0,
            ...(markTravel !== null ? { scale: markTravel.scale } : {})
          }}
          transition={{
            opacity: { duration: t(0.55), delay: t(0.05) },
            scale: { duration: t(markTravel !== null ? 0.82 : 0.55), ease: 'easeOut' },
            x: { duration: t(0.82), ease: 'easeInOut' },
            y: { duration: t(0.82), ease: 'easeInOut' }
          }}
        >
          {/* Soft glow rising behind the mark. */}
          <motion.div
            aria-hidden="true"
            className="absolute -inset-3 rounded-full"
            style={{
              background:
                'radial-gradient(circle, color-mix(in srgb, var(--color-accent) 32%, transparent), transparent 70%)'
            }}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={alive ? { opacity: [0.55, 0.9, 0.55], scale: [1, 1.05, 1] } : { opacity: 0.45, scale: 1 }}
            transition={
              alive ? { duration: t(3.5), repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }
            }
          />
          <motion.img
            src={logoMark}
            alt=""
            data-testid="startup-splash-mark"
            className="relative size-14 select-none"
            animate={alive ? { scale: [1, 1.03, 1] } : { scale: 1 }}
            transition={alive ? { duration: t(3.5), repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
          />
          {/* Sparkle overlay + one diagonal light sweep, both transform/opacity only. */}
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute -top-1 -right-1 text-[10px] leading-none text-white"
            initial={{ opacity: 0 }}
            animate={alive ? { opacity: [0.2, 1, 0.2], scale: [0.85, 1.1, 0.85] } : { opacity: 0.6 }}
            transition={alive ? { duration: t(2.8), delay: t(0.5), repeat: Infinity } : { duration: 0 }}
          >
            ✦
          </motion.span>
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg"
          >
            <motion.div
              className="absolute -inset-y-2 w-8"
              style={{
                background:
                  'linear-gradient(100deg, transparent, rgba(255,255,255,0.38), transparent)'
              }}
              initial={{ x: -48, opacity: 0 }}
              animate={alive ? { x: [-48, 60, 60], opacity: [0, 0.85, 0] } : { x: -48, opacity: 0 }}
              transition={
                alive
                  ? { duration: t(4.2), times: [0, 0.3, 1], repeat: Infinity, repeatDelay: t(0.2) }
                  : { duration: 0 }
              }
            />
          </motion.div>
          <AnimatePresence>
            {leaving ? (
              <motion.div
                key="landing-pulse"
                aria-hidden="true"
                className="pointer-events-none absolute -inset-2 rounded-full border border-accent/50"
                initial={{ opacity: 0.8, scale: 0.9 }}
                animate={{ opacity: 0, scale: 1.9 }}
                transition={{ duration: t(0.8), ease: 'easeOut' }}
              />
            ) : null}
          </AnimatePresence>
        </motion.div>

        <motion.span
          ref={wordWrapRef}
          data-testid="startup-splash-wordmark"
          className="inline-flex items-center gap-1 text-[1.75rem] leading-none font-semibold tracking-tight text-text"
          initial={{ opacity: 0 }}
          animate={{
            opacity: collapsed && leaving ? 0 : 1,
            x: wordTravel?.x ?? 0,
            y: wordTravel?.y ?? 0,
            ...(wordTravel !== null ? { scale: wordTravel.scale } : {})
          }}
          transition={{
            opacity: { duration: t(0.3) },
            x: { duration: t(0.82), ease: 'easeInOut' },
            y: { duration: t(0.82), ease: 'easeInOut' },
            scale: { duration: t(0.82), ease: 'easeInOut' }
          }}
        >
          <span className="inline-block overflow-hidden">
            <motion.span
              className="inline-block"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              transition={{ duration: t(0.5), delay: t(0.35), ease: 'easeOut' }}
            >
              Yomu
            </motion.span>
          </span>
          <span className="inline-block overflow-hidden">
            <motion.span
              className="inline-block text-accent"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              transition={{ duration: t(0.5), delay: t(0.5), ease: 'easeOut' }}
            >
              Verse
            </motion.span>
          </span>
        </motion.span>
      </motion.div>

      {/* Tagline, honest status line, rotating tip and an indeterminate (numberless) line. */}
      <motion.div
        className="absolute inset-x-0 bottom-[16vh] flex flex-col items-center gap-3"
        animate={{ opacity: leaving ? 0 : 1 }}
        transition={{ duration: t(0.3) }}
      >
        <motion.p
          className="text-xs text-text-muted"
          data-testid="startup-splash-tagline"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: t(0.45), delay: t(0.75), ease: 'easeOut' }}
        >
          {SPLASH_TAGLINE}
        </motion.p>
        <div className="h-px w-44 overflow-hidden bg-white/5" aria-hidden="true">
          <motion.div
            className="h-full w-1/2"
            style={{
              background:
                'linear-gradient(90deg, transparent, color-mix(in srgb, var(--color-accent) 95%, transparent), transparent)'
            }}
            animate={
              leaving
                ? { x: ['-50%', '50%'], scaleX: 2, opacity: 1 }
                : alive
                  ? { x: ['-100%', '200%'] }
                  : { x: '0%', opacity: 0.6 }
            }
            transition={
              leaving
                ? { duration: t(0.8), ease: 'easeOut' }
                : alive
                  ? { duration: t(1.8), repeat: Infinity, ease: 'easeInOut' }
                  : { duration: 0 }
            }
          />
        </div>
        <p className="text-[11px] text-text-muted" data-testid="startup-splash-status">
          {status}
        </p>
        <div className="h-4" aria-live="polite">
          <AnimatePresence mode="wait">
            <motion.p
              key={tipIndex}
              className="text-[11px] text-text-subtle"
              data-testid="startup-splash-tip"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: t(reducedMotion ? 0.15 : 0.45) }}
            >
              {SPLASH_TIPS[tipIndex]}
            </motion.p>
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  )
}
