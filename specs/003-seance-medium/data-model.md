# Data Model: Séance Medium

The entities from [spec.md](spec.md), described as the API and web will hold them.
Nothing is stored in a database. "File" means a JSON file in the repo, loaded and
checked at startup.

## Séance Request

The text a user typed, plus an optional example id.

| Field | Type | Rules |
|---|---|---|
| `request` | string | Trimmed length 1–1,000 (FR-002, FR-003); otherwise a 422 `invalid_request`. |
| `exampleId` | string, optional | Must match an example id; an unknown id is ignored, not an error. |

It is never logged or stored (FR-027).

## Feed Catalog Entry (file: `medium/data/catalog.json`)

| Field | Type | Rules |
|---|---|---|
| `url` | string | `https://` only; unique across the catalog; used verbatim in pipes. |
| `kind` | `"feed" \| "json" \| "csv"` | Maps to `source.feed` / `source.json` / `source.csv`. |
| `topic` | string, ≤ 200 | A short description the model reads ("NASA breaking news"). |
| `terms` | string, ≤ 200 | A license or terms note (constitution: use data within its terms). |

Startup check: 15–30 entries and all rules above. If the check fails, the server
refuses to start.

## Saved Answer (file: `medium/data/seance-examples.json`)

| Field | Type | Rules |
|---|---|---|
| `id` | slug | Unique. |
| `request` | string | The example request text shown on the chip; 1–1,000 characters. |
| `answer` | Medium Answer (pipe kind) | Must pass the Medium Checks against its own `request`. |

There are 3–5 entries. The list is shown in the prompt box (FR-004) and used as the
fallback (FR-022a).

## Medium Answer (the envelope the model returns)

A flat object `{kind, pipe, leftOut, reason}` with two meanings (the fields that do not belong
to `kind` are ignored):

- **Pipe:** `{ kind: "pipe", pipe: Pipe Document, leftOut: string[] }`
  - `leftOut` holds at most 5 notes of at most 200 characters each, about parts of the
    request that were dropped.
- **Decline:** `{ kind: "decline", reason: string }`
  - `reason` is 1–300 characters.

Anything else is unreadable and counts as a failed check, with code
`unreadable_answer`.

## Check Problem

This is the existing `engine.validate.ValidationIssue`
(`{code, message, nodeId?, edge?, path?}`), plus the medium-only codes below.

| Code | Meaning |
|---|---|
| `unreadable_answer` | The answer was not valid JSON or did not match either envelope shape. |
| `unknown_address` | A source URL is in neither the request nor the catalog (`nodeId`, `path: "config.url"`). |
| `missing_description` | The pipe's `name` or `description` is empty after trimming (FR-014; `path: "name"` or `"description"`). |

Problems are sent back to the model on retry. They are **not** sent to the browser.

## Summon Attempt (in memory only)

| Field | Type |
|---|---|
| `number` | 1 or 2 |
| `assistant_content` | the provider's raw content blocks, kept only for the retry turn |
| `problems` | `list[Check Problem]` |

## Summon Outcome

The API returns one of three shapes, each with HTTP 200:

| `outcome` | Fields |
|---|---|
| `pipe` | `pipe`, `name`, `description`, `sources: [{nodeId, origin: "request" \| "catalog"}]`, `leftOut: string[]`, `attempts: 1 \| 2`, `savedAnswer: boolean` |
| `declined` | `reason`, `attempts: 1 \| 2` |
| `failed` | `kind: "checks_failed"`, `message`, `attempts: 2` |

Transport-level failures are HTTP errors; see
[contracts/medium-api.md](contracts/medium-api.md):

| Status | Code |
|---|---|
| 429 | `rate_limited` |
| 503 | `medium_unavailable` |
| 504 | `medium_timeout` |
| 502 | `medium_error` |

**Telemetry record**, one log line per summon:

- Fields logged: `outcome`, `attempts`, `duration_ms`, `provider`, `model`,
  `saved_answer`, `failure_kind`.
- Never logged: the request text, the answer, or credentials.

## AI Provider

```text
MediumProvider (Protocol)
  name: str
  available() -> bool                  # configured and constructed without error
  complete(turns, *, timeout_s) -> ProviderReply
       # ProviderReply = {content, text, stop_reason}
       # raises ProviderError(kind: "timeout" | "unavailable" | "refused" | "error")
```

The status `reason` is worked out by the service, not by the provider. The first rule
that applies wins:

| Condition | `reason` |
|---|---|
| No provider, or `available()` is false | `"not_configured"` |
| The budget is exhausted | `"resting"` |
| `ProviderHealth` recorded a failure in the last 5 minutes | `"unreachable"` |

Implementations: `bedrock` (default), `anthropic`, `scripted`. The provider is chosen by
`PHANTOM_MEDIUM_PROVIDER`; `bedrock` is used when it is unset. Details are in
[contracts/provider.md](contracts/provider.md).

## Daily Budget

| Field | Type |
|---|---|
| `day` | UTC date |
| `used` | int |
| `cap` | int (default 300) |

`reserve()` returns false when `used >= cap`. On a new UTC day the counter resets.
Saved answers do not call it.

## Provider Health

| Field | Type |
|---|---|
| `last_failure` | UTC datetime or `None` |
| `window` | 5 minutes |

`record_failure()` is called when a provider call ends in `timeout`, `unavailable` or
`error`. `is_unreachable()` returns true while `now - last_failure < window`. It is in
memory, one per process, and uses an injected clock.

## Web: Summon Machine (`src/medium/machine.ts`)

A pure reducer.

```text
idle ──submit(request, exampleId?)──▶ summoning{summonId}
summoning ──cancel──▶ idle                      (late result for summonId ignored)
summoning ──result(pipe)──▶ confirming?         (only if selectHasWorkToLose)
                          └──▶ placed           (otherwise)
confirming ──confirm──▶ placed   ──decline──▶ idle (summoned pipe discarded)
summoning ──result(declined)──▶ declined{reason}
summoning ──result(failed) / error(kind)──▶ failed{kind, message, retryAt?}
placed | declined | failed ──edit prompt / submit──▶ idle / summoning
```

The **unavailable** status comes from the status query. It is not a machine state.
While the status is unavailable, Summon is enabled only when the prompt text equals an
example's text.

## Web: Catalog Marks (`src/medium/store.ts`)

`catalogNodes: ReadonlySet<string>` (node ids). This is set when a pipe is placed.

A node loses its mark when:
- its URL changes;
- it is deleted;
- the document is replaced (`replaceDocument`);
- an undo goes past the summon.

The marks are not saved in the draft.
