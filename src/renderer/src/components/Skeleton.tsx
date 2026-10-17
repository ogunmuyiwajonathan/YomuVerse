interface SkeletonProps {
  className?: string
  /** Matches the content it stands in for, so the layout does not jump when data arrives. */
  width?: string | number
  height?: string | number
  radius?: 'card' | 'pill' | 'square'
}

/** Loading placeholder (FR-UI-01). Decorative only — never announced to screen readers. */
export function Skeleton({ className = '', width, height = 16, radius = 'square' }: SkeletonProps) {
  const radiusClass =
    radius === 'card' ? 'rounded-card' : radius === 'pill' ? 'rounded-pill' : 'rounded-md'

  return (
    <div
      aria-hidden="true"
      data-testid="skeleton"
      className={`relative overflow-hidden bg-surface-raised ${radiusClass} ${className}`}
      style={{ width, height }}
    >
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.6s_infinite] bg-gradient-to-r from-transparent via-white/10 to-transparent motion-reduce:animate-none" />
      {/* The `@keyframes shimmer` rule lives in index.css, not in a <style> element here:
          an injected <style> is blocked by the production CSP (D-38) and is duplicated once
          per skeleton on screen. */}
    </div>
  )
}
