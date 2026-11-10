import bannerArt from '@/assets/page-banner.jpg'

/**
 * The moonlit artwork that sits behind the top of the regular screens.
 *
 * It is a background, not a hero (D-71): the app owns its title in the fixed TopBar, so the
 * art starts directly under it and fades into the page before the first list row. The art
 * layer is absolutely positioned (and negative) inside the screen's scroll container, so it
 * scrolls away with the content and never needs a hard bottom edge. The caption stays in
 * normal flow above the screen's own copy, which is why the tagline is NOT inside the
 * `aria-hidden` art layer: artwork is decoration, copy is content.
 *
 * The fade is painted with theme utilities (`to-bg`, `from-bg/…`) rather than an injected
 * `<style>` block, so it follows the palette and keeps the CSP untouched (D-38).
 */
export function PageBanner({
  tagline,
  contentWidth = 'max-w-5xl',
  heightClassName = 'h-[340px]'
}: {
  /** One line of copy, optional. Screens whose own header already carries copy omit it. */
  tagline?: string
  /** Width of the caption's content column, so it lines up with the screen below. */
  contentWidth?: string
  /** How tall the art band is before it finishes fading into the page. */
  heightClassName?: string
}) {
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="page-banner-art"
        className={`pointer-events-none absolute inset-x-0 top-0 -z-10 ${heightClassName} select-none overflow-hidden`}
      >
        <img
          src={bannerArt}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none h-full w-full min-w-[1280px] select-none object-cover object-[65%_30%] brightness-[0.78]"
        />

        {/* Clear at the top, a third faded at mid-height, page colour by the filter row. */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg/35 to-bg" />
        {/* The left is where every line of copy sits, so it carries the strongest scrim. It is a
            fixed width in CSS px, not a percentage: at a higher UI zoom the screen is narrower,
            so a percentage scrim would shrink away from the copy exactly when the art is most
            compressed under it. The stop sits late so a long subtitle stays on the wash. */}
        <div className="absolute inset-y-0 left-0 w-[900px] bg-gradient-to-r from-bg/85 via-bg/45 via-60% to-transparent" />
        {/* Soften both ends of the crop so the picture does not look cut off. */}
        <div className="absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-bg/80 to-transparent" />
        <div className="absolute inset-y-0 right-0 w-20 bg-gradient-to-l from-bg/60 to-transparent" />
      </div>

      <div
        data-testid="page-banner"
        className={`relative mx-auto w-full ${contentWidth} px-6 pt-12`}
      >
        {tagline === undefined ? null : (
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-4 w-[2px] rounded-pill bg-gradient-to-b from-[var(--color-active-bar-from)] to-[var(--color-active-bar-to)]"
            />
            <p className="text-[13px] font-medium text-text/90 drop-shadow-[0_1px_10px_rgba(5,11,31,0.95)]">
              {tagline}
            </p>
          </div>
        )}
      </div>
    </>
  )
}
