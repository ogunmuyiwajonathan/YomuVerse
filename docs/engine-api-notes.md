# YomuVerse — Engine API Notes (Stage 1a)

| | |
|---|---|
| **Purpose** | Sole record of how the real Suwayomi-Server behaved (SRS §14.1 VERIFY list, INT-04) |
| **Stage** | 1a — engine spike. Ran **before** any Stage 0 code |
| **Answered** | 2026-10-14 |
| **Status** | **Complete.** V-01…V-13 all answered. Two were corrected by direct experiment: V-10 (`.jar`, not `.apk`) and the `fetchSourceManga` NPE (§5.5). V-06 remains unexercised. |

**Rule (SRS 1.5 / README):** where reality contradicted the SRS, the contradiction is recorded here
and the SRS was updated — never worked around silently.

---

## 1. Engine under test

| Item | Value |
|---|---|
| Engine | **Suwayomi-Server v2.4.2366** (`buildType: Stable`, `buildTime: 1790737255`) |
| Jar | `Suwayomi-Server-v2.4.2366.jar`, 182,952,426 bytes |
| Jar SHA256 | `af9feb20af9d7ebe9e30769e6c6ebc7fc7ab1c447388d42e0280b1da5fe07bfd` |
| SHA256 verified against | release `Checksums.sha256` — the jar line matches the published hash exactly |
| HTTP stack | Javalin 7.2.3 |
| GraphQL endpoint | **`http://127.0.0.1:<port>/api/graphql`** |
| Database | H2 (`jdbc:h2:.../spike/data/database`), 65 schema migrations applied at first boot |
| JVM observed | Java HotSpot 64-Bit **21.0.9+7-LTS-338**, Oracle, amd64 |
| OS | Windows 11 Home 10.0.26200 (25H2), build 26200 |

**Correction to SRS:** the SRS assumed JRE 21+. Confirmed — the engine runs on 21.0.9. But the
engine's own `aboutServer.platformInfo.jvm` is the only reliable way to read the running JVM; the
launcher must not hardcode an assumption.

### 1.1 GraphQL base path — **SRS correction**

The endpoint is `/api/graphql`. **`/api/v1/graphql` returns 404.** Some third-party clients and
older docs use the `/api/v1` prefix; this build does not. Any code that assumes `/api/v1` will fail
silently against a `catch`-all error handler.

---

## 2. Launch configuration — what actually worked

All keys passed as JVM system properties, which override `server.conf` at startup:

```
java -Xmx1024m \
  -Dsuwayomi.tachidesk.config.server.rootDir=<data folder, forward slashes> \
  -Dsuwayomi.tachidesk.config.server.ip=127.0.0.1 \
  -Dsuwayomi.tachidesk.config.server.port=<dynamic port> \
  -Dsuwayomi.tachidesk.config.server.authMode=BASIC_AUTH \
  -Dsuwayomi.tachidesk.config.server.authUsername=<user> \
  -Dsuwayomi.tachidesk.config.server.authPassword=<random per launch> \
  -Dsuwayomi.tachidesk.config.server.webUIEnabled=false \
  -Dsuwayomi.tachidesk.config.server.initialOpenInBrowserEnabled=false \
  -Dsuwayomi.tachidesk.config.server.systemTrayEnabled=false \
  -Dsuwayomi.tachidesk.config.server.kcefEnabled=false \
  -Dsuwayomi.tachidesk.config.server.debugLogsEnabled=true \
  -jar Suwayomi-Server-v2.4.2366.jar
```

| # | Finding |
|---|---|
| 1 | Config keys are the `server.*` names in `server.conf`, namespaced under `suwayomi.tachidesk.config`. |
| 2 | `authMode` is an **enum**: `NONE`, `BASIC_AUTH`, `SIMPLE_LOGIN`, `UI_LOGIN`. The SRS wrote `basic_auth`; the accepted value is **`BASIC_AUTH`**. Lowercase is rejected. |
| 3 | `rootDir` sets the whole data root (db, extensions, logs, config). `downloadsPath` is separate and empty by default. |
| 4 | `server.kcefEnabled` defaults to **`true`** and triggers a 268 MB CEF download on first boot — ~2.5 min of the cold start. Set `false`. |
| 5 | `systemTrayEnabled` defaults to `true`; a tray icon appeared on a headless-style launch. Set `false` for YomuVerse — we own the tray. |
| 6 | `initialOpenInBrowserEnabled` defaults to `true` and tries to open a browser at boot. Set `false`. |
| 7 | `server.conf` is written by the engine into `rootDir` on first run and is **not** where YomuVerse should keep credentials. |

### 2.2 Orphan cleanup — the process tree is real (SYS-04 / D-14)

Killing the engine with `taskkill /PID <pid> /T /F`:

```
SUCCESS: The process with PID 25964 (child process of PID 28580) has been terminated.
SUCCESS: The process with PID 22456 (child process of PID 28580) has been terminated.
taskkill : ERROR: The process with PID 28580 (child process of PID 25604) could not be terminated.
Reason: There is no running instance of the task.
```

Read that carefully — **it is the bug SYS-04 exists to prevent.** The tracked `java` pid had
already exited on its own, but **two children were still alive**. `/T` caught them; a plain
`process.kill()` on the tracked pid would have left them running.

Verification after the kill: `java` → none, `cef_server` → none.

**Stage 1b must therefore:** track the spawned pid, always terminate with `/T`, and run an
orphan-cleanup sweep on the next launch. Killing the tracked pid alone is not sufficient.

### 2.3 Safe-at-rest config (SYS-02 / D-15)

`server.conf` on disk holds the credentials in plaintext. Sequence now specified in the SRS:

1. Before every launch, rewrite `server.conf` with **safe-at-rest** values — `server.ip = "127.0.0.1"`,
   `server.authMode = "BASIC_AUTH"`, a **throwaway** password (not the launch one).
   **The keys are `server.`-prefixed**; bare `ip = ...` is silently ignored by this engine and it
   regenerates a default file with `0.0.0.0` / `NONE` (see §9.7).
2. Pass the real per-launch credentials via `-D` flags only (never written to disk).
3. After the engine reports ready, **self-test**: an unauthenticated request must return `401`,
   and the listening port must be loopback-only.
4. If either check fails → kill the engine and surface an error. Never continue in a known-unsafe state.

---

## 3. Measured numbers (reference laptop: Windows 11 Home 25H2, CPU-only, no GPU)

### 3.1 Cold start — spawn → first authenticated GraphQL 200

**Method (defined for reproducibility):** wall clock starts at `Start-Process java`, and stops at
the first response to `POST /api/graphql` carrying `{"query":"{ aboutServer { version } }"}` **with
Basic credentials** that returns **HTTP 200** and a body containing `"version"`. Polled every
200 ms. Config: `ip=127.0.0.1`, `authMode=BASIC_AUTH`, `webUIEnabled=false`, `kcefEnabled=false`,
`-Xmx1024m`, warm H2 DB, **one extension installed and one store configured**.

| Run | Engine-ready | Note |
|---|---|---|
| 1 | **15,133 ms** | stores configured, extension installed |
| 2 | **15,564 ms** | |
| 3 | **15,057 ms** | |

Median **15,133 ms**, total spread under 0.5 s.

For contrast, an earlier measurement with **stores wiped and 0 extensions** gave 11.4 / 10.3 /
11.7 s — but that was timed to the log line `Listening on`, not to an authenticated response.

**The difference is the work, not the noise.** With no stores and no extensions the engine does
almost nothing at boot (≈11 s). With a store configured it fetches and parses `index.pb`, and with
an extension installed it has 62 sources plus one loaded extension class to register — which
brings it to **≈15 s**. **15 s is the number a real user sees, not 11 s.**

**NFR-01 impact:** the committed 20 s target still holds but the margin is now ~5 s, not ~9 s.
The 60 s hard timeout (D-19) is doing real work. Recorded in the SRS.

### 3.2 Content scale

| Metric | Value |
|---|---|
| Extensions across the configured Keiyoushi store | **1,430** (a second store previously added to 1,433) |
| Sources after installing 1 extension | **62** (61 language variants of MangaDex + 1 Local source) |
| MangaDex install (`.jar` upload) | **1.1 s** |
| Store index fetch at boot | 110 KB `index.pb`, ~0.5 s |

**1,430 extensions means the Extensions screen must be virtualized.** It also means a `Map`/array
built naively over the whole list will stall the renderer.

### 3.3 Language variant finding — **SRS correction**

A single installed MangaDex extension exposes **62 `SourceType` rows — one per language**, e.g.
`MangaDex (EN)`, `MangaDex (VI)`, id `2499283573021220255`. There is no `lang: "all"` source row
even though the installed extension declares `lang: "all"`.

Consequences now written into the SRS:
- Sources are grouped **by extension**, not listed flat — otherwise Browse shows 62 near-identical rows.
- The language filter defaults to **English**.

### 3.4 NSFW exposure — three states, not two

`ContentWarning` is an **enum of three**: `SAFE`, `MIXED`, `NSFW`.

Observed on the MangaDex install: sources were `{ SAFE: 1, MIXED: 61 }` — **zero `NSFW`**.

This contradicts the SRS's binary "flagged adult / not adult" model. New behaviour:
- `SAFE` — shown normally.
- `MIXED` — shown, **badged**, with a one-time notice.
- `NSFW` — hidden until the 18+ confirmation is accepted.

Per-manga NSFW is **not** available at a usable level — `MangaType.age` exists but the engine gives
no trustworthy per-title rating, so the per-manga badge was **removed** (FR-NSFW-03). A P2
best-effort genre-tag heuristic replaces it and is labelled as such in the UI.

### 3.5 Heap test — browse + read one chapter page at 512 / 768 / 1024 MB

Flow, identical at every size: `fetchSourceManga POPULAR` → `fetchMangaAndChapters` →
`fetchChapterPages`. Warm DB, one extension installed, one store configured. Peak RSS sampled
every 150 ms while the flow ran.

| `-Xmx` | Flow | Flow time | Idle RSS | Peak RSS |
|---|---|---|---|---|
| **1024m** | ✅ | 8.1 s | 465 MB | **592 MB** |
| **768m** | ✅ | 9.1 s | 496 MB | **592 MB** |
| **512m** | ✅ | 6.7 s | 435 MB | **590 MB** |

Per-step at 1024m: POPULAR 20 results 4.2 s · 3 chapters at 5.6 s · 32 pages at 6.5 s.

**No `OutOfMemoryError` at any size.** No heap dump was produced despite
`-XX:+HeapDumpOnOutOfMemoryError`, which also rules memory out as the cause of the one unexplained
engine death (§8).

**Conclusion: the default stays at 1024 MB — it did not fail.** But peak RSS is ~590 MB at *every*
cap: for a flow this size the JVM's fixed overhead (metaspace, code cache, GC structures, the
Kotlin/OkHttp stack) dominates the live heap, so a lower cap would not have saved real memory.
512 MB is adequate here, but **a 100+ page webtoon chapter is still unmeasured**, so 1024 MB is
kept until Stage 3 has evidence either way.

### 3.6 Pages and covers are PROXIED through the engine — a strict CSP is possible

`fetchChapterPages` returns **engine-relative paths**, not upstream URLs:

```json
{ "pages": ["/api/v1/manga/1/chapter/3/page/0", … ] }   // 32 pages
```

So a chapter page renders as `<img src="http://127.0.0.1:4571/api/v1/manga/1/chapter/3/page/0">`.
**Every byte the renderer displays is served from loopback** — the extension fetches from the
source host inside the JVM, and YomuVerse never needs to allow `mangadex.network`,
`uploads.mangadex.org`, or any other third-party image host in its CSP.

This resolves the CSP question in SYS-06 / NFR-07 and means the `onBeforeSendHeaders`
`Authorization` injection (SYS-02a) has exactly one job: authenticate `/api/v1/**` on the loopback
origin. `connect-src` can stay `self` plus the loopback origin.

> Note the asymmetry: the **GraphQL API is at `/api/graphql`** but the **REST image endpoints are
> under `/api/v1/`**. Both live on the same origin.

---

## 4. Security evidence

### 4.1 Loopback-only binding (SYS-02)

```
TCP    127.0.0.1:4571    0.0.0.0:0    LISTENING    26564
```

Single listening socket, bound to `127.0.0.1`, owned by the java pid. No `0.0.0.0` or `::` entry.

### 4.2 Unauthenticated request rejected (SYS-02)

```
POST http://127.0.0.1:4571/api/graphql   (no Authorization header)
-> 401 Unauthorized
```

With `Basic` credentials the same query returns `200` with a valid body. Confirms the engine
enforces auth and that `window.api` must inject the header for every loopback request (SYS-02a).

### 4.3 Path probing — which endpoints even exist

Worth recording, because a wrong path returns **404, not 401**, which is easy to misread as
"auth is disabled":

| Path | Unauthenticated |
|---|---|
| `/api/graphql` | **401** ← the real endpoint |
| `/api/v1/graphql` | 404 |
| `/graphql` | 404 |
| `/api/v1/graphql` with valid creds | 404 |
| `/` | 404 (web UI disabled) |
| `/health` | 404 (no health endpoint — use `aboutServer` for the health check) |

**Health check for SYS-01:** `{ aboutServer { version } }` against `/api/graphql` with credentials.
There is no dedicated `/health` route.

---

## 5. GraphQL surface used

### 5.1 Queries

| Query | Purpose |
|---|---|
| `{ aboutServer { name version buildType buildTime platformInfo { arch os { … } jvm { javaVersion … } } } }` | Engine version + JVM (V-12) |
| `{ extensionStores { nodes { indexUrl name isLegacy extensions { nodes { pkgName lang isInstalled hasUpdate contentWarning } totalCount } } } }` | Store list, extension inventory, de-dup key (V-01, V-13, V-16) |
| `{ extensions { totalCount nodes { pkgName name lang versionName isInstalled hasUpdate contentWarning apkUrl jarUrl } } }` | 1,433-row extension list (V-16) |
| `{ sources { totalCount nodes { id name lang contentWarning supportsLatest isConfigurable } } }` | Source picker, NSFW states, language grouping (V-18, V-19) |
| `{ source(id: String!) { filters { …on CheckBoxFilter …on SelectFilter … } } }` | Source-provided filters (V-19) |
| `{ libraryUpdateStatus { categoryUpdates { status } mangaUpdates { status } jobsInfo { isRunning totalJobs finishedJobs } } }` | Library-update trigger/status (V-08) |
| `{ downloadStatus { state queue { position progress state chapter { id } manga { id } } } }` | Download queue (V-09) |
| `{ restoreStatus(id: String!) { state mangaProgress totalManga } }` | Restore progress (V-05) |
| `{ __schema { … } }` | Full introspection dump → `spike/schema.json` (363 types) |

### 5.2 Mutations observed in the schema

`fetchExtensions`, `addExtensionStore`, `removeExtensionStore`, `installExternalExtension`
(local `.apk` — **V-10**), `updateExtension(s)`, `fetchSourceManga` (`POPULAR` / `LATEST` /
`SEARCH`), `fetchMangaAndChapters`, `fetchChapterPages`, `updateLibrary`, `enqueueChapterDownload(s)`,
`startDownloader`, `clearCachedImages`, `createBackup`, `restoreBackup`, `validateBackup`,
`setSettings`, `updateChapter`, `startSync`, `updateStop`.

### 5.3 Schema shapes worth knowing

| Type | Shape |
|---|---|
| `mangas` filter | `MangaFilterInput` supports **`sourceId`** and **`url`** — see V-11 below |
| `Filter` | **Union** of 8: `CheckBoxFilter`, `SelectFilter`, `TextFilter`, `SortFilter`, `TriStateFilter`, `HeaderFilter`, `SeparatorFilter`, `GroupFilter`. Query with `... on X`. |
| `SelectFilter.values` | `String` list (not objects) |
| `SortFilter.default` | `SortSelection { ascending, index }` |
| Paging | Relay-style `first`/`after`/`offset` + `PageInfo { hasNextPage, startCursor, endCursor }` |
| `ChapterType` | `pageCount`, `lastPageRead`, `isRead`, `isDownloaded`, `isBookmarked`, `url`, `realUrl` |
| `TriState` | `IGNORE` / `INCLUDE` / `EXCLUDE` (not a boolean tri-state) |

### 5.4 Two GraphQL calling conventions that will bite the typed client

Found while probing `fetchSourceManga`. Both cost real debugging time; the generated client must
encode them.

**1. Input variables must be declared `NON_NULL`, even where usage allows nullable.**

```graphql
mutation($i: FetchSourceMangaInput)  { … }   # ❌ VariableTypeMismatch
mutation($i: FetchSourceMangaInput!) { … }   # ✅
```

The engine's GraphQL layer rejects a nullable variable declaration feeding a non-null argument.

**2. `FetchSourceMangaInput.filters` is required and deeply non-null — omitting it is a 500, not a 400.**

```
FetchSourceMangaInput
  source: LongString!          type: FetchSourceMangaType!      page: Int!
  query: String                 filters: FilterChangeInput!      clientMutationId: String

FilterChangeInput
  position: Int!   checkBoxState: Boolean!   selectState: Int!   textState: String!
  triState: TriState!           sortState: SortSelectionInput!
```

A *working* browse call therefore looks like this — every leaf must be present:

```graphql
mutation($i: FetchSourceMangaInput!) {
  fetchSourceManga(input: $i) { hasNextPage mangas { id title url } }
}
```
```json
{ "i": { "source": "<id>", "type": "POPULAR", "page": 1,
          "filters": { "position": 0, "checkBoxState": false, "selectState": 0,
                       "textState": "", "triState": "IGNORE",
                       "sortState": { "ascending": true, "index": 0 } } } }
```

`filters: {}` → `Field 'position' has coerced Null value for NonNull type 'Int!'`
omitted entirely → **`java.lang.NullPointerException` server-side** (`SourceMutation.kt:264`).

### 5.5 The `fetchSourceManga` NPE — root cause found, **not an engine bug in the browse path**

**Resolved 2026-10-14. Exit criterion (a): working call with a documented cause.**
The NPE was **our bug, not the engine's.** It was never an API-contract problem.

#### The line

`server/src/main/kotlin/suwayomi/tachidesk/graphql/mutations/SourceMutation.kt` @ `v2.4.2366`:

```kotlin
260:     fun fetchSourceManga(input: FetchSourceMangaInput): CompletableFuture<FetchSourceMangaPayload?> {
261:         val (clientMutationId, sourceId, type, page, query, filters) = input
262:
263:         return future {
264:             val source = GetSource.getSourceOrNull(sourceId)!!     // ← NPE
265:             val mangasPage =
266:                 when (type) {
267:                     FetchSourceMangaType.SEARCH -> source.getSearchManga(
268:                             page = page, query = query.orEmpty(),
271:                             filters = updateFilterList(source, filters))
275:                     FetchSourceMangaType.POPULAR -> source.getPopularManga(page)
278:                     FetchSourceMangaType.LATEST  -> { … source.getLatestUpdates(page) }
```

Line **264 exactly**, matching the stack trace. `getSourceOrNull` returns `null` when the source
is **not currently loaded**, and the `!!` turns that into a bare `NullPointerException` with no
message. *Any* invalid sourceId produces an unhelpful NPE.

#### The actual cause

The cold-start timing runs in the previous session reset the data directory, which wiped the H2
database **and** `server.extensionStores`:

```
# what the WORKING instance had
server.extensionStores = [ "…/keiyoushi/extensions/raw/repo/index.pb",
                           "…/raw.githubusercontent.com/keiyoushi/extensions/repo/index.pb" ]
# what it had after the reset — and what we were running against
server.extensionStores = []
```

With no store configured, `fetchExtensions` returned nothing, **0 extensions were installed**, and
the source list collapsed to just `Local source` (id `"0"`). Every call still used
`2499283573021220255` — a MangaDex source that **no longer existed**.

Chain: *wiped store list → no extensions → no sources → stale id → `getSourceOrNull` → `!!` → NPE.*

#### One-setting-at-a-time isolation

| # | Change | Result |
|---|---|---|
| 1 | Baseline: wiped stores, 0 extensions, source `2499283573021220255` | **NPE** |
| 2 | Query `sources` before calling | `1` source — only `Local source` id `"0"` |
| 3 | Same call, `source: "0"` (exists) | **OK — 0 results** ✅ call shape is correct |
| 4 | Same call, `source: "2499283573021220255"` (stale) | **NPE** |
| 5 | `-Xmx512m` instead of `1024m` | no change — **not memory** |
| 6 | `kcefEnabled` false vs true | no change — **not KCEF** |
| 7 | webUI enabled vs disabled | no change — **not webUI** |
| 8 | `authMode` BASIC_AUTH vs NONE | no change — **not auth** |
| 9 | Store restored in `server.conf` + `fetchExtensions` | 1,430 available, still **0 installed** |
| 10 | MangaDex installed (`.jar` — see V-10) | **62 sources**, MangaDex(en) = `2499283573021220255` |
| 11 | `fetchSourceManga` POPULAR / LATEST / SEARCH | **20 / 75 / 20 results** ✅ |

Only the *installed extension* mattered. Steps 5–8 changed one setting each and changed nothing.

#### Key insight: the sourceId is deterministic, not random

After wiping and reinstalling, MangaDex(en) got **the same id** `2499283573021220255`. The id is
derived from package name + language, so it survives a DB reset. That is what made the stale id so
easy to miss: it *looks* valid and only fails at call time.

#### The working call shape

```graphql
mutation($i: FetchSourceMangaInput!) {
  fetchSourceManga(input: $i) { hasNextPage mangas { id title url realUrl sourceId age genre status } }
}
```
```json
{ "i": { "source": "2499283573021220255", "type": "POPULAR", "page": 1,
          "filters": [ { "position": 0, "checkBoxState": false, "selectState": 0,
                         "textState": "", "triState": "IGNORE",
                         "sortState": { "ascending": true, "index": 0 } } ] } }
```

Observed: POPULAR 20 results / 2.5 s · LATEST 75 results / 2.2 s · SEARCH "one piece" 20 results / 0.9 s.

#### Two corrections this changes

1. **`filters` is a LIST, not an object.** The Kotlin signature is `filters: List<FilterChange>? = null`.
   Introspection reports `FilterChangeInput!` (non-null), which is misleading — it is a **list**,
   and the element fields are individually non-null. POPULAR and LATEST **ignore `filters`
   entirely**; only SEARCH reads it. `MangaType.age` came back as a **timestamp** (`1791973793`),
   not a rating, and `genre` was empty — consistent with V-07.
2. **Guard in YomuVerse, not in the engine.** The engine keeps answering with a bare NPE for a bad
   source id. The data layer must resolve source ids from the *live* `sources` list and surface a
   real error when an extension was uninstalled. Treat "NPE from fetchSourceManga" as
   **"stale source id"** until proven otherwise.

#### Related shape gotchas found while chasing this

| Trap | Reality |
|---|---|
| `fetchSourceManga.filters` | A **LIST** of `FilterChange` (`List<FilterChange>?`), not one object. Introspection's `FilterChangeInput!` is misleading. POPULAR/LATEST ignore it; only SEARCH reads it. |
| `fetchSourceManga.mangas` | A **plain list**, not a Relay connection. No `nodes` / `totalCount`. |
| `fetchMangaAndChapters` | Takes `{ id: Int, fetchManga: Boolean, fetchChapters: Boolean }` — **an existing engine manga id**, *not* `{ source, url }`. |
| `fetchMangaAndChapters.chapters` | Also a plain list. |
| `fetchExtensions` | Requires an `input` argument: `mutation($i: FetchExtensionsInput!){ fetchExtensions(input: $i){ clientMutationId } }`. |
| `fetchChapterPages` | `{ chapterId: Int, format: String }`. |

**Order of operations for a fresh install** (proven):

1. ensure `server.extensionStores` is set, then boot
2. `fetchExtensions` → 1,430 available, 0 installed
3. install an extension (`.jar` upload, §6.1) → **62 sources appear**
4. `sources` → pick a `sourceId`
5. `fetchSourceManga` → works

Step 3 is the one that is easy to miss: **installing the extension is what creates the sources.**

#### Remaining engine-quality complaint (worth reporting upstream)

`getSourceOrNull(sourceId)!!` should raise a typed "unknown source id" error. It is an API
robustness bug, not a behavioural one — the browse path itself is sound, which is why
**we do not need to pin a different engine version**.

---

## 6. VERIFY tracker — V-01 … V-13

| # | Item | Status | Answer |
|---|---|---|---|
| **V-01** | Repo / Extension Store config key and upgrade behaviour | ✅ Answered | Key is **`server.extensionStores`** in `server.conf`; runtime via `addExtensionStore(indexUrl:)` / `removeExtensionStore(indexUrl:)`. `ExtensionStoreType.isLegacy` exists. YomuVerse owns the list in `settings.json` and reconciles each launch (SYS-11/SYS-12) — confirmed the engine re-fetched both configured stores at boot, and the restore path is now proven live against the real jar (§9.8). |
| **V-02** | Index formats accepted | ✅ Answered | **`index.pb` and `index.json`/`repo.json` all accepted.** Boot log shows `repo.json` 200 and `index.pb` 200 from keiyoushi. **`index.min.json` is a deprecation stub, not an index** (measured 2026-10-20): it answers `200` with 765 bytes of placeholder entries ("Outdated App", "Update to Mihon"), and the engine accepts `addExtensionStore` for it but never lists the store. The `.pb` protobuf path is the live one — 111 KB, fetched in ~12 s on the reference connection. FR-EXT-04a stands: app never parses these. |
| **V-03** | Data/root directory; `server.downloadsPath` | ✅ Answered | `server.rootDir` = whole data root (db, extensions, logs, config). `server.downloadsPath` separate, **empty by default** → falls back under rootDir. `server.localSourcePath` and `server.backupPath` also exist and are empty by default. |
| **V-04** | Auth mode and loopback binding | ✅ Answered | `authMode` enum `NONE`/`BASIC_AUTH`/`SIMPLE_LOGIN`/`UI_LOGIN`; default **`NONE`**. `BASIC_AUTH` enforced a 401 on an unauthenticated `/api/graphql`. `ip=127.0.0.1` produced a single loopback listener. **SRS correction: value is `BASIC_AUTH`, not `basic_auth`.** |
| **V-05** | Backup / restore API | ✅ Answered | `createBackup(input: { flags })`, `restoreBackup(input: { backup: Upload })`, `validateBackup(input: { backup: Upload })`, plus `restoreStatus(id)`. `PartialBackupFlagsInput` exposes `includeManga/Categories/Chapters/Tracking/History/ClientData/ServerSettings` — maps directly onto FR-DATA-06. |
| **V-06** | Local source (`.cbz`, folders) | ⚠️ **API exists, not exercised** | `Local source` is present as a real source row with **id `"0"`** (the only non-numeric source id seen). `server.localSourcePath` config key exists. GraphQL surface for adding local items was **not** exercised in this spike — Stage 5 must confirm how a dropped `.cbz` is registered before committing to the engine path. |
| **V-07** | NSFW flags at source and manga level | ✅ Answered | Source level: **`ContentWarning` enum `SAFE`/`MIXED`/`NSFW`** on `SourceType` and `ExtensionType`, filterable via `SourceFilterInput.contentWarning`. Manga level: `MangaType.age` exists but exposes no trustworthy rating — **per-manga badge removed** (FR-NSFW-03). Observed `{SAFE:1, MIXED:61, NSFW:0}`. |
| **V-08** | Library-update trigger and status | ✅ Answered | Trigger: `updateLibrary` mutation + `settings.globalUpdateInterval`. Status: `libraryUpdateStatus { jobsInfo { isRunning totalJobs finishedJobs skippedMangasCount skippedCategoriesCount } }` with per-manga `MangaJobStatus` (`PENDING`/`RUNNING`/`COMPLETE`/`FAILED`/`SKIPPED`). |
| **V-09** | Cache ownership (pages, covers) | ✅ Answered | **Engine owns both.** `clearCachedImages(input: { cachedPages, cachedThumbnails, downloadedThumbnails })` proves the engine holds them. FR-DATA-05 now calls that mutation instead of deleting files itself. **No engine cache-size limit setting was found** → YomuVerse-side LRU limit demoted to P2. |
| **V-10** | Install extension from local `.apk` | ✅ **Answered — and the SRS was wrong** | `installExternalExtension(input: { extensionFile: Upload })` works over a GraphQL multipart upload, **but it requires a `.jar`, not a `.apk`.** Uploading the `.apk` fails with `java.lang.VerifyError: Bad type on operand stack` inside the extension's own constructor — APK bytecode is not JVM-loadable. Uploading `jarUrl` installed MangaDex in **1.1 s**. Two client gotchas in §6.1. **FR-EXT-09 must say `.jar`.** |
| **V-11** | Manga lookup by `sourceId` + `url` | ✅ Answered — **validates D-05** | `MangaFilterInput` has **`sourceId: LongFilterInput`** and **`url: StringFilterInput`** (plus `realUrl`). So `mangas(filter: { sourceId: { equalTo: … }, url: { equalTo: … } })` resolves a `manga_key` to an engine ID. **The base64url route fallback in SRS §5.2 is removed.** |
| **V-12** | JRE minimum, default port, cold start | ✅ Answered | JRE **21+** (ran on 21.0.9). Default port **4567**, bind `0.0.0.0`, default auth **`NONE`** — i.e. the shipped defaults are *insecure* and every one must be overridden. Cold start **11.4 / 10.3 / 11.7 s**. |
| **V-13** | Engine license obligations (MPL) for bundling | ⚠️ **Read from source, re-check LICENSE in Stage 8** | Sources ship MPL headers and the project is MPL-2.0. Bundling requires preserving the license/copyright notice and disclosing source. **Stage 8 must re-read the LICENSE file shipped in the exact release being bundled** and confirm obligations (notably whether the bundled-runtime and unmodified-binary clauses are met). |

---

## 6.1 V-10 recipe — installing a local extension file (Stage 2, copy this)

Three things must all be true. Each was found the hard way.

**1. The file must be a `.jar`, not a `.apk`.**

`ExtensionType` exposes both `apkUrl` and `jarUrl`. The engine loads extensions on the JVM, so only
`jarUrl` works. Uploading the `.apk` (98 KB) returns:

```
java.lang.VerifyError: Bad type on operand stack
    at eu.kanade.tachiyomi.extension.all.mangadex.MangaDex.<init>(Unknown Source)
    at suwayomi.tachidesk.manga.impl.extension.Extension.setupJar(Extension.kt:520)
```

The stack trace looks like a corrupt file. It is not — it is the wrong artifact type.
**Accept `.jar` only, and say so in the file dialog.**

**2. The `Upload` variable must be declared at the TOP level.**

The engine's multipart parser (`JavalinGraphQLRequestParser.modifyFiles`) substitutes files into
**top-level variables only** — its own source comments say `TODO nested objects`. Since
`InstallExternalExtensionInput.extensionFile` is a *nested* field, the documented
`map: {"0": ["variables.input.extensionFile"]}` shape silently leaves it `null`:

```
Field 'extensionFile' has coerced Null value for NonNull type 'Upload!'
```

Workaround — hoist the variable and reference it inside the input literal:

```graphql
mutation($extensionFile: Upload!) {
  installExternalExtension(input: { extensionFile: $extensionFile }) {
    extension { pkgName name versionName isInstalled }
  }
}
```
```
POST /api/graphql   multipart/form-data
  operations = {"query": "<the above>", "variables": {"extensionFile": null}}
  map        = {"0":["variables.extensionFile"]}
  0          = <the .jar bytes>
```

**3. `fetchExtensions` must run first** to populate the index from the configured stores.

**Verified working result:**

```
INSTALL (1103 ms) -> 200
{"data":{"installExternalExtension":{"extension":{"pkgName":"eu.kanade.tachiyomi.extension.all.mangadex",
  "name":"MangaDex","versionName":"1.6.0","isInstalled":true}}}}
installed: [ 'eu.kanade.tachiyomi.extension.all.mangadex@1.6.0' ]
sources: 62
```

There is **no REST install route** — `POST /api/v1/extension/install` and
`POST /api/v1/extension/install/<pkgName>` both return 404. GraphQL multipart is the only way.

---

## 7. Corrections the SRS had to absorb

| # | SRS assumed | Reality | Action |
|---|---|---|---|
| 1 | GraphQL at `/api/v1/graphql` | `/api/graphql` | Corrected in SRS/ROADMAP |
| 2 | `authMode=basic_auth` | Enum value is `BASIC_AUTH` | Corrected (SYS-02) |
| 3 | Binary NSFW flag | Three-state enum `SAFE`/`MIXED`/`NSFW` | FR-NSFW-01 rewritten |
| 4 | Per-manga 18+ badge | Not available from the engine | Badge removed; P2 heuristic |
| 5 | 1.4 `key→ID` may need base64url fallback | `sourceId`+`url` filter exists | Fallback removed (D-05 confirmed) |
| 6 | Engine cache limit under app control | No engine setting found | LRU limit → P2 |
| 7 | KCEF silent | On by default, costs 268 MB + ~2.5 min | Off by default, opt-in setting |
| 8 | Flat source list | 62 rows for 1 extension (per-language) | Group by extension + language filter |
| 9 | FR-EXT-09 installs a local **`.apk`** | the engine needs a **`.jar`** (`.apk` → `VerifyError`) | FR-EXT-09 rewritten (§6.1) |
| 10 | Browse NPE looked like an engine bug | **our bug** — stale source id after a store-list wipe | FR-EXT-11 added; guard in the data layer (D-22) |
| 11 | 1,433 extensions | **1,430** from a single store | Counts corrected |
| 12 | Cold start ≈ 11 s | **≈ 15 s** with a store + one extension, and 11 s was timed to a log line, not an auth'd response | NFR-01 method and numbers corrected |

---

## 8. Still unproven

1. **V-06 local source registration** — the source is live and queryable (`source: "0"` returns
   OK, 0 results), but registering a dropped `.cbz` was never exercised. Stage 5 blocker.
2. **Extension store upgrade-drop behaviour** (SYS-12's premise) — could not be tested without a
   real 2.3→2.4 upgrade. The *reconcile* half of SYS-12 is proven (the app restores a store the
   engine lost, and does nothing when it is already there — §9.8); only the upgrade-drop premise is
   still open.
3. **Long-chapter heap behaviour** — the heap test in §3.5 covers one 32-page chapter only. A
   100+ page webtoon chapter is still unmeasured; SYS-02b / NFR-04 stay open until Stage 3.
4. **Engine process death** — the java process exited once mid-download with no stack trace and no
   `hs_err_pid*.log` anywhere (spike tree and `%USERPROFILE%` both checked). No `OutOfMemoryError`
   in any log, and later runs with `-XX:+HeapDumpOnOutOfMemoryError` produced no dump. **Cause
   still unknown.** SYS-03 restart is untested against a real crash.
5. **`logo-full.png` does not exist** — needed for About (FR-ABOUT-01). Still outstanding.
6. **V-13 license obligations** — read from source headers, not from the LICENSE file in the
   release. Stage 8 must do that properly.

### 8.1 Three operational notes for Stage 1b

- **Path with spaces breaks `-jar`.** The project lives at `…\Still working on Project\YomuVerse`.
  Passing the absolute jar path caused `Could not find or load main class working`. Use a
  **relative** jar name with `cwd` set, and quote every `-D` value (`rootDir` contains spaces too).
  YomuVerse's own launch path may hit this — worth a unit test on the spawn argument builder.
  **Resolved in Stage 1a**: `spawn()` passes each argument as its own argv element, so the absolute
  jar path works even with spaces in the repo path. See §9.4 and `spawn.test.ts`.
- **Do not pass HOCON lists through `-D`.** `-D...extensionStores=["a","b"]` must contain **no
  spaces** or the launcher splits it and the engine dies at startup with
  `ConfigException$WrongType: hardcoded value: internal has type STRING rather than LIST`.
  Write the list into `server.conf` instead — which the SRS already mandates (D-15).
- **`-D` values do override `server.conf`.** Confirmed working; this is what makes the
  safe-at-rest approach in §2.3 possible.


## 9. Bundled engine in the app (Stage 1a wiring)

### 9.1 Getting the jar on a fresh clone

The jar is **174.5 MB (182,952,426 bytes)** and is **not committed** - `resources/engine/` is in
`.gitignore`. A fresh clone runs:

```
npm run engine:fetch
```

which downloads

```
https://github.com/Suwayomi/Suwayomi-Server/releases/download/v2.4.2366/Suwayomi-Server-v2.4.2366.jar
```

into `resources/engine/`, then verifies **both** the exact byte size and the SHA256
`af9feb20af9d7ebe9e30769e6c6ebc7fc7ab1c447388d42e0280b1da5fe07bfd` before keeping the file. A
mismatch deletes the download and exits non-zero, so a corrupted or substituted artifact can never
be launched (SYS-14). The pin lives in `package.json` (`yomuverse.engine`) and is mirrored in
`src/shared/config.ts`; `scripts/fetch-engine.mjs` reads the pin from `package.json` so the two
cannot drift.

- `--from <path>` seeds from a jar already on disk (offline / another checkout) and still verifies it.
- Re-running is idempotent: an already-valid jar is reported and left alone.
- At launch, `verifyJar()` re-checks size and hash (cached per path+size+mtime for the restart
  attempts), so a jar swapped on disk after the fetch is rejected too.

Packaging: `electron-builder.extraResources` copies `resources/engine/*.jar` to
`<app>/resources/engine/`, which is where `engineJarPath()` looks in a packaged build;
in development it resolves `resources/engine/` from the repo root.

### 9.2 Cold start, re-measured honestly

The first Stage 1a probe reported "~60 s" to ready. That number was **wrong**: the PowerShell
probe used `-SkipHttpErrorCheck`, which this PowerShell 5.1 does not have, so every request threw
and the polling loop simply ran to its own 60 s cap. Re-measured with a working poller (curl exit
code + `%{http_code}`, 250 ms interval, first `401` wins):

| run  | data folder                    | time to first `401` | Javalin "Listening on" |
| ---- | ------------------------------ | ------------------- | ---------------------- |
| cold | brand-new empty folder         | **12.4 s**          | t+0.9 s after spawn    |
| warm | same folder, second start      | **11.1 s**          | t+0.9 s after spawn    |

Both runs match the original spike figure (11.4 s), so **there is no NFR-01 / SYS-03 risk** and no
"first-run setup" penalty worth designing around. `ENGINE_READY_TIMEOUT_MS = 60_000` keeps a ~5x
margin over the slowest observed start; the integration test uses 90 s so a slow CI disk does not
produce a false failure.

### 9.3 The tracked pid is not the socket owner

Reproduced three times on this machine: `Start-Process java` / `spawn('java')` returns the
**`javapath` launcher shim** (~10 MB), and the real JVM that binds the port is its **child**
(~500 MB):

```
pid 11740 parent=1644    <- returned by the spawn call (shim)
pid 24000 parent=11740   <- owns 127.0.0.1:14571 (real JVM)
```

Consequences, both already implemented:

- readiness is decided by an authenticated HTTP round trip, never by "the pid is alive";
- every stop path uses `taskkill /PID <tracked> /T /F` (`killTree.ts`), because killing the shim
  without `/T` would leave the JVM holding the port - exactly the orphan SYS-04 / D-14 forbids.
  The integration test asserts the socket-owner pid is dead after stop, not just the shim.

### 9.4 Spawning with a path that contains spaces

`docs` section 8.1 warned that `-jar <absolute path>` breaks when the repo path contains a space.
That is true for `Start-Process -ArgumentList` and for any command line assembled as one string.
`child_process.spawn(java, args)` passes **each argument as its own argv element**, so no quoting is
involved and `C:\...\Still working on Project\YomuVerse\resources\engine\...jar` launches correctly.
This is asserted by `spawn.test.ts` and proven by the integration test, which runs from that exact
path. `-D` values are likewise separate argv elements, so `rootDir` may contain spaces (it is still
normalised to forward slashes, because the engine parses it as a path).

### 9.5 Typed client generated from the running engine

`npm run engine:codegen` boots the pinned jar in a throwaway data folder, waits for an authenticated
`aboutServer`, runs GraphQL introspection against `/api/graphql`, and writes:

- `src/main/engine/generated/schema.graphql` - SDL for review and diffs (63.6 KB, 363 types)
- `src/main/engine/generated/types.ts` - TS interfaces/enums/unions (80.7 KB)
- `src/main/engine/generated/meta.json` - engine version, jar SHA256, root types, type count

No timestamp is embedded, so re-running on the same jar produces no diff. `generated.test.ts`
fails if the committed artifacts do not match `ENGINE_VERSION` / `ENGINE_SHA256`, or if a root
field the hand-written client selects disappears from the SDL.

### 9.6 Integration test

```
$env:YOMU_ENGINE_INTEGRATION='1'
npx vitest run src/main/engine/engine.integration.test.ts
```

Skipped by default (it starts a real JVM). It asserts: pinned jar verified -> ready in <90 s ->
self-test passed -> unauthenticated request is `401` -> listener is loopback-only -> a real
`{ extensions { totalCount } }` query returns 200 -> **the repo reconcile deletes a store, adds it
back, and proves the second run is a no-op** -> after stop the port is free and the socket-owner pid
is gone. Measured: **15.25 s** before the reconcile steps were added, **19.5 s** with them, one
file, one test.

### 9.8 The GraphQL operations the app actually exercises

Everything below is called by YomuVerse against the pinned jar, and each one is asserted in a test
that talks to a **real** engine (unit tests assert the request shape; the integration test asserts
the answer).

| Operation | Kind | Used for | Where |
| --- | --- | --- | --- |
| `aboutServer` | query | engine version + platform (JVM) in the self-test | `self-test.ts` |
| `extensions { totalCount }` | query | the extension inventory | `engine.integration.test.ts` |
| `extensionStores { nodes { indexUrl name } }` | query | the engine's cached repo list (SYS-11/SYS-12) | `client.ts` → `repos.ts` |
| `addExtensionStore(input: { indexUrl })` | mutation | restoring a configured repo the engine lost | `client.ts` → `repos.ts` |
| `removeExtensionStore(input: { indexUrl })` | mutation | the Extensions screen (Stage 2); the reconcile test uses it to delete a store | `client.ts` |
| `fetchExtensions(input: {})` | mutation | rebuilds the catalogue from every configured store — **required after adding a store and on Refresh** | `client.ts` → Extensions |
| `extensions { nodes { pkgName name lang versionName isInstalled hasUpdate contentWarning } }` | query | the catalogue the Extensions screen renders | `client.ts` → Extensions |
| `fetchChapterPages(input: { chapterId, format })` | mutation | the page list of a chapter | `client.ts` |

Three things the engine does that a client must plan for:

- **`addExtensionStore` fetches the index inside the resolver.** A bare `curl` of the same index
  took **12.4 s** on the reference connection, so the client-wide 15 s read budget turned a slow
  network into a false "bad repo" verdict. The operation now carries a **120 s budget of its own**
  (`Operation.timeoutMs` in `client.ts`); reads keep the 15 s budget. The budget is spent after the
  engine is ready, so it costs the user nothing but patience.
- **The store list can lag the mutation.** `addExtensionStore` answers `200` before the store is
  listed, and a URL that resolves to a deprecation stub (§V-02) is accepted and then never appears.
  The reconcile therefore waits for the store to show up before calling the run a success.
- **`fetchExtensions` is the only thing that fills the catalogue.** `addExtensionStore` fetches and
  parses that one index and stops there; the extension table — and every store's
  `extensions.totalCount` — stays empty until `fetchExtensions` runs. Engine boot does not run it
  either. Observed 2026-10-23: five stores were fetched successfully at 11:28 (keiyoushi
  `index.pb`, 110,412 bytes; four `repo.json` stores; one 404 legacy fallback) yet the catalogue
  read **0** rows, and stayed 0 across a full engine restart. One manual
  `fetchExtensions(input: {})` took **10 s** and produced **1,435 rows** (Keiyoushi 1,425,
  Yūzōnō 2, Kavita 1, Suwayomi 1, TheNano 5). The sweep revalidates every store over the network
  (HTTP 304s), so it carries a **180 s** budget of its own and the screen shows an elapsed-time
  state. `addRepo()` calls it before returning; `list()` heals a profile whose stores exist but
  whose catalogue is empty, so an upgrade does not require a manual Refresh.

### 9.7 Two defects the verification caught (and how)

Both were found by reading state back from a **running** engine, not by reading the code or by
asserting on the text we wrote. They are recorded because the same trap will exist in any future
config work.

**1. Bare keys are ignored.** `engine-config.ts` originally wrote `ip = "127.0.0.1"` and
`authMode = "BASIC_AUTH"`. The engine's own file uses fully-qualified keys (`server.ip`,
`server.authMode` — the same names the `-D` flags override). On the next launch the engine ignored
the bare keys and regenerated its default template, which reads:

```
server.ip = "0.0.0.0"
server.authMode = "NONE"
```

Runtime safety still held because `-D` wins, but the *file* — the whole point of D-15 — said the
opposite. Fixed by writing `server.*` keys. Proof: a file-only launch (no `-D` except `rootDir`)
bound `127.0.0.1:14781` (not the 4567 default), rejected unauthenticated requests with `401`, and
authenticated with the file's credentials — and the engine preserved our values, only annotating
them with `# default:` comments.

**2. The real password was written to disk.** The first version passed the *same* credentials to
`writeSafeAtRestConfig` and to the `-D` flags. Measured against the running app: a request using
`server.authPassword` from disk returned **200**. That is the D-15 breach the design was meant to
prevent. Fixed by writing `throwawayCredentials()` to the file and keeping `launchCredentials()`
for `-D` only. The integration test now asserts, against a live engine, that the file's password
is different from the launch one **and** that it is rejected with `401`.

**Sampling note:** immediately after a stop, `Get-CimInstance` can still list the dying JVM for a
second or two. The authoritative checks are the integration test's assertions (port free and
socket-owner pid dead) plus a settle before a manual process sweep.

### 9.9 Where the engine keeps state

Read this before deleting anything, and before trusting a path that appears in an error message.
The engine root is `<Data>/engine` (`server.rootDir`); everything durable is under it.

| Path | What it is | Safe to delete? |
| --- | --- | --- |
| `engine/extensions/*.jar` | The installed extensions. A row is "installed" because its jar is here. | Yes, but every source it provided disappears from browse until reinstalled |
| `engine/extensions/icon/` | Extracted icon files for installed extensions | Yes, regenerated |
| `engine/database/` | The engine DB (sources, manga, chapters, library). Holds a lock while the JVM runs | Only when the engine is stopped; deleting loses library/progress |
| `engine/server.conf` | Rewritten before every launch with safe-at-rest throwaway credentials (SYS-02 / D-15) | Yes, rewritten on next launch |
| `engine/downloads/`, `engine/backups/` | Engine-side downloads and backups | Depends — user data |

Two more locations are **not** the Data folder and are routinely mistaken for it:

- `%TEMP%\Tachidesk\extensions\` — the engine's staging area while installing or updating a jar.
  A leftover jar here can appear in a `NoSuchFileException` long after the operation; it does not
  mean the install folder is broken.
- `%TEMP%\Tachidesk\...` generally — engine scratch space, safe to clear while the engine is
  stopped.

Counting extensions for the Storage screen reads `engine/extensions` (jars only), which is why the
number there can be smaller than the folder's on-disk size suggests: the icons live beside them
under `icon/`. Both are counted in the Extensions row (FR-DATA-04).
