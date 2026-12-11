import { describe, expect, it } from 'vitest'

import type { BrowseManga, BrowsePage, DiscoveryResult } from '@shared/discovery'

import {
  GLOBAL_SEARCH_CONCURRENCY,
  dedupeMangas,
  initialGroups,
  loadingGroup,
  runGlobalSearch,
  type GlobalSearchGroup,
  type GlobalSearchTarget
} from './globalSearch'

function targets(count: number): GlobalSearchTarget[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index}`,
    name: `Source ${index}`
  }))
}

function manga(id: number): BrowseManga {
  return { id, title: `Title ${id}`, thumbnailUrl: null, inLibrary: false }
}

function page(mangas: readonly BrowseManga[]): DiscoveryResult<BrowsePage> {
  return { ok: true, data: { page: 1, hasNextPage: false, mangas } }
}

function rejected(message: string): DiscoveryResult<BrowsePage> {
  return { ok: false, error: { kind: 'failed', message } }
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

/** Long enough for a resolved gate to travel through the limiter and start the next task. */
function flush(): Promise<void> {
  return new Promise((done) => setTimeout(done, 0))
}

function byId(groups: readonly GlobalSearchGroup[]): Record<string, GlobalSearchGroup> {
  return Object.fromEntries(groups.map((group) => [group.sourceId, group]))
}

describe('initialGroups', () => {
  it('opens every target as its own loading group, in order', () => {
    const groups = initialGroups(targets(3))

    expect(Object.keys(groups)).toEqual(['s0', 's1', 's2'])
    expect(Object.values(groups).every((group) => group.status === 'loading')).toBe(true)
    expect(Object.values(groups).every((group) => group.error === null)).toBe(true)
    expect(loadingGroup('s9')).toEqual({ sourceId: 's9', status: 'loading', mangas: [], error: null })
  })
})

describe('dedupeMangas', () => {
  it('drops rows a source repeats, keeping the first occurrence in place', () => {
    const first = { ...manga(1), title: 'First copy' }
    const repeated = { ...manga(1), title: 'Repeated copy' }
    expect(dedupeMangas([first, manga(2), repeated, manga(1), manga(3)])).toEqual([
      first,
      manga(2),
      manga(3)
    ])
    expect(dedupeMangas([])).toEqual([])
  })

  it('a group answer carries each id once even when the source repeats it', async () => {
    const answered: GlobalSearchGroup[] = []
    await runGlobalSearch(
      targets(1),
      () => Promise.resolve(page([manga(7), manga(7), manga(8)])),
      (group) => answered.push(group)
    )
    expect(answered[0]?.mangas.map((m) => m.id)).toEqual([7, 8])
  })
})

describe('runGlobalSearch', () => {
  it('never runs more than three sources at once and answers every one', async () => {
    const list = targets(7)
    const gates = list.map(() => deferred<DiscoveryResult<BrowsePage>>())
    const started: string[] = []
    const answered: string[] = []
    let inFlight = 0
    let peak = 0

    const run = runGlobalSearch(
      list,
      (target) => {
        const index = Number(target.id.slice(1))
        inFlight += 1
        peak = Math.max(peak, inFlight)
        started.push(target.id)
        return gates[index].promise.then(() => {
          inFlight -= 1
          return page([manga(index)])
        })
      },
      (group) => answered.push(group.sourceId)
    )

    expect(GLOBAL_SEARCH_CONCURRENCY).toBe(3)
    // The first three are asked straight away; the other four wait their turn.
    expect(started).toEqual(['s0', 's1', 's2'])
    expect(peak).toBe(3)

    gates[0].resolve(page([manga(0)]))
    await flush()
    expect(started).toEqual(['s0', 's1', 's2', 's3'])
    expect(peak).toBe(3)

    gates.slice(1).forEach((gate, index) => gate.resolve(page([manga(index + 1)])))
    await run

    expect(peak).toBe(3)
    expect(answered).toHaveLength(7)
    expect(new Set(answered)).toEqual(new Set(list.map((target) => target.id)))
  })

  it('serialises when asked for a smaller cap', async () => {
    const list = targets(3)
    const gates = list.map(() => deferred<DiscoveryResult<BrowsePage>>())
    const started: string[] = []

    const run = runGlobalSearch(
      list,
      (target) => {
        started.push(target.id)
        return gates[Number(target.id.slice(1))].promise
      },
      () => undefined,
      1
    )

    expect(started).toEqual(['s0'])
    gates[0].resolve(page([]))
    await flush()
    expect(started).toEqual(['s0', 's1'])
    gates[1].resolve(page([]))
    await flush()
    expect(started).toEqual(['s0', 's1', 's2'])
    gates[2].resolve(page([]))
    await run
  })

  it('settles the other groups while a slow source is still thinking', async () => {
    const list = targets(3)
    const slow = deferred<DiscoveryResult<BrowsePage>>()
    const answered: GlobalSearchGroup[] = []

    const run = runGlobalSearch(
      list,
      (target) => (target.id === 's0' ? slow.promise : Promise.resolve(page([manga(1)]))),
      (group) => answered.push(group)
    )

    await flush()
    expect(answered.map((group) => group.sourceId)).toEqual(['s1', 's2'])
    expect(answered.every((group) => group.status === 'ok')).toBe(true)

    slow.resolve(page([]))
    await run
    expect(answered.map((group) => group.sourceId).sort()).toEqual(['s0', 's1', 's2'])
  })

  it('turns a rejecting source into its own error row and still answers the rest', async () => {
    const list = targets(5)
    const answered: GlobalSearchGroup[] = []

    // Resolves rather than rejects: FR-BRW-06's guarantee is about the run, not the source.
    await expect(
      runGlobalSearch(
        list,
        (target) => {
          if (target.id === 's1') return Promise.reject(new Error('socket hang up'))
          if (target.id === 's3') return Promise.resolve(rejected('HTTP error 503'))
          return Promise.resolve(page([manga(1)]))
        },
        (group) => answered.push(group)
      )
    ).resolves.toBeUndefined()

    const groups = byId(answered)
    expect(Object.keys(groups).sort()).toEqual(['s0', 's1', 's2', 's3', 's4'])
    expect(groups.s1).toEqual({
      sourceId: 's1',
      status: 'error',
      mangas: [],
      error: 'socket hang up'
    })
    // An engine answer of {ok:false} is a row too, not a thrown failure.
    expect(groups.s3.status).toBe('error')
    expect(groups.s3.error).toBe('HTTP error 503')
    for (const id of ['s0', 's2', 's4']) {
      expect(groups[id].status).toBe('ok')
      expect(groups[id].mangas).toHaveLength(1)
      expect(groups[id].error).toBeNull()
    }
  })

  it('reports an empty answer as a plain success so the group can show its empty state', async () => {
    const answered: GlobalSearchGroup[] = []
    await runGlobalSearch(
      targets(1),
      () => Promise.resolve(page([])),
      (group) => answered.push(group)
    )

    expect(answered[0]).toEqual({ sourceId: 's0', status: 'ok', mangas: [], error: null })
  })

  it('re-runs only the group a retry is given', async () => {
    const list = targets(3)
    const calls: Record<string, number> = {}
    let breakNextRun = true
    const call = (target: GlobalSearchTarget): Promise<DiscoveryResult<BrowsePage>> => {
      calls[target.id] = (calls[target.id] ?? 0) + 1
      if (target.id === 's1' && breakNextRun) {
        breakNextRun = false
        return Promise.reject(new Error('timed out'))
      }
      return Promise.resolve(page([manga(1)]))
    }

    const firstRun: GlobalSearchGroup[] = []
    await runGlobalSearch(list, call, (group) => firstRun.push(group))
    expect(byId(firstRun).s1.status).toBe('error')

    const retry: GlobalSearchGroup[] = []
    await runGlobalSearch(
      list.filter((target) => target.id === 's1'),
      call,
      (group) => retry.push(group)
    )

    expect(retry.map((group) => group.sourceId)).toEqual(['s1'])
    expect(retry[0]).toEqual({ sourceId: 's1', status: 'ok', mangas: [manga(1)], error: null })
    // The untouched groups were not asked again — retry is a run over one target.
    expect(calls).toEqual({ s0: 1, s1: 2, s2: 1 })
  })
})
