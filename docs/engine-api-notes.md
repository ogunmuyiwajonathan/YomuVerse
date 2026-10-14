# YomuVerse — Engine API Notes (Stage 1a)

| | |
|---|---|
| **Purpose** | Sole record of how the real Suwayomi-Server behaved (SRS §14.1 VERIFY list, INT-04) |
| **Stage** | 1a — engine spike. Ran **before** any Stage 0 code |
| **Answered** | 2026-10-14 |
| **Status** | V-01…V-13 answered. V-06, V-10 exist in the schema but were not exercised. |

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

1. Before every launch, rewrite `server.conf` with **safe-at-rest** values — `ip = 127.0.0.1`,
   `authMode = BASIC_AUTH`, a throwaway password.
2. Pass the real per-launch credentials via `-D` flags only (never written to disk).
3. After the engine reports ready, **self-test**: an unauthenticated request must return `401`,
   and the listening port must be loopback-only.
4. If either check fails → kill the engine and surface an error. Never continue in a known-unsafe state.

---

## 3. Measured numbers (reference laptop: Windows 11 Home 25H2, CPU-only, no GPU)

### 3.1 Cold start — process spawn → "Listening on"

| Run | Log file created | Listening | Elapsed |
|---|---|---|---|
| 1 (first boot, 65 migrations) | 01:11:18.913 | 01:11:30.275 | **11.4 s** |
| 2 (warm) | 01:11:39.076 | 01:11:49.327 | **10.3 s** |
| 3 (warm) | 01:11:57.905 | 01:12:09.582 | **11.7 s** |

Measured **without** `-Xmx` headroom concerns but **with** CEF disabled. The very first run also
included the 268 MB CEF download; `kcefEnabled=false` removes that cost entirely.

**NFR-01 retargeted:** UI visible within **3 s**, engine ready within **20 s**, hard timeout **60 s**
then the error screen. The measured ~11 s leaves comfortable headroom; the 15 s placeholder in the
SRS was about right, and 20 s is the committed target.

### 3.2 Content scale

| Metric | Value |
|---|---|
| Extensions across configured stores | **1,433** |
| Sources after installing 1 extension | **62** (61 language variants of MangaDex + 1 Local source) |
| MangaDex install | **2.9 s** |

**1,433 extensions means the Extensions screen must be virtualized.** It also means a `Map`/array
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

### 5.5 Open engine bug found

`fetchSourceManga` returned an **NPE on every attempt**, including a fully-populated filter object
and all three modes (`POPULAR`, `LATEST`, `SEARCH`):

```
ERROR suwayomi.tachidesk.graphql.server.TachideskGraphQLServer -- GraphQL execution failed due to
java.lang.NullPointerException
    at suwayomi.tachidesk.graphql.mutations.SourceMutation$fetchSourceManga$1.invokeSuspend(SourceMutation.kt:264)
```

An earlier engine instance (before the data directory was reset for the cold-start timing runs)
returned real MangaDex results through the same call, so the schema and arguments are correct.
**Stage 2 must re-test this before building Browse on it.** If it persists, the fallback is the
source-specific fetch path or a different engine build — not a silent workaround.

---

## 6. VERIFY tracker — V-01 … V-13

| # | Item | Status | Answer |
|---|---|---|---|
| **V-01** | Repo / Extension Store config key and upgrade behaviour | ✅ Answered | Key is **`server.extensionStores`** in `server.conf`; runtime via `addExtensionStore(indexUrl:)` / `removeExtensionStore(indexUrl:)`. `ExtensionStoreType.isLegacy` exists. YomuVerse owns the list in `settings.json` and reconciles each launch (SYS-11/SYS-12) — confirmed the engine re-fetched both configured stores at boot. |
| **V-02** | Index formats accepted | ✅ Answered | **`index.pb` and `index.json`/`repo.json` all accepted.** Boot log shows `repo.json` 200 and `index.pb` 200 from keiyoushi. `.min.json` untested but the `.pb` protobuf path is the live one. FR-EXT-04a stands: app never parses these. |
| **V-03** | Data/root directory; `server.downloadsPath` | ✅ Answered | `server.rootDir` = whole data root (db, extensions, logs, config). `server.downloadsPath` separate, **empty by default** → falls back under rootDir. `server.localSourcePath` and `server.backupPath` also exist and are empty by default. |
| **V-04** | Auth mode and loopback binding | ✅ Answered | `authMode` enum `NONE`/`BASIC_AUTH`/`SIMPLE_LOGIN`/`UI_LOGIN`; default **`NONE`**. `BASIC_AUTH` enforced a 401 on an unauthenticated `/api/graphql`. `ip=127.0.0.1` produced a single loopback listener. **SRS correction: value is `BASIC_AUTH`, not `basic_auth`.** |
| **V-05** | Backup / restore API | ✅ Answered | `createBackup(input: { flags })`, `restoreBackup(input: { backup: Upload })`, `validateBackup(input: { backup: Upload })`, plus `restoreStatus(id)`. `PartialBackupFlagsInput` exposes `includeManga/Categories/Chapters/Tracking/History/ClientData/ServerSettings` — maps directly onto FR-DATA-06. |
| **V-06** | Local source (`.cbz`, folders) | ⚠️ **API exists, not exercised** | `Local source` is present as a real source row with **id `"0"`** (the only non-numeric source id seen). `server.localSourcePath` config key exists. GraphQL surface for adding local items was **not** exercised in this spike — Stage 5 must confirm how a dropped `.cbz` is registered before committing to the engine path. |
| **V-07** | NSFW flags at source and manga level | ✅ Answered | Source level: **`ContentWarning` enum `SAFE`/`MIXED`/`NSFW`** on `SourceType` and `ExtensionType`, filterable via `SourceFilterInput.contentWarning`. Manga level: `MangaType.age` exists but exposes no trustworthy rating — **per-manga badge removed** (FR-NSFW-03). Observed `{SAFE:1, MIXED:61, NSFW:0}`. |
| **V-08** | Library-update trigger and status | ✅ Answered | Trigger: `updateLibrary` mutation + `settings.globalUpdateInterval`. Status: `libraryUpdateStatus { jobsInfo { isRunning totalJobs finishedJobs skippedMangasCount skippedCategoriesCount } }` with per-manga `MangaJobStatus` (`PENDING`/`RUNNING`/`COMPLETE`/`FAILED`/`SKIPPED`). |
| **V-09** | Cache ownership (pages, covers) | ✅ Answered | **Engine owns both.** `clearCachedImages(input: { cachedPages, cachedThumbnails, downloadedThumbnails })` proves the engine holds them. FR-DATA-05 now calls that mutation instead of deleting files itself. **No engine cache-size limit setting was found** → YomuVerse-side LRU limit demoted to P2. |
| **V-10** | Install extension from local `.apk` | ⚠️ **API exists, not exercised** | `installExternalExtension(input: { extensionFile: Upload })` is present in the schema, and `ExtensionType.apkUrl`/`apkName` are exposed. **Not called in this spike** — Stage 2 must exercise it with a real `.apk` upload before FR-EXT-09 is called done. |
| **V-11** | Manga lookup by `sourceId` + `url` | ✅ Answered — **validates D-05** | `MangaFilterInput` has **`sourceId: LongFilterInput`** and **`url: StringFilterInput`** (plus `realUrl`). So `mangas(filter: { sourceId: { equalTo: … }, url: { equalTo: … } })` resolves a `manga_key` to an engine ID. **The base64url route fallback in SRS §5.2 is removed.** |
| **V-12** | JRE minimum, default port, cold start | ✅ Answered | JRE **21+** (ran on 21.0.9). Default port **4567**, bind `0.0.0.0`, default auth **`NONE`** — i.e. the shipped defaults are *insecure* and every one must be overridden. Cold start **11.4 / 10.3 / 11.7 s**. |
| **V-13** | Engine license obligations (MPL) for bundling | ⚠️ **Read from source, re-check LICENSE in Stage 8** | Sources ship MPL headers and the project is MPL-2.0. Bundling requires preserving the license/copyright notice and disclosing source. **Stage 8 must re-read the LICENSE file shipped in the exact release being bundled** and confirm obligations (notably whether the bundled-runtime and unmodified-binary clauses are met). |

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

---

## 8. Still unproven

1. **`fetchSourceManga` is broken right now** — NPE at `SourceMutation.kt:264` on all three modes
   (§5.5). An earlier engine instance returned real results through the same query, so this looks
   like an engine or data-state bug rather than a wrong call. **Stage 2 blocker.**
2. **V-06 local source registration** — schema confirms a `Local source` id `0`, but how a
   dropped `.cbz` gets registered was not exercised. Stage 5 blocker.
3. **V-10 local `.apk` upload** — mutation exists, never called. Stage 2 blocker.
4. **Heap headroom** — the `-Xmx512m` / `768m` browse + read-one-page test was **not completed**.
   It needs a working browse path, which is blocked by item 1. **1024 MB remains an unvalidated
   default** and SYS-02b stays open until Stage 3.
5. **Engine process death** — the java process exited once during the spike (mid chapter download,
   no stack trace, clean logs). **Cause unknown.** SYS-03 restart is untested against a real crash.
6. **Extension store upgrade-drop behaviour** (SYS-12's premise) — could not be tested without a
   real 2.3→2.4 upgrade.
7. **`logo-full.png` does not exist** — needed for About (FR-ABOUT-01). Still outstanding.
8. **V-13 license obligations** — read from source headers, not from the LICENSE file in the
   release. Stage 8 must do that properly.

### 8.1 Two operational notes for Stage 1b

- **Path with spaces breaks `-jar`.** The project lives at `…\Still working on Project\YomuVerse`.
  Passing the absolute jar path caused `Could not find or load main class working`. Use a
  **relative** jar name with `cwd` set, and quote every `-D` value (`rootDir` contains spaces too).
  YomuVerse's own launch path may hit this — worth a unit test on the spawn argument builder.
- **`-D` values override `server.conf`.** Confirmed working; this is what makes the
  safe-at-rest approach in §2.1 possible.

