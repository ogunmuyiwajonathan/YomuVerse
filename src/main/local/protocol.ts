/**
 * FR-DL-05: `yomu-local://archive/<id>/<page>` serves unpacked archive pages to the reader.
 * The scheme is registered as privileged before the app is ready (so the renderer may load it in
 * `<img>` under the CSP) and handled once the app is ready. Pages are read from
 * `<dataDir>/local-archives/<id>/`; the id and the page name are validated against the shapes the
 * unpacker writes, so a crafted URL cannot walk out of the archive folder.
 */
import { protocol } from 'electron'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

import { archiveRoot } from './archives'

const SCHEME = 'yomu-local'
const ID = /^[a-f0-9]{16}$/
const PAGE = /^\d{4}\.(jpg|jpeg|png|webp|gif|avif)$/i

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif'
}

/** Must run before `app.whenReady()`; the renderer needs the scheme allowed in `img-src`. */
export function registerLocalArchiveScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: false, secure: true, stream: true } }
  ])
}

/** Runs after `app.whenReady()`, when `protocol.handle` is allowed. */
export function installLocalArchiveProtocol(dataDir: () => Promise<string>): void {
  protocol.handle(SCHEME, async (request) => {
    const parts = request.url
      .replace(new RegExp(`^${SCHEME}://`, 'i'), '')
      .split('/')
      .map((part) => decodeURIComponent(part))
      .filter(Boolean)
    if (parts.length !== 3 || parts[0] !== 'archive' || !ID.test(parts[1]) || !PAGE.test(parts[2])) {
      return new Response('Not found', { status: 404 })
    }
    const file = join(archiveRoot(await dataDir()), parts[1], parts[2])
    try {
      const body = await readFile(file)
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': MIME[extname(parts[2]).toLowerCase()] ?? 'application/octet-stream',
          'cache-control': 'no-cache'
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}
