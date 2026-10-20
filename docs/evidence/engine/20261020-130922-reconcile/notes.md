# Repo reconcile against the real jar (SYS-11, SYS-12, D-02, FR-EXT-04a)

**Date:** 2026-10-20 13:09:22
**What:** the Stage 1a done-when — "deleting repos from the engine and relaunching restores them" —
executed against the pinned Suwayomi jar.

## The run

`src/main/engine/engine.integration.test.ts` (skipped unless `YOMU_ENGINE_INTEGRATION=1`):

1. `client.removeExtensionStore(storeUrl)` — the store is gone from the engine.
2. `runtime.reconcileRepos([storeUrl])` — the app's reconcile path adds it back
   (`added: [storeUrl]`, `failed: []`).
3. `runtime.reconcileRepos([storeUrl])` again — a no-op (`added: []`, `alreadyPresent: [storeUrl]`).
4. `runtime.reconcileRepos(['http://insecure.test/repo/index.json'])` — reported and skipped, never
   added (`failed` length 1).

`integration-test.txt` — "Test Files 1 passed (1)", "Tests 1 passed (1)", 19.5 s.

## Two findings that changed the implementation

**The index URL must be `index.pb`.** The first attempt used
`https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.min.json`. The mutation answered
`200` and reported the store as added, but the store never appeared in `extensionStores`. A
`curl` of that URL returns a 765-byte **deprecation stub** (two placeholder entries, "Outdated App"
and "Update to Mihon"), not the index. The live index is `…/repo/index.pb` (111 KB), and the engine
accepts it. `docs/engine-api-notes.md` V-02 now says so.

**`addExtensionStore` needs its own timeout.** The engine fetches and parses the index *inside*
that resolver. A bare `curl` of the same index took **12.4 s** on the reference connection, so the
client-wide 15 s read budget turned a slow network into a false "bad repo" verdict. The operation
now carries a 120 s budget of its own (`Operation.timeoutMs`); reads keep the 15 s budget.

## What was *not* done

Reconciliation only **adds**. Removing a store in the engine also removes the extensions that came
from it, and no screen can show that consequence yet (Stage 2), so a launch must not decide it.
`removeExtensionStore` exists in the client for the Extensions screen, not for the reconciler.
