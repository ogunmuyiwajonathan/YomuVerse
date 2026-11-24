# FR-DL-03 — a downloaded chapter reads from disk while the source is down

Stage 5, slice 5 (verification, no code). This records the offline-reading check on
the real app: the source host was unreachable at the same time the reader played a
chapter that the engine had finished downloading.

**Honest scope:** this is "the source did not answer", exercised by the site's own
timeouts and confirmed with a direct probe. It is **not** an OS-level Wi-Fi switch;
that toggle stays a human-only check, because an agent must not disable the
machine's networking.

## Condition at measurement time

- Engine v2.4.2366 on loopback port 57051, app CDP 9376.
- `Invoke-WebRequest https://asurascans.com -TimeoutSec 12` → **"The operation has
  timed out."**
- The app's own Details route for the same title failed with the same condition:
  *"This is taking longer than usual / The site didn't answer in time."*

## Reader, downloaded chapter

Deep link `#/read/229?chapter=9601`.

| Fact | Value |
| --- | --- |
| First paint of pages | **515 ms** |
| Page counter | `1 / 12` |
| Chapter 4 (`?chapter=9604`) | `1 / 11` |
| Image origin | `http://127.0.0.1:57051/api/v1/manga/229/chapter/1/page/0?format=image` |
| Image sizes seen | `1200 x 800`, `800 x 16488`, `800 x 16222` |

The bytes come from the engine's download folder, not the site: the same run lists
`001.webp … 012.webp` plus `ComicInfo.xml` per chapter on disk, and the engine
reports `isDownloaded: true` for chapters 9601–9604.

## The gap this exposed

`discoveryDetails` still calls the source, so **Details cannot open offline** even
for a fully downloaded title; the reader route works only when it is reached with
the chapter id already known. The library card → Details → chapter path is therefore
unavailable with the source down. The next Stage 5 slice must give Downloads its own
list of finished chapters from the engine's database (`chapters { isDownloaded }`),
so an offline user has a path to what they own.

A second gap: a **not**-downloaded chapter (`?chapter=9605`) still renders the
engine's 12-page list, but every page image fails to load silently — no banner, no
retry, the page counter reads `1 / 12` over blank frames. That is the same class as
the Stage 5 low-disk item ("a clear error instead of failing silently") and needs an
error surface in the reader.

## Gates

No source files changed in this slice. `git status` for the evidence path only.

## Captures

- `offline.json` — the probe, the Details failure text, and the two reader runs.
