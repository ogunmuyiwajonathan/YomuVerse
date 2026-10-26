import { useEffect, useRef, useState } from 'react'

import { GLOW_BASE_OPACITY, glowStrength, meanLuminance } from './glow'

/**
 * The glow's own copy of the cover. 96 px across is indistinguishable under a 56 px blur and
 * keeps the blurred layer around 30 KB of pixels instead of the original's several million.
 */
const GLOW_WIDTH = 96

/**
 * Pixels read for the luminance average. The same canvas pass that measures the cover also
 * produces the small copy, so the full image is decoded once and never again.
 */
const SAMPLE = 16

interface CoverGlowProps {
  /** Absolute engine thumbnail URL, or null when the source ships no cover. */
  src: string | null
  title: string
}

/**
 * The ambient light behind the Details page: the cover, blown up and blurred past recognition
 * so only its colours remain, fading from the title area into the page background.
 *
 * Four rules keep it from becoming a picture or a performance problem:
 *
 *  1. It asks main for the 320 px thumbnail - the same key the hero cover uses, so the two share
 *     one cache entry - and then immediately replaces it with a 96 px copy drawn on a canvas.
 *     The engine's WebP covers cannot be resized by `nativeImage`, so the cached thumbnail is
 *     often the 2000x2826 original; blurring that directly would cost several megabytes of
 *     decoded bitmap for a background.
 *  2. It is `pointer-events-none`, `aria-hidden` and painted behind the scrolling column, so it
 *     can never take a click, a selection or a scroll.
 *  3. A cover that will not load renders nothing at all. The page keeps its plain navy
 *     background rather than showing a grey rectangle where the light should be.
 *  4. A bright cover glows less: the same canvas pass measures mean luminance, so a white cover
 *     stays subtle without a per-title setting.
 */
export function CoverGlow({ src, title }: CoverGlowProps) {
  const [requested, setRequested] = useState<string | null>(null)
  const [small, setSmall] = useState<string | null>(null)
  const [strength, setStrength] = useState(1)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const shrunk = useRef(false)

  useEffect(() => {
    setLoaded(false)
    setFailed(false)
    setStrength(1)
    setSmall(null)
    shrunk.current = false

    if (src === null || src === '') {
      setRequested(null)
      return undefined
    }

    let active = true
    const bridge = window.api
    // Plain-browser preview has no main process, so the loopback URL is the only option.
    if (!bridge?.coverThumbnail) {
      setRequested(src)
      return () => {
        active = false
      }
    }

    void bridge
      .coverThumbnail(src, 320, title)
      .then((value) => {
        if (active) setRequested(value ?? src)
      })
      .catch(() => {
        if (active) setRequested(src)
      })

    return () => {
      active = false
    }
  }, [src, title])

  /**
   * One pass over the decoded image: average its luminance for the strength, and draw a small
   * copy to blur instead of the original. A tainted canvas (the cross-origin fallback URL)
   * throws on the pixel read, so the glow keeps the default strength and the full-size source.
   */
  function prepare(image: HTMLImageElement): void {
    if (shrunk.current) return
    shrunk.current = true

    try {
      const canvas = document.createElement('canvas')
      const ratio = image.naturalHeight / Math.max(1, image.naturalWidth)
      canvas.width = GLOW_WIDTH
      canvas.height = Math.max(1, Math.round(GLOW_WIDTH * ratio))
      const context = canvas.getContext('2d')
      if (context === null) return

      context.drawImage(image, 0, 0, canvas.width, canvas.height)

      const sample = document.createElement('canvas')
      sample.width = SAMPLE
      sample.height = SAMPLE
      const sampleContext = sample.getContext('2d')
      if (sampleContext !== null) {
        sampleContext.drawImage(image, 0, 0, SAMPLE, SAMPLE)
        setStrength(glowStrength(meanLuminance(sampleContext.getImageData(0, 0, SAMPLE, SAMPLE).data)))
      }

      if (image.naturalWidth > GLOW_WIDTH) setSmall(canvas.toDataURL('image/jpeg', 0.82))
    } catch {
      // Tainted canvas: keep the source image and the default strength.
    }
  }

  if (requested === null || failed) return null

  return (
    <div
      aria-hidden="true"
      data-testid="details-glow"
      data-loaded={loaded}
      className="details-glow pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        opacity: loaded ? GLOW_BASE_OPACITY * strength : 0,
        transition: loaded ? 'opacity 700ms ease-out' : undefined
      }}
    >
      <img
        src={small ?? requested}
        alt=""
        draggable={false}
        decoding="async"
        onLoad={(event) => {
          prepare(event.currentTarget)
          setLoaded(true)
        }}
        onError={() => setFailed(true)}
        className="details-glow-image size-full object-cover"
      />
    </div>
  )
}
