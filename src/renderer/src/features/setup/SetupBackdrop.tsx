import startup from '@/assets/startup.png'

/**
 * FR-SETUP-01: the first-launch artwork. Decorative only and fixed in place, so the book never
 * scrolls away from the wizard. Two scrims sit over it: a vertical one that calms the sky and
 * settles the lower half, and a soft vignette that keeps the bright centre from competing with
 * body text. The copy is checked at 4.5:1 against the composited result, not against the raw PNG.
 */
export function SetupBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 select-none">
      <img
        src={startup}
        alt=""
        draggable={false}
        className="size-full object-cover object-[50%_42%]"
      />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,11,31,0.72)_0%,rgba(5,11,31,0.3)_40%,rgba(5,11,31,0.92)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(75%_55%_at_50%_44%,rgba(5,11,31,0.05)_0%,rgba(5,11,31,0.45)_62%,rgba(5,11,31,0.72)_100%)]" />
    </div>
  )
}
