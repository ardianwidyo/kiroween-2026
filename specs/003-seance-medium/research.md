# Research: Séance Medium

Phase 0 decisions for [plan.md](plan.md). Each entry gives the decision, the
rationale, and the alternatives considered.

## R1. How to call Claude on Amazon Bedrock

**Decision**: Use the official Anthropic Python SDK.

- Install `anthropic[bedrock]`.
- Use its **Bedrock Mantle client**. Confirmed in `anthropic` 2.10.0: `AsyncAnthropicBedrockMantle`
  (async, used by the provider) and `AnthropicBedrockMantle` (sync); the legacy
  `AnthropicBedrock` / `AsyncAnthropicBedrock` are the InvokeModel path and are not used.
- Use the same SDK's `AsyncAnthropic` for the first-party fallback provider.
- Region comes from `AWS_REGION`. Credentials come from the default AWS chain (task
  role on Cloud Run/App Runner, env vars locally).

**Rationale**:

- The Mantle client is the Messages-API endpoint on Bedrock. It exposes the same
  `messages.create` surface as the first-party SDK, so both real providers share one
  request builder and differ only in the client they construct.
- Structured outputs and prompt caching are supported on Bedrock for current models.
- The legacy `AnthropicBedrock` / InvokeModel path and boto3 `Converse` would need a
  second request and response mapping.

**Alternatives considered**:
- **boto3 Converse with forced tool use.** It needs a separate request shape. Forced
  `tool_choice` also returns 400 on the current Opus/Sonnet models.
- **LangChain.** A heavy dependency for one call.
- **Raw HTTP with SigV4.** Reimplements what the SDK already does.

## R2. Getting a pipe-shaped answer

**Decision**: Use **structured outputs** (`output_config.format`, type `json_schema`)
with a *generation schema* derived from `pipe.schema.json` at startup by
`medium/generation_schema.py`.

The answer is a flat **envelope** `{kind, pipe, leftOut, reason}`: `kind` is `"pipe"` or
`"decline"`, and the fields that do not belong to the kind are `null`, `[]` or `""`. A flat
object is safer for constrained decoding than a root-level `anyOf`.

The derivation is a pure, deterministic transform. It is unit-tested and pinned by a
snapshot test:

| Schema construct | Transform |
|---|---|
| `oneOf` | `anyOf` |
| `minLength`, `maxLength`, `minimum`, `maximum`, `minItems`, `maxItems`, `pattern`, `if`/`then` | removed |
| JSON source `extraPaths` (a free-form map, not expressible) | removed; the medium never sets it |
| `example` flag | removed |

Every constraint that is removed still applies, because the **engine's
`validate_pipe` on the full schema stays the only judge of validity** (FR-008). The
constraints also appear in the prompt as text, so the model knows them.

A setting `PHANTOM_MEDIUM_STRUCTURED=0` turns off constrained decoding, for a provider
or region that rejects the schema. The prompt then asks for the envelope as plain JSON
text, and the same parse and check path runs.

**Rationale**:
- Constrained decoding removes most of the "not even JSON" and "unknown node type"
  failures, so the single retry is spent on real semantic problems (loops, two outputs,
  unknown addresses).
- Deriving the schema keeps the shared schema the single contract (`tech.md`).

**Alternatives considered**:
- **Plain JSON in text.** Higher first-attempt failure rate; kept only as the fallback
  setting.
- **Strict tool use with a "submit_pipe" tool.** It has the same schema limits, and
  forced `tool_choice` is a 400 on Opus 5.5, so the model could reply in prose instead.
- **A hand-written simplified schema.** It would drift from the shared contract.

## R3. Model and effort

**Decision**:
- Default model: `anthropic.claude-opus-5-5` on Bedrock and `claude-opus-5-5` on the
  first-party API.
- Override with `PHANTOM_MEDIUM_MODEL`.
- `output_config.effort = "low"` by default (`PHANTOM_MEDIUM_EFFORT`).
- Leave `thinking` out: it can't be disabled on this model, and adaptive is the
  default.
- `max_tokens = 8000`, non-streaming.

**Rationale**:
- A pipe is small, at most 50 nodes and in practice under 2 KB of JSON.
- Opus 5.5 is the current default model.
- `low` effort keeps one call well inside the 30 s budget, so two attempts fit
  (SC-001 < 20 s).
- The model ID is configuration. A Bedrock account without Opus 5.5 access can switch
  without code changes.

**Alternatives considered**:
- **Sonnet 5.5 or Haiku 5.5** for lower cost. Not chosen by default; available
  through config if the daily-cap cost needs it.
- **Higher effort.** Measure it against the reference-request eval (SC-002) before
  raising it.

## R4. Retry with validation errors

**Decision**: The second attempt is a multi-turn continuation:

1. The original user turn.
2. The **full assistant content from attempt 1**, unchanged. This keeps thinking
   blocks valid under preserved thinking.
3. A user turn listing each problem as `- [code] message (node: id, path: …)`, then
   "Return a corrected answer."

There are at most 2 provider calls. SDK `max_retries=0`: transport errors are *not*
retried by the SDK, and a provider error on attempt 1 ends the summon with
`medium_error`. It does not use up the semantic retry.

**Rationale**:
- Showing the model its own answer plus precise problems is the most reliable way to
  get a fix.
- Turning off SDK retries makes the "≤2 calls" property (SC-003) true by
  construction.

**Alternatives considered**:
- **Re-asking from scratch with errors appended to the system prompt.** It loses the
  model's earlier answer and breaks the cache prefix.
- **Spending the retry on transport errors.** That mixes two failure kinds and makes
  the outcome logs ambiguous.

## R5. Prompt design and caching

**Decision**: The system prompt is a single stable text block with
`cache_control: ephemeral`. It is built at startup from:

1. Role and output rules: one complete pipe; a left-to-right DAG; exactly one output;
   ids are slugs; decline when the request is not a pipe.
2. A **node catalog digest** generated from `pipe.schema.json`: each node type, its
   description, its config fields with enums, ranges and patterns, and the input-count
   rules from the engine (`validate.py`).
3. The **vetted feed catalog** (address, kind, topic).
4. The address rule: use addresses written in the request unchanged; otherwise only
   catalog addresses; otherwise decline and ask for a feed address.
5. Two worked examples, taken from the saved answers.

The user turn is just the request, wrapped in `<request>…</request>` and labelled as
untrusted data.

**Rationale**:
- The stable prefix caches well, which lowers both latency and cost.
- Generating the digest from the schema keeps FR-007 true when the format changes.
- Wrapping the request plus checking every answer covers prompt-injection attempts
  (spec edge case).

**Alternatives considered**:
- **Sending the raw JSON Schema.** It is verbose and harder for the model to apply
  than a digest.
- **Few-shot examples per request.** They make the prompt longer than needed.

## R6. Address allowlist (FR-013, FR-013a)

**Decision**:

- **Extracting URLs from the request.** Use a conservative regex for
  `https?://[^\s<>"']+`, with trailing `.,;:!?)]}` stripped.
- **The check.** For every `source.*` node, the URL must be **exactly equal** to an
  extracted request URL or to a catalog URL. If not, the check reports a problem with
  code `unknown_address` on that node (`path: config.url`). Like any other problem, it
  triggers the retry.
- **Marking sources.** Sources whose URL came from the catalog and not from the request
  are returned in `sources[]` with `origin: "catalog"`.
- **The catalog file.** `apps/api/medium/data/catalog.json` holds 15–30 entries of
  `{url, kind, topic, terms}`. It is checked at startup: unique URLs, `https`, a kind
  matching the source node type, and a non-empty terms note. A CI-only `@live` test
  fetches every entry before the demo.

**Rationale**:
- Exact matching is simple to test with properties and can't be fooled by look-alike
  hosts.
- The engine's SSRF guard still applies at run time.

**Alternatives considered**:
- **Host-level allowlisting.** Too loose: any path on a catalog host would pass.
- **Fetching to verify at summon time.** Adds latency and is out of scope (spec
  Assumptions).

## R7. Rate limits and daily cap

**Decision**:
- `SUMMON_LIMIT = "5/minute"` per client address through the existing slowapi
  `limiter`. The 429 response carries a `Retry-After` header and `retryAfterSeconds`
  in the body.
- **Daily cap.** `medium/budget.py` is an in-process counter keyed by UTC date. The
  default is 300 (`PHANTOM_MEDIUM_DAILY_CAP`). The service reserves one unit **before**
  calling the provider and does not refund it. A summon served from a saved answer
  does not count.
- **When the cap is reached,** the status becomes
  `available: false, reason: "resting"`, so typed requests show unavailable and the
  example chips still work.
- `GET /api/medium/status` is limited to 60/minute.

**Rationale**:
- Cloud Run runs a single small container for the demo, so a process counter bounds
  spend well enough.
- A restart resets the counter. That is accepted, and documented in the quickstart.

**Alternatives considered**:
- **A shared counter in Redis or Postgres.** New infrastructure (constitution V).
- **Provider-side quotas only.** They fail late and with a provider error, not a
  friendly "resting" state.

## R8. Deadline and cancel

**Decision**:
- **Server.** `asyncio.timeout(30)` wraps the whole `summon()`, and each provider call
  gets an SDK `timeout` equal to the remaining budget. Expiry returns `504
  medium_timeout`.
- **Client.** Abort after 35 s (it reuses the run client's timeout pattern), or when
  the user presses Cancel. The summon machine tags each summon with a `summonId`.
  Results for a cancelled or old id are dropped (FR-005).
- The server is not told about a cancel, so the call may finish and be logged, and it
  still counts toward the cap.

**Rationale**: Latest-wins on the client is the same pattern feature 002 used for runs
(`runner.latest-wins` property).

**Alternatives considered**: Server-side cancel on client disconnect is unreliable
behind proxies and adds complexity for no visible gain.

## R9. Saved answers and example requests (FR-004, FR-022a)

**Decision**:
- `apps/api/medium/data/seance-examples.json` holds 3–5 entries of
  `{id, request, answer}`, where `answer` is a full envelope.
- **Check at startup.** Each answer must pass `medium.checks` (schema + engine rules +
  address rule against its own request). If any fails, the server refuses to start,
  like the examples loader does today. A pytest test does the same check in CI, so a
  schema change that breaks a saved answer fails the build.
- **Which path a summon takes:**
  - `POST /summon` carries `{request, exampleId?}`.
  - If no provider is usable **and** `exampleId` is set **and** `request` still
    equals that example's text exactly (after trimming), the saved answer is returned
    with `savedAnswer: true`.
  - Otherwise, an unusable provider gives `503 medium_unavailable`.
  - **Outage during the demo.** If the live provider call ends in `timeout`,
    `unavailable` or `error`, and the request is an unchanged example, the saved
    answer is returned with `savedAnswer: true`. A typed request still gets
    `504 medium_timeout` or `502 medium_error`.
  - After such a failure, `medium/health.py` (`ProviderHealth`, injected clock) records
    the time. For the next 5 minutes, `GET /status` reports
    `available: false, reason: "unreachable"`, and typed requests are not sent to the
    provider, so they get `503 medium_unavailable`.
  - When the provider *is* usable, example requests go to the live medium, so the demo
    shows real summoning.

**Rationale**:
- The examples are the most likely demo path, so they must never fail on camera.
- Exact text matching keeps "edited example" honest: an edited example is a typed
  request.

**Alternatives considered**:
- **Always serving saved answers for examples.** Hides whether the medium really works.
- **Caching recent live answers.** It would store request text, which FR-027 forbids.

## R10. Undo, materialize, and auto-run on the web

**Decision**:
- Add a `summonDocument(doc)` action to `editor/store.ts`. It sets
  `{pipe, layout: {}}`, `lastOrigin: 'seance'` and `materializeToken + 1`, and bumps
  `revision` / `previewRevision`. It does **not** call `temporal.clear()`.
- zundo's `partialize({pipe, layout})` records the prior document as one past state,
  so a single undo restores it (FR-019).
- `dirtySinceLoad` becomes `true`, so a later replace still asks before overwriting.
- Dagre auto-layout runs because the layout is empty (002 FR-004).
- **The single run after a summon (FR-017):**
  - with live preview on, the existing scheduler runs on the `previewRevision` bump;
  - with live preview off, `useSummon` calls the run once directly.
- **Catalog badges.** Kept in `medium/store.ts` as `catalogNodes: Set<nodeId>`.
  Changing a node's URL or deleting the node removes its mark, and any
  `replaceDocument` clears them all. They are not saved in the draft. They mean
  something only right after a summon.

**Rationale**:
- Feature 002 already reserved the `'seance'` origin and `materializeToken`, and
  PipeCanvas already plays the fade-in and respects reduced motion.
- A separate action leaves `replaceDocument`'s semantics untouched for examples,
  imports and drafts.

**Alternatives considered**:
- **A flag on `replaceDocument` that skips clearing history.** Easy to misuse.
- **Storing marks in the pipe.** The schema forbids extra properties.
