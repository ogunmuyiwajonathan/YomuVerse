# CSP audit — the four inline-style violations (SYS-06a, D-38)

**Date:** 2026-10-19 · **App:** built output (`out/`), launched as
`npx electron-vite preview -- --remote-debugging-port=9334` · **Machine:** reference laptop,
Windows 11, 1920x1080 @ 60 Hz at 150 % scaling · **Capture:** `scripts/cdp.mjs` over CDP.

This folder discharges open item 1 of the polish follow-up list ("identify which element/library
creates each of the four `style-src` violations in the built app; try
`style-src-attr 'unsafe-inline'` and report whether the errors go away").

## The policy the built app actually serves

From `reload-watch` (`clean-load.md`), the `Content-Security-Policy` header on the document:

```
default-src 'self'; img-src 'self' data: blob: http://127.0.0.1:4571; connect-src 'self' http://127.0.0.1:4571;
font-src 'self' data:; style-src 'self'; style-src-attr 'unsafe-inline'; script-src 'self';
object-src 'none'; frame-src 'none'; base-uri 'none'
```

Notes: `script-src 'self'` (no inline scripts, no dev server); the engine origin appears **only**
in `img-src` and `connect-src`; `style-src 'self'` blocks inline style *elements*;
`style-src-attr 'unsafe-inline'` allows inline style *attributes*.

## Result 1 — a normal load logs nothing

After a cache-less reload, the capture saw **zero** console messages, exceptions, or security
entries. The four violations D-38 found are gone: they came from one injected `<style>` block
carrying `@keyframes shimmer` in `Skeleton.tsx`, which now ships as a normal Tailwind/animation
token (D-38).

## Result 2 — the capture can actually see a violation (negative control)

"Zero" is only meaningful if the capture is able to observe a violation, so `csp-probe`
(`negative-control.md`) injects one of each kind into the live page and reports what the browser
did. `styleElementApplied: false`, `styleAttrApplied: true`, and exactly one security entry:

```
[log.error/security] Applying inline style violates the following Content Security Policy directive
'style-src 'self''. Either the 'unsafe-inline' keyword, a hash ('sha256-j6/ykz6rFduXn3mcYmJWG346mFmrKyyel9USouGfSrU='),
or a nonce ('nonce-...') is required to enable inline execution. The action has been blocked.
```

That is the same message D-38 recorded. It proves three things at once:

1. the audit path does surface `style-src` refusals (a green result is not a blind spot);
2. `style-src 'self'` still genuinely blocks inline `<style>` elements — the hardening was not
   undone;
3. `style-src-attr 'unsafe-inline'` is scoped to attributes only (the injected attribute
   applied, with no entry), which is exactly what Framer Motion and Skeleton props need.

Both probes are removed immediately; the window is left as it was found.

## Reproduction

```
npx electron-vite preview -- --remote-debugging-port=9334     # in one shell
$env:YOMU_CDP_PORT=9334; node scripts/cdp.mjs reload-watch 8  # enforced header + all entries
$env:YOMU_CDP_PORT=9334; node scripts/cdp.mjs csp-probe 3     # negative control
```

## Conclusion

Open item 1 is **closed**: violations identified (one Skeleton `@keyframes` block), the
`style-src-attr 'unsafe-inline'` experiment run, and the errors gone with zero violations on a
real load. Keeping `'unsafe-inline'` for style **attributes** is recorded debt in D-38 — if Framer
Motion or the Skeleton props are ever replaced, drop it. Re-check in Stage 8 (SYS-06a).
The regression guard lives in `src/main/csp.test.ts`.
