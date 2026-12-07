/**
 * The test-profile-only "Simulate offline" switch (owner 2026-12-07).
 *
 * A throwaway profile exists so the failure states can be looked at on purpose. The app's own
 * internet traffic goes through a `fetch` injected at construction (see `createAniListCatalogue`),
 * so one flag here turns every one of those requests into the same `TypeError` a browser throws
 * when the network is down — no DNS games, no unplugging anything, and the real app cannot reach
 * this code path because main refuses the switch outside a profile.
 *
 * It deliberately does not claim more than that: the engine is a separate process on loopback and
 * keeps doing its own source requests. `main/ipc` also cancels renderer-originated HTTP(S) through
 * the session's request filter, exempting loopback for the same reason.
 */
let offline = false

/** Flip the simulation. Only `main/ipc` calls this, and only for a test profile. */
export function setOfflineSimulation(on: boolean): void {
  offline = on
}

export function isOfflineSimulation(): boolean {
  return offline
}

/**
 * Wrap a `fetch` so every call fails the way an offline browser fails. Injected where a service
 * accepts `fetchImpl`, so the switch costs no branching at the call sites.
 */
export function offlineFetch(fetchImpl: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    if (offline) {
      throw new TypeError('Failed to fetch (offline simulation is on in this test profile)')
    }
    return fetchImpl(input, init)
  }
}
