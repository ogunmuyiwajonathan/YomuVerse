#!/usr/bin/env node
/**
 * Generate the engine client's schema artifacts from the REAL running engine (Stage 1a).
 *
 * Boots the pinned jar in a throwaway data folder, waits for an authenticated `aboutServer`,
 * runs GraphQL introspection against `http://127.0.0.1:<port>/api/graphql`, then writes:
 *
 *   src/main/engine/generated/schema.graphql   human-readable SDL, diffable in review
 *   src/main/engine/generated/types.ts         TypeScript types for every object/input/enum
 *   src/main/engine/generated/meta.json        engine version + jar hash + counts
 *
 * Nothing here is hand-written: re-run `npm run engine:codegen` after a deliberate engine bump.
 * The JVM is killed with /T in a finally block, so a failed run cannot leave an orphan.
 */
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8'))
const pin = pkg.yomuverse.engine
const jarPath = join(repoRoot, 'resources', 'engine', pin.jar)
const outDir = join(repoRoot, 'src', 'main', 'engine', 'generated')

const javaBin = process.env['YOMU_JAVA'] ?? 'java'

/** Ask the OS for a free loopback port, then release it for the JVM to bind. */
const pickFreePort = () =>
  new Promise((resolvePort, rejectPort) => {
    const server = createServer()
    server.once('error', rejectPort)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address === null || typeof address === 'string') {
        server.close(() => rejectPort(new Error('could not allocate a port')))
        return
      }
      const { port: free } = address
      server.close(() => resolvePort(free))
    })
  })

const port = await pickFreePort()
const credentials = { username: 'yomu', password: randomBytes(24).toString('base64url') }
const auth = `Basic ${Buffer.from(`${credentials.username}:${credentials.password}`).toString('base64')}`

const INTROSPECTION = `
query IntrospectionQuery {
  __schema {
    queryType { name }
    mutationType { name }
    subscriptionType { name }
    types {
      kind
      name
      fields(includeDeprecated: true) {
        name
        args { name type { ...Ref } defaultValue }
        type { ...Ref }
        isDeprecated
      }
      inputFields { name type { ...Ref } defaultValue }
      interfaces { ...Ref }
      enumValues(includeDeprecated: true) { name }
      possibleTypes { ...Ref }
    }
  }
}
fragment Ref on __Type {
  kind name
  ofType { kind name
    ofType { kind name
      ofType { kind name
        ofType { kind name
          ofType { kind name
            ofType { kind name
              ofType { kind name }
            }
          }
        }
      }
    }
  }
}
`

const sha256File = async (path) => {
  const hash = createHash('sha256')
  const data = await readFile(path)
  hash.update(data)
  return hash.digest('hex')
}

const post = async (query) => {
  const response = await fetch(`http://127.0.0.1:${port}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: auth },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(5000)
  })
  return { status: response.status, body: await response.json().catch(() => null) }
}

const killTree = (pid) =>
  new Promise((resolveKill) => {
    if (!pid) return resolveKill()
    const child = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    child.on('close', () => resolveKill())
    child.on('error', () => resolveKill())
  })

const refToSdl = (ref) => {
  if (!ref) return 'Unknown'
  if (ref.kind === 'NON_NULL') return `${refToSdl(ref.ofType)}!`
  if (ref.kind === 'LIST') return `[${refToSdl(ref.ofType)}]`
  return ref.name ?? 'Unknown'
}

const printSdl = (schema) => {
  const lines = [
    '# Generated from the pinned Suwayomi-Server by `npm run engine:codegen`.',
    `# Engine ${pin.version} - do not edit by hand.`,
    ''
  ]
  const types = schema.types
    .filter((type) => !type.name.startsWith('__'))
    .sort((a, b) => a.name.localeCompare(b.name))

  for (const type of types) {
    if (type.kind === 'SCALAR') {
      lines.push(`scalar ${type.name}`, '')
      continue
    }
    if (type.kind === 'ENUM') {
      const values = (type.enumValues ?? []).map((value) => `  ${value.name}`).join('\n')
      lines.push(`enum ${type.name} {`, values, '}', '')
      continue
    }
    if (type.kind === 'UNION') {
      const parts = (type.possibleTypes ?? []).map((part) => part.name).join(' | ')
      lines.push(`union ${type.name} = ${parts}`, '')
      continue
    }

    const keyword = type.kind === 'INPUT_OBJECT' ? 'input' : type.kind === 'INTERFACE' ? 'interface' : 'type'
    const implementsClause =
      type.kind === 'OBJECT' && (type.interfaces ?? []).length > 0
        ? ` implements ${type.interfaces.map((i) => i.name).join(' & ')}`
        : ''
    lines.push(`${keyword} ${type.name}${implementsClause} {`)

    if (type.kind === 'INPUT_OBJECT') {
      for (const field of [...(type.inputFields ?? [])].sort((a, b) => a.name.localeCompare(b.name))) {
        const value = field.defaultValue === null ? '' : ` = ${field.defaultValue}`
        lines.push(`  ${field.name}: ${refToSdl(field.type)}${value}`)
      }
    } else {
      for (const field of [...(type.fields ?? [])].sort((a, b) => a.name.localeCompare(b.name))) {
        const args = field.args.length
          ? `(${field.args
              .map((arg) => {
                const value = arg.defaultValue === null ? '' : ` = ${arg.defaultValue}`
                return `${arg.name}: ${refToSdl(arg.type)}${value}`
              })
              .join(', ')})`
          : ''
        lines.push(`  ${field.name}${args}: ${refToSdl(field.type)}`)
      }
    }
    lines.push('}', '')
  }
  return lines.join('\n')
}

/** JS-side representation. Unknown scalars stay `unknown` instead of being guessed. */
const scalarToTs = (name) => {
  switch (name) {
    case 'String':
    case 'ID':
      return 'string'
    case 'Int':
    case 'Float':
      return 'number'
    case 'Boolean':
      return 'boolean'
    case 'Long':
      return 'number'
    case 'DateTime':
      return 'string'
    default:
      return 'unknown'
  }
}

const refToTs = (ref) => {
  if (!ref) return 'unknown'
  if (ref.kind === 'NON_NULL') return refToTs(ref.ofType)
  if (ref.kind === 'LIST') return `Array<${refToTs(ref.ofType)}>`
  if (ref.kind === 'SCALAR') return scalarToTs(ref.name)
  if (ref.kind === 'ENUM') return ref.name
  return ref.name ?? 'unknown'
}

const printTypes = (schema) => {
  const lines = [
    '/**',
    ' * GENERATED from the pinned Suwayomi-Server introspection by `npm run engine:codegen`.',
    ` * Engine ${pin.version}. Do not edit by hand: re-run the generator after a deliberate bump.`,
    ' *',
    ' * Scalars without a built-in mapping are `unknown` on purpose - the schema does not say',
    ' * what JS type they serialize to, and guessing is how clients get subtle bugs.',
    ' */',
    ''
  ]

  const types = schema.types
    .filter((type) => !type.name.startsWith('__'))
    .sort((a, b) => a.name.localeCompare(b.name))

  for (const type of types) {
    if (type.kind === 'ENUM') {
      lines.push(`export type ${type.name} = ${(type.enumValues ?? []).map((v) => `'${v.name}'`).join(' | ')}`, '')
      continue
    }
    if (type.kind === 'UNION') {
      const parts = (type.possibleTypes ?? []).map((part) => part.name).join(' | ')
      lines.push(`export type ${type.name} = ${parts}`, '')
      continue
    }
    if (type.kind !== 'OBJECT' && type.kind !== 'INPUT_OBJECT' && type.kind !== 'INTERFACE') continue

    lines.push(`export interface ${type.name} {`)
    if (type.kind === 'INPUT_OBJECT') {
      for (const field of [...(type.inputFields ?? [])].sort((a, b) => a.name.localeCompare(b.name))) {
        lines.push(`  readonly ${field.name}?: ${refToTs(field.type)}`)
      }
    } else {
      for (const field of [...(type.fields ?? [])].sort((a, b) => a.name.localeCompare(b.name))) {
        lines.push(`  readonly ${field.name}?: ${refToTs(field.type)}`)
      }
    }
    lines.push('}', '')
  }
  return lines.join('\n')
}

if (!(await readFile(jarPath).catch(() => null))) {
  console.error(`missing ${jarPath}\nrun: npm run engine:fetch`)
  process.exit(1)
}

const rootDir = await mkdtemp(join(tmpdir(), 'yomu-codegen-'))
const config = 'suwayomi.tachidesk.config.server'
const args = [
  '-Xmx1024m',
  `-D${config}.rootDir=${rootDir.replace(/\\/g, '/')}`,
  `-D${config}.port=${port}`,
  `-D${config}.ip=127.0.0.1`,
  `-D${config}.authMode=BASIC_AUTH`,
  `-D${config}.authUsername=${credentials.username}`,
  `-D${config}.authPassword=${credentials.password}`,
  `-D${config}.webUIEnabled=false`,
  `-D${config}.initialOpenInBrowserEnabled=false`,
  `-D${config}.systemTrayEnabled=false`,
  `-D${config}.kcefEnabled=false`,
  '-jar',
  jarPath
]

console.log(`engine ${pin.version}  port ${port}`)
const log = createWriteStream(join(rootDir, 'codegen.log'))
const child = spawn(javaBin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
child.stdout.pipe(log)
child.stderr.pipe(log)

let exitCode = null
let spawnError = null
child.on('error', (error) => {
  spawnError = error
})
child.on('exit', (code) => {
  exitCode = code
})

let succeeded = false
try {
  const deadline = Date.now() + 180_000
  let ready = false
  let last = 'no response yet'
  while (Date.now() < deadline) {
    if (spawnError) throw new Error(`could not start ${javaBin}: ${spawnError.message}`)
    if (exitCode !== null) throw new Error(`engine exited with ${exitCode} before it became ready`)
    await new Promise((resolveWait) => setTimeout(resolveWait, 400))
    try {
      const ping = await post('{ aboutServer { name version } }')
      last = `HTTP ${ping.status} ${JSON.stringify(ping.body).slice(0, 200)}`
      if (ping.status === 200) {
        console.log(`ready: ${ping.body?.data?.aboutServer?.version ?? 'unknown'}`)
        ready = true
        break
      }
    } catch (error) {
      last = `request failed: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  if (!ready) {
    // Keep the data folder on failure: its log is the only evidence of what the JVM did.
    throw new Error(
      `engine did not answer within 180 s (last: ${last})\nlog kept at ${join(rootDir, 'codegen.log')}`
    )
  }

  const introspection = await post(INTROSPECTION)
  if (introspection.status !== 200 || !introspection.body?.data?.__schema) {
    throw new Error(`introspection failed: HTTP ${introspection.status}`)
  }
  const schema = introspection.body.data.__schema

  await mkdir(outDir, { recursive: true })
  const sdl = printSdl(schema)
  const types = printTypes(schema)
  const meta = {
    generatedBy: 'scripts/generate-engine-client.mjs',
    engineVersion: pin.version,
    jar: pin.jar,
    sha256: await sha256File(jarPath),
    queryType: schema.queryType?.name ?? null,
    mutationType: schema.mutationType?.name ?? null,
    typeCount: schema.types.filter((type) => !type.name.startsWith('__')).length,
    // Deliberately stable output: the timestamp is NOT embedded in schema.graphql/types.ts,
    // so a re-run produces a reviewable diff only when the schema actually changed.
    source: 'live introspection of the pinned jar'
  }

  await writeFile(join(outDir, 'schema.graphql'), sdl, 'utf8')
  await writeFile(join(outDir, 'types.ts'), types, 'utf8')
  await writeFile(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8')

  console.log(`wrote ${meta.typeCount} types -> ${outDir}`)
  succeeded = true
} finally {
  await killTree(child.pid)
  await new Promise((resolveWait) => setTimeout(resolveWait, 800))
  if (succeeded) await rm(rootDir, { recursive: true, force: true }).catch(() => {})
}
