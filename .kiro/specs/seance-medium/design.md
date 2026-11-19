# Design: Séance Medium

Mirrors `specs/003-seance-medium/{plan,research,data-model}.md` and `contracts/`. Those
files hold the full detail. This is the summary Kiro works from.

## Architecture

A new `apps/api/medium/` package, a router in `apps/api/server/routes_medium.py`, and a
new `apps/web/src/medium/` folder. The pipe schema, `engine.validate`, the editor store and
the run scheduler are reused.

- **Service (`medium/service.py`).** `summon(request, example_id)` runs a two-attempt
  loop: build turns → provider → parse envelope → check → on failure, retry once with the
  problems → outcome. A 30 s `asyncio.timeout` wraps the whole summon.
- **Checks (`medium/checks.py`).** `engine.validate.validate_pipe` on the full schema, plus
  the address check (exact match against request URLs ∪ catalog URLs) and
  `missing_description`.
- **Providers (`medium/providers/`).** A `MediumProvider` Protocol with `bedrock`
  (default, Bedrock Mantle client), `anthropic` (first-party) and `scripted` (tests).
  SDK retries are off (`max_retries=0`).
- **Generation schema (`medium/generation_schema.py`).** A pure transform of
  `pipe.schema.json` into a structured-output schema, wrapped in an answer envelope.
  `oneOf` becomes `anyOf`; unsupported keywords and the free-form `extraPaths` map are
  removed. The engine validator stays the only judge.
- **Prompt (`medium/prompt.py`).** One stable system block (rules, node digest generated
  from the schema, catalog, two worked examples), cached. The request is wrapped in
  `<request>…</request>`.
- **Data.** `medium/data/catalog.json` (15–30 vetted feeds) and
  `medium/data/seance-examples.json` (3–5 example requests with saved answers). Both are
  checked at startup; a bad file stops the server.
- **Limits.** `5/minute` per visitor (slowapi); an in-memory daily cap (default 300);
  `ProviderHealth` marks the medium `unreachable` for 5 minutes after a provider failure.
- **Web.** `SeanceBox` component, `machine.ts` (pure summon reducer), `client.ts`,
  `useSummon.ts`, a `summonDocument` store action that keeps undo history, and catalog
  badges on `PipeNode`.

## Key decisions

- **Structured outputs from a derived schema.** The shared schema stays the single
  contract; the derived one is generated and snapshot-tested.
- **One semantic retry.** The retry goes to the model with its own answer and the precise
  problems. Provider errors are never retried.
- **Catalog-only addresses.** An address must appear in the request or the catalog;
  otherwise the answer fails and is retried.
- **Saved answers as the safety net.** An unchanged example request is served from its
  saved answer whenever the provider is unusable, the cap is reached, or the live call
  fails. Saved answers pass the same checks and do not count toward the cap.
- **Replace-only.** Every summon builds a new pipe from the request alone.
- **Undoable summon.** `summonDocument` does not clear zundo history; one undo restores
  the previous document. It reuses the `'seance'` origin and `materializeToken`.

## Data model (summary)

Séance Request `{request 1–1,000, exampleId?}`; Feed Catalog Entry `{url, kind, topic,
terms}`; Saved Answer `{id, request, answer}`; Medium Answer envelope (`pipe` with
`leftOut[]`, or `decline` with `reason`); Check Problem (engine `ValidationIssue` plus
`unreadable_answer`, `unknown_address`, `missing_description`); Summon Outcome (`pipe` |
`declined` | `failed`); Daily Budget; Provider Health. Web: summon machine states
(`idle`, `summoning`, `confirming`, `placed`, `declined`, `failed`) and `catalogNodes`.

## Interfaces

- `GET /api/medium/status` → `{available, reason, provider, maxRequestLength, examples}`
- `POST /api/medium/summon` `{request, exampleId?}` → 200 `pipe` | `declined` | `failed`;
  errors 422, 429 (with `retryAfterSeconds`), 503, 504, 502.
- `MediumProvider.complete(turns, *, timeout_s) -> ProviderReply`, raising
  `ProviderError(kind)`.
- `summonDocument({pipe})` on the editor store; `SeanceBox` test ids `seance-*`.

## Error handling

Every failure is a plain-English message with a recovery action. Responses and logs never
contain provider error text, the AI's answer, the request text or credentials. A late
answer for a cancelled or old `summonId` is dropped. A pipe that fails local checks in the
browser is dropped with a "cursed" toast.

## Correctness Properties (property-based tests)

Hypothesis (API) and fast-check (web):

- **P1** A summon makes at most 2 provider calls, for any script of answers and errors.
- **P2** Every `pipe` outcome passes `validate_pipe`, the address check and the
  description check.
- **P3** The address check accepts a source URL if and only if it is in
  `extract_urls(request) ∪ catalog`.
- **P4** `derive_generation_schema` is deterministic and contains no unsupported keyword.
- **P5** Every saved answer passes the checks against its own request.
- **P6** A cancelled or stale summon never changes the canvas (any interleaving of submit,
  cancel, result, confirm, decline).
- **P7** After `summonDocument`, one `undo()` restores the previous `{pipe, layout}`
  deep-equal, and `redo()` re-applies the summon.
- **P8** A saved answer is served only for an unchanged example request, and never counts
  toward the daily cap.

## Testing

pytest for unit, contract and integration tests with the scripted provider; Hypothesis
for P1–P5 and P8; Vitest + Testing Library and fast-check for the web (P6, P7);
Playwright with `/api/medium/*` mocked plus axe; opt-in `-m live` tests for the
reference-request eval (SC-001, SC-002, SC-004) and catalog reachability. No test calls a
real AI service except the live suite.
