import { motion } from 'framer-motion'
import { useState } from 'react'

import logoMark from '@/assets/logo-mark.png'
import { splashLandingDelta } from '@/lib/splash'
import { SURFACE_HEX } from '@shared/config'

/**
 * FR-NAV-14: a short, engine-status-driven opening overlay (D-69).
 *
 * The shell stays mounted underneath but hidden until this overlay resolves, so the first paint
 * is always the solid splash surface — never a flash of the homepage. On hand-off only the logo
 * mark travels to the top-right; the wordmark stays where it is and fades out.
 */
export interface StartupSplashProps {
  readonly leaving: boolean
  readonly reducedMotion: boolean
  readonly longWait: boolean
  /** DEV preview only: slows every animation so states can be studied. */
  readonly speed?: number
  readonly collapsed?: boolean
}

function scaled(speed: number, seconds: number): number {
  return seconds / speed
}

function AnimatedDots({ reducedMotion, speed }: { readonly reducedMotion: boolean; readonly speed: number }) {
  return (
    <span className="ml-0.5 inline-flex items-end gap-[3px]" aria-hidden="true" data-testid="startup-splash-dots">
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          className="size-[3px] rounded-full bg-current"
          initial={{ opacity: 0.25, y: 0 }}
          animate={
            reducedMotion ? { opacity: 0.6, y: 0 } : { opacity: [0.25, 1, 0.25], y: [0, -3, 0] }
          }
          transition={
            reducedMotion
              ? { duration: 0 }
              : { duration: scaled(speed, 1.1), repeat: Infinity, delay: scaled(speed, index * 0.16), ease: 'easeInOut' }
          }
        />
      ))}
    </span>
  )
}

export function StartupSplash({ leaving, reducedMotion, longWait, speed = 1, collapsed = false }: StartupSplashProps) {
  const t = (seconds: number): number => seconds / speed
  // Measured once from the centred lockup: where the mark alone must land.
  const [landing] = useState(() =>
    splashLandingDelta(
      { x: window.innerWidth / 2 - 90, y: window.innerHeight / 2 },
      { width: window.innerWidth, height: window.innerHeight }
    )
  )
  const alive = !leaving && !reducedMotion

  return (
    <motion.div
      data-testid="startup-splash"
      role="status"
      aria-label="Starting YomuVerse"
      className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden"
      style={{ background: SURFACE_HEX }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reducedMotion ? 0.12 : 0.4 } }}
      transition={{ duration: t(0.3) }}
    >
      {/* Two soft glows drift slowly behind the lockup — CSS gradients only (D-38). */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(55% 50% at 50% 45%, rgba(59,110,246,0.22), rgba(11,21,51,0) 72%)'
        }}
        animate={alive ? { opacity: [0.65, 1, 0.65], scale: [1, 1.08, 1] } : { opacity: 0.8, scale: 1 }}
        transition={
          alive ? { duration: t(5), repeat: Infinity, ease: 'easeInOut' } : { duration: t(0.3) }
        }
      />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute size-[min(70vw,640px)] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(114,74,255,0.16), rgba(11,21,51,0) 68%)'
        }}
        animate={alive ? { rotate: 360, scale: [1, 1.06, 1] } : { rotate: 0, scale: 1 }}
        transition={
          alive
            ? { rotate: { duration: t(24), repeat: Infinity, ease: 'linear' }, scale: { duration: t(6), repeat: Infinity } }
            : { duration: t(0.3) }
        }
      />

      <div className="relative flex items-center gap-4" data-testid="startup-splash-lockup">
        {/* Only this wrapper moves. The wordmark outside it never travels. */}
        <motion.div
          className="relative shrink-0"
          initial={{ x: 0, y: 0, scale: 1 }}
          animate={
            leaving
              ? reducedMotion
                ? { opacity: 0 }
                : {
                    x: [0, landing.x * 0.45 - 24, landing.x],
                    y: [0, landing.y * 0.55 - 30, landing.y],
                    scale: [1, 0.94, 0.72]
                  }
              : { x: 0, y: 0, scale: 1 }
          }
          transition={
            leaving
              ? reducedMotion
                ? { duration: t(0.2) }
                : { duration: t(1), times: [0, 0.45, 1], ease: 'easeOut' }
              : { duration: t(0.5) }
          }
        >
          <motion.div
            className="absolute -inset-2 rounded-full border border-accent/25"
            initial={{ opacity: 0, rotate: 0 }}
            animate={alive ? { opacity: 1, rotate: 360 } : { opacity: leaving ? 0 : 1, rotate: 0 }}
            transition={
              alive
                ? { opacity: { duration: t(0.6), delay: 0.15 }, rotate: { duration: t(9), repeat: Infinity, ease: 'linear' } }
                : { duration: t(0.3) }
            }
          >
            <span className="absolute -top-[3px] left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-accent" />
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 0.7, rotate: -12 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: reducedMotion ? 0.2 : 0.55, ease: 'easeOut' }}
          >
            <motion.img
              src={logoMark}
              alt=""
              data-testid="startup-splash-mark"
              className="size-14 select-none"
              animate={
                alive ? { scale: [1, 1.045, 1], opacity: [0.88, 1, 0.88] } : { scale: 1, opacity: 1 }
              }
              transition={alive ? { duration: t(2.6), repeat: Infinity, ease: 'easeInOut' } : { duration: t(0.2) }}
            />
          </motion.div>
        </motion.div>

        <motion.span
          data-testid="startup-splash-wordmark"
          className="text-[1.75rem] leading-none font-semibold tracking-tight text-text"
          initial={{ opacity: 0, x: -14 }}
          animate={{ opacity: leaving ? 0 : 1, x: 0 }}
          transition={{ duration: reducedMotion ? 0.2 : 0.45, delay: leaving ? 0 : 0.14 }}
        >
          Yomu<span className="text-accent">Verse</span>
        </motion.span>
      </div>

      <motion.div
        className="absolute inset-x-0 bottom-[15vh] flex flex-col items-center gap-3"
        animate={{ opacity: collapsed && leaving ? 0 : leaving ? 0 : 1 }}
        transition={{ duration: t(0.25) }}
      >
        <p
          data-testid="startup-splash-copy"
          className="flex items-center text-xs text-text-muted"
        >
          <span>{longWait ? 'This is taking longer than usual' : 'Starting your library'}</span>
          <AnimatedDots reducedMotion={reducedMotion} speed={speed} />
        </p>
        <div className="h-px w-44 overflow-hidden bg-white/5" aria-hidden="true">
          <motion.div
            className="h-full w-1/2"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(99,140,255,0.95), transparent)'
            }}
            animate={alive ? { x: ['-100%', '200%'] } : { x: '0%' }}
            transition={
              alive ? { duration: t(1.8), repeat: Infinity, ease: 'easeInOut' } : { duration: t(0.2) }
            }
          />
        </div>
      </motion.div>
    </motion.div>
  )
}
