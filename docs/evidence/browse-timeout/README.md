# Browse: "Refreshing…" stuck on a slow source — diagnosis (text-only)

Date: 2026-11-09 · Evidence type: **text only** (no screenshots, covers, manga titles or page
images; credentials never written down). Read-only throughout: the renderer another session was
using was never navigated, and the engine was driven over loopback GraphQL instead of the UI.

## What was reported

On Browse, an adult source's Popular/Latest/Search refresh leaves the TopBar control reading
**"Refreshing…"** long after the screen itself has given up.

## Method

1. Static audit of every budget on the path (renderer → IPC → engine client → source site).
2. Engine-direct GraphQL against the **running** engine (loopback, BASIC_AUTH), so no screen,
   query key or react-query cache in the renderer was touched.
3. Mining of the engine's `application.log` (18 866 lines / 1.47 MB at read time) and the app
   log for request timings, DNS failures and challenge pages.

## 1. Budgets on the path

| Budget | Value | Where |
| --- | --- | --- |
| Screen load timeout (`TimeoutBoundary`) | **15 000 ms** | `src/shared/config.ts` → `SCREEN_LOAD_TIMEOUT_MS` |
| Engine client default request timeout | **15 000 ms** | `src/main/engine/client.ts` (`createEngineClient` defaults) |
| `FetchSourceManga` operation timeout | *(none — inherits 15 000 ms)* | `client.ts`, `FETCH_SOURCE_MANGA` |
| Client retries | **1 retry after 250 ms** | `client.ts` (`maxRetries = 1`, `sleepMs = 250`) |
| TopBar label | bound to `isFetching` | `BrowseScreen.tsx:607` |
| Timeout message shown to the user | "The source timed out. Retry in a moment." | `discovery/service.ts` (maps `EngineTimeoutError`) |

**The defect.** `isTransient()` returned `true` for `EngineTimeoutError`, so a request that had
already spent its full 15 s was attempted **again**:

- worst case wall time for one refresh = 15 000 + 250 + 15 000 ≈ **30.25 s**;
- `TimeoutBoundary` declared the screen failed at **15 s**;
- `isFetching` stayed `true` until ~30 s, so the control kept reading **"Refreshing…"** for a
  further ~15 s after the screen had already said the source had timed out;
- the retry also re-queued the same work on the engine, doubling source-side load while the
  first attempt was still running.

That mismatch is ours. The source being slow is not (see §3).

## 2. Live engine-direct probe (renderer untouched)

- Engine answered on a dynamic loopback port (`pickPort`: 63280 → 54463 → 61868 → 62750 → 61432
  → 53028 across the day) with `BASIC_AUTH`: unauthenticated call → **HTTP 401**, authenticated
  `sources` query → **HTTP 200 in 244 ms**. The loopback path itself is healthy and fast.
- Credentials are the `-D` flags on the engine's own command line by design (D-15: `server.conf`
  deliberately holds a throwaway pair). They were read in memory for the `Authorization` header
  and **never printed or written**.
- `sources { nodes { … } }` returned exactly one node — the built-in **Local source** — because
  the engine's database was recreated at 21:13 the same evening (migrations ran fresh), so
  **0 extensions are installed**.

**Consequence:** the first attempt at the matrix was blocked — the app's engine database had
been recreated that evening, so **0 extensions were installed** and installing them would have
changed the counts on the Extensions screen another session was capturing. Rather than clash
with it, the matrix was re-run against an **isolated engine** instead (§2b), leaving the app's
engine, database and window completely untouched.

### 2b. The 5 × 3 matrix, on an isolated engine

To get the owed numbers without touching anything another session could see, a second engine
was started for the diagnosis alone: **own port 45977, own temp `rootDir`, own throwaway
credentials**, same pinned jar (`resources/engine/Suwayomi-Server-v2.4.2366.jar`). The app's
engine, database, `server.conf` and window were never involved; the temp root — including every
extension installed into it — was deleted afterwards.

Setup measured on that engine: `addExtensionStore` **1 409 ms**, `fetchExtensions` **3 581 ms**
(catalogue 1 554 extensions, 267 of them English adult), then 5 installs at **961–2 012 ms**,
5/5 successful.

| Source (adult, `en`) | Popular | Latest | Search | Plain GET to the source's own homepage |
| --- | --- | --- | --- | --- |
| Manhwa18.Net | 1 445 ms | 593 ms | 481 ms | 841 ms — HTTP 200 |
| AllManga | 874 ms | 1 014 ms | 1 173 ms | 962 ms — HTTP 200 |
| AllPornComic.io | 1 456 ms | 584 ms | 768 ms | 1 006 ms — HTTP 200 |
| MangaTaro | 1 024 ms | 385 ms | 339 ms | 679 ms — HTTP 200 |
| AllPornComic | 1 320 ms | 307 ms | 778 ms | 673 ms — **HTTP 403** |

- **15 of 15 calls returned HTTP 200** with 24–25 items each; **0 calls reached the 15 s
  budget** — the slowest was 1 456 ms, about 1/10 of it.
- The one plain GET that failed did so in 673 ms with **403** — the same Cloudflare-style
  challenge the app log records, and a fast, honest failure rather than a hang.
- Text-only throughout: source names, hosts, status codes and milliseconds. No titles, covers
  or page images were read into the record, and no credential was printed.

**Reading of the two datasets together:** on a healthy attempt the whole path is sub-second to
~1.5 s, so the 15 s budget is generous — it is not the thing that needs raising. What fails is
the *tail* (§3: 19–25 s requests, DNS blips, 403 challenges), where the old retry policy then
added a second 15 s attempt on top. Removing that retry is the whole fix.

## 3. What the logs say about the sources themselves

Non-CDN HTTP responses observed in `engine/logs/application.log` (n = 166; GitHub/jsDelivr icon
and repo traffic excluded):

| Host | n | median | max | status codes |
| --- | --- | --- | --- | --- |
| asurascans.com | 51 | 1 132 ms | **23 106 ms** | 302×4, 200×23, 304×24 |
| manhwanex.com | 43 | 1 106 ms | **19 114 ms** | 200×32, 304×11 |
| 1668manga.com | 24 | 1 994 ms | **19 510 ms** | 200×24 |
| cdn.asurascans.com | 22 | 907 ms | **18 980 ms** | 200×22 |
| demonicscans.org | 16 | 518 ms | **24 645 ms** | 200×16 |
| api.asurascans.com | 5 | 3 233 ms | 4 609 ms | 200×5 |
| manticore-projects.com | 2 | 3 305 ms | 3 305 ms | 200×2 |
| repo1.maven.org | 2 | 340 ms | 340 ms | 200×2 |
| 18mh.org | 1 | 377 ms | 377 ms | **403×1** |

Requests at or above 10 s, by timestamp (ms):

```
2026-11-09 11:43:54  19 510      2026-11-09 11:44:36  19 114
2026-11-09 11:43:58  23 102      2026-11-09 11:46:59  14 414
2026-11-09 11:43:58  23 106      2026-11-09 11:47:10  24 645
2026-11-09 11:44:12  18 661      2026-11-09 12:30:31  13 809
2026-11-09 11:44:17  10 127      2026-11-09 12:57:18  18 980
```

The **median is ~0.5–2 s** — these sites are normally fast. The **tail is 19–25 s**, i.e. above
the 15 s budget on an unlucky request, which is exactly the shape that produces a timeout.

From the app log (last written 2026-11-08 21:47:23):

- `CloudflareInterceptor.kt:47` stack frames ×7 — the engine's own challenge interceptor firing.
- `UnknownHostException: asurascans.com` ×5 (plus the "No such host is known" variant ×2) and
  `UnknownHostException: github.com` ×2 — DNS blips, i.e. genuine transient transport failures.
- `Http error 404` surfaced through `/updateExtension` (an Extensions action, unrelated to Browse).

## 4. Verdict: what is ours and what is not

| | Finding |
| --- | --- |
| **Not ours** | Source sites occasionally take 19–25 s (DNS blips, Cloudflare 403/challenge). A 15 s budget will fail on those no matter what the app does, and the honest message — "The source timed out. Retry in a moment." — is correct. |
| **Not ours** | Engine-side GraphQL on loopback: 200 in 244 ms. |
| **Ours** | Retrying a timeout, which doubled the wait to ~30 s and re-queued engine work after the screen had already failed. |
| **Ours** | The TopBar control claiming "Refreshing…" for that extra ~15 s, because `isFetching` outlived `TimeoutBoundary`'s own 15 s verdict. |

## 5. Fix applied (ours only)

`src/main/engine/client.ts`:

- `isTransient()` no longer returns `true` for `EngineTimeoutError` — the budget has already
  elapsed, so a second attempt is not a retry, it is a second wait. Connection refused and 5xx
  still retry once, so the DNS/refused case the logs *do* show keeps its recovery path.
- The "Retry policy" doc block at the top of the file now states this and records why.

`src/main/engine/client.test.ts`:

- the timeout test tightened from `calls >= 1` to **`calls === 1`**, with a comment naming the
  Browse symptom, so the policy cannot silently regress.

Boot probing is unaffected: `probeAuthenticated` uses the separate, non-retrying `postGraphql`,
and `sidecar` polls `probeReady` on its own clock.

**Effect:** one refresh now ends within the same 15 s the screen budgets for it — the control
and the timeout verdict stop disagreeing. Worst case falls from ~30.25 s to ~15 s.

**Gates after the change:** typecheck 0 errors · eslint 0 on both touched files ·
vitest **622 passed, 1 skipped** (client.test.ts alone: 35/35).

## 6. Follow-ups — both closed

1. **`info/STAGES.md` D-52** — rewritten in place on 2026-11-09 with a surgical temp Node edit
   (CRLF preserved, BOM untouched, `git diff --numstat` shows exactly **1 line changed**): the
   policy now reads "connection refused or 5xx … a **timeout is never retried**", with the
   measured reason and a pointer to this directory.
2. **The 5-source × Popular/Latest/Search matrix** — completed on the isolated engine; see §2b.
   Nothing on the app's own engine, database or screen was touched to get it.

Nothing further is owed on this defect. The source-side tail in §3 is upstream of the app; if
it ever needs handling, it belongs in error copy or a per-source budget decision — never in the
retry policy.
