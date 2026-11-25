/**
 * SYS-06a: the renderer's Content Security Policy.
 *
 * Both policies are built by this one function so there is a single definition and no drift
 * between them. `isDev` is passed in by the caller instead of being guessed from NODE_ENV.
 *
 * The Vite dev server is the only thing that needs a wider *script* policy:
 *
 *  - Vite's React plugin injects the Fast Refresh preamble as an INLINE `<script type="module">`.
 *    Under `script-src 'self'` the browser refuses to run it, so `window.$RefreshReg$` is never
 *    defined and every JSX module then throws "can't detect preamble" -- the window renders
 *    nothing at all. This is not just an HMR nicety; it is a blank-screen bug.
 *  - HMR needs a websocket back to the dev server.
 *
 * `style-src` keeps `'unsafe-inline'` in BOTH environments. That is measured, not assumed: with
 * `style-src 'self'` the BUILT app logs four "Applying inline style violates ..." CSP errors
 * (docs/evidence). The offenders are runtime style application -- Tailwind's dev stylesheet, and
 * Framer Motion writing inline styles -- not author-authored HTML. Allowing inline *styles* is a
 * far smaller risk than allowing inline *scripts*, which production still forbids outright.
 *
 * A built app therefore never has 'unsafe-inline' on script-src and never has a localhost source.
 */
export interface CspOptions {
  /** True only while the Vite dev server is serving the renderer. */
  isDev: boolean
  /** The engine's loopback origin, e.g. `http://127.0.0.1:4571`. */
  engineOrigin: string
}

export function buildCsp({ isDev, engineOrigin }: CspOptions): string {
  const connectSrc = ["'self'", engineOrigin, ...(isDev ? ['ws://localhost:*', 'http://localhost:*'] : [])]
  const scriptSrc = isDev ? "'self' 'unsafe-inline'" : "'self'"

  return [
    "default-src 'self'",
    `img-src 'self' data: blob: ${engineOrigin} yomu-local:`,
    `connect-src ${connectSrc.join(' ')}`,
    "font-src 'self' data:",
    // Tightened (D-38). Inline *style attributes* are still allowed because Framer Motion
    // writes `style="..."` onto every element it animates - the sidebar width, the toast
    // offsets, the active-row indicator. Inline *style elements* are not needed by a build:
    // Tailwind emits a real stylesheet file, so production keeps `style-src 'self'`.
    // Dev is the exception: the Vite React plugin injects its Fast Refresh preamble as a
    // <style> element, which `style-src 'self'` would block and leave the window blank.
    `style-src 'self'${isDev ? " 'unsafe-inline'" : ''}`,
    "style-src-attr 'unsafe-inline'",
    `script-src ${scriptSrc}`,
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'"
  ].join('; ')
}
