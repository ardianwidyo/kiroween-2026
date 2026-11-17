# Contract: How the editor calls the engine API

The editor uses the API that feature 001 already defines
([../../001-pipe-engine/contracts/http-api.md](../../001-pipe-engine/contracts/http-api.md)).
This feature adds **no endpoint** and changes **no response**. This file pins down
the subset that the editor depends on, and how the editor reads each response.

The base path is `/api`, on the same origin (the Vite dev proxy, or the same container
in production). There are no credentials and no cookies.

## Calls

| Purpose | Call | When |
|---|---|---|
| List examples | `GET /api/pipes` | On app start (cached for the session) |
| Open example | `GET /api/pipes/{id}` | When the user picks an example, and on first visit with no draft |
| Run current pipe | `POST /api/pipes/run` with body `{ "pipe": <Pipe> }` | Run button, Ctrl/⌘+Enter, live preview scheduler |

The editor always runs **inline** (`{pipe}`), never `{pipeId}`. This way the result
matches exactly what is on the canvas, edits included. `POST /api/pipes/validate`
is **not** used on the hot path (research R5). Only the optional parity contract test
calls it.

## Response handling

Each response goes through a runtime guard before use (research R9).

| Status | Body check | Editor result |
|---|---|---|
| `200` (run) | `isRunResult`: `output` is an array; `nodes` is a record of `{status ∈ success/error/skipped, count: int ≥ 0, preview: array ≤ 5, truncated: bool, upstreamErrors: string[]}`; `error`, when present, has `{code, message, hint?}` | `phase=done`. The result is stored with its `previewRevision` |
| `200` (list/get) | `pipes[]` with `{id, name, description, example, nodeCount}`. The pipe document passes Ajv | Show it. If Ajv fails: "This example is cursed beyond repair" and no canvas change |
| `422` with `error.code = "invalid_pipe"` | `issues[]` of `{code, message, nodeId?, edge?, path?}` | `phase=rejected`. Issues become `EditorProblem{source:"service"}` |
| `422` with any other code | error body | `serviceError.kind="server"`: "The pipe could not be read" |
| `404` | error body | `kind="not_found"`: "That example has vanished", and the list is refreshed |
| `413` | any | `kind="too_large"`: "This pipe is too heavy to summon — remove some nodes" |
| `429` | any (there is **no** `Retry-After` header today) | `kind="rate_limited"`, `phase=cooldown` for 60 s, with a countdown. Live preview is paused, and manual Run is disabled until `retryAt` |
| `5xx` | any | `kind="server"`: "The spirits are restless — try again in a moment". Backoff applies |
| network error or timeout (35 s on the client) | — | `kind="network"`: "Can't reach the other side — check your connection". Backoff applies |
| any status with a body that fails its guard | — | `kind="bad_response"`, with the same message as `5xx` |

Rules:
- A response is applied **only if** `requestRevision === editorStore.previewRevision`
  when it arrives. Otherwise it is dropped without any state change (FR-019, SC-005).
- Any error from the service leaves the canvas unchanged (FR-025).
- Messages from the service (`error.message`, `issue.message`, `hint`) are shown as
  plain text and never interpreted.
- The client never retries `4xx` responses automatically. Automatic retries for
  network errors and `5xx` follow the backoff in research R8, and only while live
  preview is on.

## Request limits the editor respects up front

| Limit (service) | Editor behavior |
|---|---|
| 50 nodes / 100 edges | `addNode` / `addEdge` refuse with a message before sending anything |
| 10 sources | Flagged locally as `too_many_sources` |
| 256 KB body | Size of the serialized pipe checked before sending. Over the limit → `too_large` locally |
| 20 runs/min | Runs spaced at least 3 s apart (research R8) |
