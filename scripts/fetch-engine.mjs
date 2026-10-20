#!/usr/bin/env node
/**
 * Fetch and verify the pinned engine bundle (SYS-14, D-26).
 *
 * The jar is 174 MB, so it is NOT committed: `resources/engine/` is in `.gitignore`.
 * A fresh clone gets it with `npm run engine:fetch`, which downloads the exact release asset
 * and refuses to keep it unless the SHA256 matches the pin in `package.json`
 * (`yomuverse.engine.sha256`, mirrored in `src/shared/config.ts`).
 *
 * Flags:
 *   --from <path>   seed from a jar already on disk (offline / another checkout) instead of
 *                   downloading. The copy is still hash-verified.
 *   --force         re-download / re-copy even when the target is already valid.
 *
 * Exit codes: 0 ok (or already present), 1 download/copy failed, 2 hash mismatch.
 */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat, copyFile, readFile } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const pkg = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8'))
const engine = pkg?.yomuverse?.engine
if (!engine?.version || !engine?.jar || !engine?.sha256) {
  console.error('package.json is missing yomuverse.engine { version, jar, sha256 }')
  process.exit(1)
}

const targetDir = join(repoRoot, 'resources', 'engine')
const target = join(targetDir, engine.jar)
const url = `https://github.com/Suwayomi/Suwayomi-Server/releases/download/${engine.version}/${engine.jar}`

const args = process.argv.slice(2)
const fromIndex = args.indexOf('--from')
const from = fromIndex >= 0 ? args[fromIndex + 1] : null
const force = args.includes('--force')

const sha256 = async (path) => {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

const human = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

console.log(`engine  ${engine.version}`)
console.log(`jar     ${engine.jar}`)
console.log(`sha256  ${engine.sha256}`)
console.log(`target  ${target}`)

// Already good? Then nothing to do (idempotent, so it is safe in postinstall).
try {
  const info = await stat(target)
  if (!force && info.size === engine.sizeBytes) {
    const actual = await sha256(target)
    if (actual === engine.sha256) {
      console.log(`\nOK - already present and verified (${human(info.size)})`)
      process.exit(0)
    }
    console.warn(`\npresent but hash differs (${actual}) - replacing`)
  }
} catch {
  // missing: fall through
}

await mkdir(targetDir, { recursive: true })
const partial = `${target}.part`
await rm(partial, { force: true })

try {
  if (from) {
    const source = resolve(from)
    console.log(`\ncopying from ${source}`)
    await copyFile(source, partial)
  } else {
    console.log(`\ndownloading ${url}`)
    const response = await fetch(url, { redirect: 'follow' })
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`)
    }
    const declared = Number(response.headers.get('content-length') ?? 0)
    if (declared > 0 && engine.sizeBytes && declared !== engine.sizeBytes) {
      throw new Error(`server advertises ${declared} bytes, pin expects ${engine.sizeBytes}`)
    }
    await pipeline(Readable.fromWeb(response.body), createWriteStream(partial))
  }
} catch (error) {
  await rm(partial, { force: true })
  console.error(`\nfailed: ${error instanceof Error ? error.message : error}`)
  process.exit(1)
}

const actual = await sha256(partial)
if (actual !== engine.sha256) {
  await rm(partial, { force: true })
  console.error(`\nHASH MISMATCH - refusing to keep the file`)
  console.error(`  expected ${engine.sha256}`)
  console.error(`  actual   ${actual}`)
  process.exit(2)
}

const info = await stat(partial)
if (engine.sizeBytes && info.size !== engine.sizeBytes) {
  await rm(partial, { force: true })
  console.error(`\nSIZE MISMATCH - expected ${engine.sizeBytes}, got ${info.size}`)
  process.exit(2)
}

await rename(partial, target)
console.log(`\nOK - verified ${human(info.size)} -> ${target}`)
