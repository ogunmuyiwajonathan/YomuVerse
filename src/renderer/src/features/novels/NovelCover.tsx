import type { CSSProperties } from 'react'

/**
 * A novel's cover: the real artwork when the import carried one, otherwise a
 * generated cover typeset from the title. Imported EPUBs often have no cover at
 * all, and the manga cover placeholder is a grey box with a letter — readable
 * next to a shelf of real art it is not. The gradient is deterministic (the
 * title hashes to one hue), so a book looks the same everywhere it appears.
 *
 * Sizing belongs to the caller: the cover fills its box, so pass an aspect
 * ratio and width (`aspect-[2/3] w-full`). Text scales with the box via
 * container query units, from a 40 px history thumb to a 220 px splash.
 */

function coverHue(title: string): number {
  let hash = 0
  for (let index = 0; index < title.length; index++) {
    hash = (hash * 31 + title.charCodeAt(index)) % 360
  }
  return hash
}

export function NovelCover({
  title,
  author = null,
  src = null,
  className = ''
}: {
  readonly title: string
  readonly author?: string | null
  readonly src?: string | null
  readonly className?: string
}) {
  if (src !== null && src !== '') {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className={`h-full w-full object-cover ${className}`}
      />
    )
  }

  const hue = coverHue(title)
  const style: CSSProperties = {
    containerType: 'inline-size',
    background: `linear-gradient(155deg, hsl(${hue} 30% 25%), hsl(${(hue + 38) % 360} 34% 11%))`
  }
  return (
    <div
      role="img"
      aria-label={title}
      className={`relative h-full w-full overflow-hidden ${className}`}
      style={style}
      data-testid="novel-generated-cover"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 90% at 18% 0%, rgba(255,255,255,0.16), rgba(255,255,255,0) 60%)'
        }}
      />
      <span className="pointer-events-none absolute inset-0 flex flex-col justify-end gap-[3cqw] p-[9cqw]">
        <span
          className="line-clamp-4"
          style={{
            fontFamily: 'Literata, Georgia, "Times New Roman", serif',
            fontSize: '11cqw',
            lineHeight: 1.18,
            fontWeight: 600,
            color: '#F5F1E8',
            textShadow: '0 1px 12px rgba(0,0,0,0.25)'
          }}
        >
          {title}
        </span>
        {author ? (
          <span
            className="truncate"
            style={{
              fontSize: '4.4cqw',
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: 'rgba(245,241,232,0.62)'
            }}
          >
            {author}
          </span>
        ) : null}
      </span>
    </div>
  )
}
