# Contract: HTTP API (engine slice)

- Base path: `/api`.
- All bodies are JSON (`application/json; charset=utf-8`).
- No authentication (Constitution V).
- Rate limits are per client IP (research R9). Over the limit → `429` with an
  `error` body.
- FastAPI serves the OpenAPI document at `/api/openapi.json` and the interactive docs
  at `/api/docs`. These docs are the demo surface for this slice.

## Endpoints

### `GET /api/pipes`
Lists the example pipes (this feature does not save user pipes).

`200` →
```json
{ "pipes": [ { "id": "graveyard-shift-ai-news", "name": "…", "description": "…",
               "example": true, "nodeCount": 8 } ] }
```
The list is sorted by `name`, and always contains exactly the 3 examples in this
feature.

### `GET /api/pipes/{id}`
`200` → the full Pipe document ([pipe-document.md](pipe-document.md)).
`404` → `{ "error": { "code": "not_found", "message": "No pipe named 'x' haunts this place." } }`

### `POST /api/pipes/validate`
Body: a Pipe document. The body is limited to 256 KB.

`200` → `{ "valid": true, "issues": [] }` or `{ "valid": false, "issues": [ValidationIssue…] }`

An invalid pipe returns `200`, because validation itself succeeded. `400` is returned
only when the body is not JSON.

### `POST /api/pipes/run`
Body is one of:
- `{ "pipe": <Pipe document> }`
- `{ "pipeId": "<example id>" }`

Exactly one of the two must be given.

`200` → RunResult:
```json
{
  "output": [ { "title": "…", "link": "…", "published": "2026-11-16T03:00:00Z",
                "summary": "…", "extra": { "magnitude": 4.2 } } ],
  "nodes": {
    "hn":    { "status": "error", "count": 0, "preview": [],
               "error": { "code": "http_status",
                          "message": "Source 'Hacker News' returned 503 Service Unavailable",
                          "hint": "The source may be down. Try again later or replace it." },
               "warnings": [], "truncated": false, "upstreamErrors": [], "durationMs": 212 },
    "merge": { "status": "success", "count": 37, "preview": [ "…≤5 items…" ],
               "warnings": [], "truncated": false, "upstreamErrors": ["hn"], "durationMs": 0 }
  },
  "durationMs": 1840,
  "startedAt": "2026-11-16T03:00:00Z"
}
```

Error responses:
- `422` → `{ "error": { "code": "invalid_pipe", "message": "…" }, "issues": [ValidationIssue…] }`.
  The pipe failed validation, and nothing was fetched (FR-003).
- `404`: `pipeId` is unknown.

A node failure **never** produces a non-200 response (FR-019).

## Error body (all non-2xx)

```json
{ "error": { "code": "string", "message": "plain-English, no internals" } }
```
Server logs hold the details, such as the exception and the upstream URL; responses
never include them (FR-020).

## Limits enforced at the boundary

| Limit | Value | On violation |
|-------|-------|--------------|
| Request body | 256 KB | `413` |
| Nodes / edges | 50 / 100 | `422` `schema` issue |
| Source nodes | 10 | `422` `too_many_sources` issue |
| Fetches in flight (all requests) | 20, extra ones wait and time out | per-node `timeout` error |
| Regex length | 500 chars | `422` `invalid_regex` |
| Run deadline | 30 s | nodes still running → `error/timeout`, response `200` |
| `POST /run` rate | 20/min/IP | `429` |
