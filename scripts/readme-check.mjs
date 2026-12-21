// scripts/readme-check.mjs -- the README gate named in package.json (`npm run readme:check`).
//
// The README is the repo's front door, so a dropped feature heading or a screenshot link that
// points at a missing file is a broken page on GitHub. This checks two things only:
//   1. The `## Features` section carries its six feature headings (Library, Discover /
//      Catalogue, Discover sources, Recent, Extensions, Novel).
//   2. Every local image the README references (Markdown `![alt](path)` and HTML `<img src>`)
//      exists on disk and is not empty. Remote URLs (the shields.io badges) are not files in
//      this repo, so they are skipped.
//
// Pass another README path as the first argument to check a different file; its image paths
// resolve relative to that file's directory. Exit 0 = ok, 1 = something is missing.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Headings under `## Features` that the README promises, in the order they are written. */
const FEATURE_HEADINGS = [
  'Library',
  'Discover / Catalogue',
  'Discover sources',
  'Recent',
  'Extensions',
  'Novel'
]

const readmePath = process.argv[2] ? resolve(process.argv[2]) : resolve(repoRoot, 'README.md')

if (!existsSync(readmePath)) {
  console.error(`readme:check: no README at ${readmePath}`)
  process.exit(1)
}

const text = readFileSync(readmePath, 'utf8')
const lines = text.split(/\r?\n/)

/** The exact trimmed heading line and its 1-based line number, or null when absent. */
function findHeading(level, title) {
  const wanted = `${'#'.repeat(level)} ${title}`
  const index = lines.findIndex((line) => line.trim() === wanted)
  return index === -1 ? null : index + 1
}

const missing = []

if (findHeading(2, 'Features') === null) missing.push('heading "## Features"')
for (const title of FEATURE_HEADINGS) {
  if (findHeading(3, title) === null) missing.push(`feature heading "### ${title}"`)
}

// Markdown image syntax: ![alt](path) or ![alt](<path> "title"). HTML: <img ... src="path">.
const IMAGE_PATTERNS = [
  /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g,
  /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi
]

/** A target with a scheme (https:, data:) or protocol-relative URL is not a repo file. */
function isRemote(target) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)
}

/** Decode percent-escapes, keeping the raw target when it is malformed. */
function decodePath(target) {
  try {
    return decodeURIComponent(target)
  } catch {
    return target
  }
}

/** The path a reference points at, with any `?query` / `#fragment` removed. */
function fileTarget(target) {
  const bare = target.split(/[?#]/, 1)[0]
  const decoded = decodePath(bare)
  return isAbsolute(decoded) ? decoded : resolve(dirname(readmePath), decoded)
}

const checked = new Set()
let localImages = 0

for (const pattern of IMAGE_PATTERNS) {
  for (const match of text.matchAll(pattern)) {
    const target = match[1]
    if (target === undefined || isRemote(target) || target.startsWith('#')) continue

    const file = fileTarget(target)
    if (checked.has(file)) continue
    checked.add(file)
    localImages += 1

    const line = text.slice(0, match.index).split('\n').length
    if (!existsSync(file) || !statSync(file).isFile() || statSync(file).size === 0) {
      missing.push(`image "${target}" referenced at line ${line} (missing or empty)`)
    }
  }
}

if (missing.length > 0) {
  console.error(`readme:check: ${missing.length} problem(s) in ${readmePath}`)
  for (const item of missing) console.error(`  - ${item}`)
  process.exit(1)
}

console.log(
  `readme:check: OK - ${FEATURE_HEADINGS.length} feature headings, ${localImages} local image(s) present in ${readmePath}`
)
