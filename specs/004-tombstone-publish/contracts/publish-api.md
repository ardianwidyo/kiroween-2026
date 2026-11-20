# Contract: Publish API

Endpoints under `/api/published`. They follow the existing error envelope,
`{"error": {"code", "message"}, ...extra}`, from `server/errors.py`, and every 429 carries
`Retry-After` and `retryAfterSeconds`. The request body limit is the existing 256 KB.

An id that does not match `^[a-z2-7]{12}$` is treated exactly like an unknown id.

## POST /api/published: publish

Limit: **10/hour** per client.

**Request**

```json
{ "pipe": { "schemaVersion": 1, "id": "…", "name": "…", "nodes": [], "edges": [] } }
```

| Field | Rules |
|---|---|
| `pipe` | Required object. Must pass the shared pipe schema and the engine's pre-run rules. Unknown fields in the body are rejected. |

**201**

```json
{
  "id": "a2b3c4d5e6f7",
  "manageKey": "…43 URL-safe characters…",
  "links": {
    "page": "https://example.org/p/a2b3c4d5e6f7",
    "json": "https://example.org/p/a2b3c4d5e6f7.json",
    "rss": "https://example.org/p/a2b3c4d5e6f7.rss"
  },
  "publishedAt": "2026-11-19T10:00:00Z"
}
```

`manageKey` is returned **only here** and cannot be read again. The link base is
`PHANTOM_PUBLIC_URL` when set, otherwise the address the request came in on.

**Errors**

| Status | `error.code` | When | Extra fields |
|---|---|---|---|
| 422 | `invalid_pipe` | The pipe fails the checks, or has no source node (issue code `no_source`) | `issues`: the same list as `POST /api/pipes/validate`, plus `no_source` |
| 422 | `invalid_request` | The body is not of the expected shape | — |
| 413 | `payload_too_large` | The body is above 256 KB | — |
| 429 | `rate_limited` | Publish limit reached | `retryAfterSeconds` |
| 503 | `store_unavailable` | The database cannot be reached | — |

## GET /api/published/{id}: definition for the share page

Limit: the existing read limit (120/minute).

**200**

```json
{
  "id": "a2b3c4d5e6f7",
  "pipe": { "…": "the pipe document" },
  "publishedAt": "2026-11-19T10:00:00Z",
  "updatedAt": "2026-11-19T10:00:00Z",
  "links": { "page": "…", "json": "…", "rss": "…" }
}
```

It never contains the manage key or its digest. It refreshes `last_opened_at` (at most once
an hour).

**Errors**: `404 pipe_gone` (unknown, unpublished or expired, with one identical body);
`503 store_unavailable`.

## POST /api/published/{id}/run: run for the share page

Limit: the existing run limit (20/minute). No request body.

**200**

```json
{
  "result": { "output": [], "nodes": {}, "durationMs": 0, "startedAt": "…" },
  "producedAt": "2026-11-19T10:00:00Z",
  "ageSeconds": 42,
  "truncated": false
}
```

`result` has exactly the shape of `POST /api/pipes/run`, so the web app's run display works
unchanged. It is the shared snapshot (research R4/R5): at most 4 minutes old (`ageSeconds` is at most 240). A run where
every source failed is still a `200` here (the page needs the per-node errors); only the
public feeds turn it into a 503.

**Errors**: `404 pipe_gone`; `429 rate_limited`; `503 store_unavailable`.

## PUT /api/published/{id}: update

Limit: **30/hour** per client. Header: `X-Manage-Key: <key>`.

**Request**: the same body as publish. **200**: the same body as `GET`, with a new
`updatedAt`. The same links now serve the new version, and the cached snapshot is dropped.

**Errors**

| Status | `error.code` | When |
|---|---|---|
| 401 | `invalid_manage_key` | The header is missing, the key does not match, **or the id does not exist or is malformed** |
| 422 | `invalid_pipe` | The new pipe fails the checks |
| 429 | `rate_limited` | Limit reached |

Update and Unpublish never answer 404: an id that does not exist and a wrong key give the
same `401 invalid_manage_key`, so a caller cannot probe for ids. For an unknown id the
service still compares the given key against a dummy digest, so the time taken does not
reveal whether the id exists.

## DELETE /api/published/{id}: unpublish

Limit: **30/hour** per client. Header: `X-Manage-Key`. **204** on success: the row is
deleted, the snapshot is dropped, and all three links now answer `404 pipe_gone`.
**Errors**: `401 invalid_manage_key` (same rule as Update); `429 rate_limited`.

## Rules for every endpoint

- Messages are plain English in the project's haunted tone, and never contain internal
  details, SQL, stack traces or the manage key.
- Logs hold the action, the id, the outcome and the duration, and nothing else.
- At most one write per request, and a failed write leaves the stored pipe unchanged.
