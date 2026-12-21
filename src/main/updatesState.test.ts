import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  UPDATES_STATE_FILE,
  emptyUpdatesState,
  loadUpdatesState,
  saveUpdatesState
} from './updatesState'

let dir: string | null = null
afterEach(async () => {
  if (dir !== null) await rm(dir, { recursive: true, force: true })
  dir = null
})

describe('updatesState', () => {
  it('returns the empty state when the file is missing', async () => {
    dir = await mkdtemp(join(tmpdir(), 'yomu-updates-'))
    const state = await loadUpdatesState(dir)
    expect(state.lastCheckAt).toBeNull()
    expect(state.counts.size).toBe(0)
    expect(state.completed.size).toBe(0)
  })

  it('round-trips lastCheckAt, counts and completed', async () => {
    dir = await mkdtemp(join(tmpdir(), 'yomu-updates-'))
    await saveUpdatesState(dir, {
      lastCheckAt: 1_700_000_000_000,
      counts: new Map([
        [1, 3],
        [2, 0]
      ]),
      completed: new Set([2])
    })
    const state = await loadUpdatesState(dir)
    expect(state.lastCheckAt).toBe(1_700_000_000_000)
    expect(state.counts.get(1)).toBe(3)
    expect(state.counts.get(2)).toBe(0)
    expect([...state.completed]).toEqual([2])
  })

  it('treats corrupt JSON and wrong field types as empty instead of throwing', async () => {
    dir = await mkdtemp(join(tmpdir(), 'yomu-updates-'))
    await writeFile(join(dir, UPDATES_STATE_FILE), '{not json', 'utf8')
    expect(await loadUpdatesState(dir)).toEqual(emptyUpdatesState())

    await writeFile(
      join(dir, UPDATES_STATE_FILE),
      JSON.stringify({ lastCheckAt: 'soon', counts: { bad: 'x', '-1': 2, '3': 4 }, completed: ['a', 5] }),
      'utf8'
    )
    const state = await loadUpdatesState(dir)
    expect(state.lastCheckAt).toBeNull()
    expect(state.counts.get(3)).toBe(4)
    expect(state.counts.has(-1)).toBe(false)
    expect([...state.completed]).toEqual([5])
  })

  it('writes through a temp file so no .tmp is left behind', async () => {
    dir = await mkdtemp(join(tmpdir(), 'yomu-updates-'))
    await saveUpdatesState(dir, emptyUpdatesState())
    const raw = await readFile(join(dir, UPDATES_STATE_FILE), 'utf8')
    expect(JSON.parse(raw)).toMatchObject({ version: 1, lastCheckAt: null })
  })
})
