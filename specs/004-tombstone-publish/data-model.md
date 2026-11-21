# Data Model: Tombstone Publish

The entities from [spec.md](spec.md). One table is stored; everything else is computed or
lives in the browser.

## Published Pipe (table `published_pipes`)

| Column | Type | Rules |
|---|---|---|
| `id` | text, primary key | Matches `^[a-z2-7]{12}$`; random (research R2); unique |
| `pipe` | text (JSON) | The pipe document exactly as accepted: it passed the shared schema and the engine's pre-run rules; at most 256 KB |
| `key_hash` | text | Hex SHA-256 of the manage key; never the key |
| `version` | integer | Starts at 1; +1 on each Update; part of the snapshot cache key |
| `created_at` | timestamp (UTC) | Set on publish |
| `updated_at` | timestamp (UTC) | Set on publish and on each Update |
| `last_opened_at` | timestamp (UTC) | Set on publish; refreshed on a feed read or a page open, at most once an hour; indexed for the purge |

- **No results, no visitor data, no secrets** are stored (FR-028, FR-029).
- **Unpublish** deletes the row. A deleted, expired or never-existing id are
  indistinguishable to callers (FR-015).
- **Expiry** is a delete of rows whose `last_opened_at` is more than 90 days old.

## Manage Key

A 192-bit random value, shown once, sent in the `X-Manage-Key` header. The service only
keeps its digest and compares in constant time. A wrong or missing key gives the same
refusal, so the answer never says whether an id exists.

## Share Links

Computed from an id and the site's public base address; not stored.

| Link | Address |
|---|---|
| Share page | `{base}/p/{id}` |
| JSON feed | `{base}/p/{id}.json` |
| RSS feed | `{base}/p/{id}.rss` |

## Snapshot (in memory only)

| Field | Type | Rules |
|---|---|---|
| `result` | the engine's run result as JSON | Per-node reports plus the output items |
| `producedAt` | UTC time | When the run finished |
| `items` | list | The output items, cut to 100 |
| `truncated` | boolean | True when the output had more than 100 items |
| `failedSources` | list of `{nodeId, label, message}` | One entry per source node that reported an error |
| `allSourcesFailed` | boolean | The pipe has at least one source and every source node reported an error |

- **Key**: `(id, version)`. **Lifetime**: 4 minutes from `producedAt` (plus at most 1 minute in a reader's HTTP cache, so no reader holds a result older than 5 minutes).
- **Dropped** on Update and Unpublish.
- **Never persisted.**

## Pipe Document

The shared pipe format already used by the engine, the editor and the medium. It is the only
thing that can be published.

## Browser: manage keys (`localStorage`, key `phantom-pipes:keys:v1`)

```json
{ "a2b3c4d5e6f7": { "manageKey": "…", "publishedAt": "2026-11-19T10:00:00Z" } }
```

- A map from published id to its key and publish time.
- Every read and write is wrapped in try/catch; a failure means "could not keep the key".
- Never copied into the draft, an exported file, a log or a URL.

## Browser: the editor's link to a published pipe

The editor store gets `published: { id: string } | null`, and the draft envelope gets an
optional `published` field holding the same `id` (no key). Older drafts without the field
load as "not published". A new document, an example, an import or a copy clears it.

## Editor state: publish control (`src/publish/store.ts`)

```text
idle ──publish──▶ publishing ──ok──▶ published{links, keyKept}
                       └──fail──▶ failed{kind, message, retryAt?}
published ──update──▶ publishing (same links) ──ok──▶ published
published ──unpublish (confirmed)──▶ unpublishing ──ok──▶ idle
failed ──edit / retry──▶ idle | publishing
```

- A new `publishId` tags each request, and a result for an older tag is ignored, as in the
  summon flow.
- The control is disabled while the pipe has local problems or no source (FR-002).

## Share page state (`src/share/`)

```text
loading ──ok──▶ ready
        └──404──▶ gone          ("laid to rest")
        └──error──▶ unavailable  (friendly message, Try again)
ready ──Run──▶ running ──ok──▶ ready (with results, producedAt)
                       └──429 / error──▶ ready (with a message)
```
