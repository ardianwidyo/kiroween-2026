# Contract: Medium HTTP API

Both endpoints live under `/api/medium` and follow the existing error envelope,
`{"error": {"code", "message"}, ...extra}`, from `server/errors.py`. The request body
limit is the existing 256 KB.

## GET /api/medium/status

Limit: 60/minute per client.

**200**

```json
{
  "available": true,
  "reason": null,
  "provider": "bedrock",
  "maxRequestLength": 1000,
  "examples": [
    { "id": "ai-tech-news", "request": "Merge tech news from Hacker News and arXiv AI, keep only items mentioning AI, remove duplicates, newest first, top 10." }
  ]
}
```

- `available` is `false` when no provider is configured or usable, or when the daily
  cap is reached.
- `reason` is one of:

  | Value | Meaning |
  |---|---|
  | `null` | The medium is available. |
  | `"not_configured"` | No provider is configured or usable. |
  | `"resting"` | The daily cap is reached. |
  | `"unreachable"` | A provider call failed within the last 5 minutes. |

- `examples` is always present, with 3–5 entries. Their text is what the chips show.
- The response never contains model ids, regions, or credential hints beyond
  `provider`.

## POST /api/medium/summon

Limit: 5/minute per client (the `SUMMON_LIMIT` rule).

**Request**

```json
{ "request": "space news from NASA, newest first, top 5", "exampleId": null }
```

| Field | Rules |
|---|---|
| `request` | Required string; 1–1,000 characters after trimming. |
| `exampleId` | Optional string. |

Unknown fields are rejected with `422 invalid_request`.

**200: pipe**

```json
{
  "outcome": "pipe",
  "pipe": { "schemaVersion": 1, "id": "nasa-space-news", "name": "…", "description": "…", "nodes": [], "edges": [] },
  "name": "NASA Space News",
  "description": "The five newest stories from NASA's breaking-news feed.",
  "sources": [ { "nodeId": "nasa", "origin": "catalog" } ],
  "leftOut": [],
  "attempts": 1,
  "savedAnswer": false
}
```

The `pipe` is guaranteed to pass `POST /api/pipes/validate` with `valid: true`. Every
source URL is either in `request` or in the catalog (FR-011, FR-013).

**200: declined**

```json
{ "outcome": "declined", "reason": "The spirits only speak in pipes. Describe the feeds you want and what to do with them.", "attempts": 1 }
```

**200: failed**

```json
{ "outcome": "failed", "kind": "checks_failed", "message": "The spirits could not agree on a pipe. Try naming the feeds and steps more plainly.", "attempts": 2 }
```

**Errors**

| Status | `error.code` | When | Extra fields |
|---|---|---|---|
| 422 | `invalid_request` | The body is not of the expected shape, or the length is out of range. | — |
| 429 | `rate_limited` | The per-visitor limit was hit. The provider is not contacted. | `retryAfterSeconds`, plus a `Retry-After` header |
| 503 | `medium_unavailable` | No usable provider, the cap is reached, or the provider failed recently, and the request is not an unchanged example. | `reason: "not_configured" \| "resting" \| "unreachable"` |
| 504 | `medium_timeout` | The 30 s deadline passed. | — |
| 502 | `medium_error` | The provider failed, refused, or was unreachable. | — |

**Rules**:

- Each `message` is plain English in the haunted tone. Messages never contain provider
  error text, the AI's answer, or the request.
- A saved-answer response (`savedAnswer: true`) is returned only when `exampleId`
  matches and the trimmed `request` equals that example's text, **and** one of these
  holds:
  - the provider is unusable;
  - the cap is reached;
  - the provider failed recently;
  - the live call for this request ended in a timeout or provider error.
- At most two provider calls are made per request.
