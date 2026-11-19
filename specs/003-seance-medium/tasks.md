---

description: "Task list for the Séance Medium (plain-English pipe summoning)"
---

# Tasks: Séance Medium (Plain-English Pipe Summoning)

**Input**: Design documents from `/specs/003-seance-medium/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED.
- Constitution III requires property-based tests: Hypothesis for the API, fast-check
  for the web.
- The project rules require TDD, E2E tests for critical flows, and ≥ 80% coverage.
- In every phase, test tasks come first and MUST fail before the implementation
  starts.
- No test may call a real AI service. Use the `scripted` provider (API) or mocked
  `/api/medium/*` routes (web). Real calls happen only in the opt-in `-m live` suite.

**Organization**: Tasks are grouped by user story (US1–US5 from spec.md), so each
story can be implemented and tested on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1–US5)
- All paths are relative to the repository root

## Path Conventions

- API: `apps/api/medium/` (new package), `apps/api/server/` (routes, limits,
  lifespan), `apps/api/tests/{unit/medium,property,contract,integration,live}/`
- Web: `apps/web/src/medium/` (new), plus edits to `apps/web/src/editor/store.ts`,
  `apps/web/src/components/`, and `apps/web/tests/{property,e2e}/`
- Shared schema (read-only): `packages/pipe-schema/pipe.schema.json`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: The Kiro mirror, dependencies, package skeletons, and test fixtures.

- [x] T001 Create branch `003-seance-medium` from `main` before anything else (the feature folder already exists; `git checkout -b 003-seance-medium`)
- [x] T002 Mirror this feature to `.kiro/specs/seance-medium/` **before any implementation** (Constitution II; `.kiro/steering/spec-workflow.md`):
  - `requirements.md` in EARS format from spec.md (FR-001–FR-030 including FR-013a, FR-014a, FR-022a; SC-001–SC-008)
  - `design.md` from plan.md, research.md (R1–R10), data-model.md and contracts/, with a Correctness Properties section: "≤ 2 provider calls per summon", "every `pipe` outcome passes `validate_pipe` and the address check", "the address check accepts exactly the request URLs ∪ the catalog URLs", "a cancelled or stale summon never changes the canvas", "one undo after a summon restores the previous document"
  - `tasks.md` listing these tasks with requirement IDs
- [x] T003 Add `anthropic[bedrock]` to `[project].dependencies` in `apps/api/pyproject.toml`. Add `"medium"` to `[tool.hatch.build.targets.wheel].packages`. Run `uv lock` and commit `uv.lock`. Then check the installed SDK for the exact Bedrock Mantle client class names (sync and async) and write them into `specs/003-seance-medium/research.md` R1 (do not guess them)
- [x] T004 [P] Create the package skeleton with module docstrings only: `apps/api/medium/__init__.py`, `apps/api/medium/providers/__init__.py`, `apps/api/medium/data/`, `apps/api/tests/unit/medium/__init__.py`, `apps/api/tests/live/__init__.py`
- [x] T005 [P] Register a `live` pytest marker, deselected by default (`addopts = "-m 'not live'"`), in `apps/api/pyproject.toml` `[tool.pytest.ini_options]`. Extend mypy strict to `medium/`
- [x] T006 [P] Create the API test fixtures in `apps/api/tests/fixtures/medium/`:
  - `valid_answer.json`: a pipe envelope using only catalog URLs
  - `invalid_cycle.json`: a pipe envelope with a loop
  - `invalid_two_outputs.json`
  - `unknown_address.json`
  - `decline.json`
  - `not_json.txt`: prose
  - `truncated.txt`: cut-off JSON
- [x] T007 [P] Create the web skeleton `apps/web/src/medium/` (empty `client.ts`, `guards.ts`, `machine.ts`, `store.ts`, `useSummon.ts` exporting nothing yet). Add the mock fixtures in `apps/web/tests/fixtures/medium/`: `status-available.json`, `status-unavailable.json`, `summon-pipe.json`, `summon-saved.json`, `summon-declined.json`, `summon-failed.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Pure building blocks that every story uses: catalog, saved answers,
envelope parsing, address and pipe checks, the generation schema, the prompt, the
provider protocol, and the scripted provider.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Tests for Foundational (write first, MUST fail)

- [x] T008 [P] Unit tests for the catalog loader in `apps/api/tests/unit/medium/test_catalog.py`. Valid file loads. Each of these is rejected: a non-`https://` url, a duplicate url, a `kind` not in `"feed" | "json" | "csv"`, a `topic` or `terms` over 200 characters or empty, fewer than 15 or more than 30 entries
- [x] T009 [P] Unit tests for the envelope parser in `apps/api/tests/unit/medium/test_envelope.py`. Pipe envelope parses. Decline envelope parses (`reason` must be 1–300 characters). `leftOut` is limited to "at most 5 notes of at most 200 characters". Prose, truncated JSON, an unknown `kind`, and extra keys each give exactly one `unreadable_answer` problem. The parser never raises
- [x] T010 [P] Unit tests for addresses in `apps/api/tests/unit/medium/test_addresses.py`. URL extraction uses `https?://[^\s<>"']+` and strips trailing `.,;:!?)]}`. The check reports `unknown_address` with `nodeId` and `path: "config.url"` for a source URL that is in neither the request nor the catalog. It is exact-match only (a catalog host with another path is rejected). `sources[]` origin is `"request"` when the URL is in the request and `"catalog"` otherwise
- [x] T011 [P] Unit tests for the combined checks in `apps/api/tests/unit/medium/test_checks.py`. `check_answer(answer_text, request, catalog)` returns the engine `validate_pipe` issues plus the address issues in one list. A valid answer gives `[]`. The cycle, two-outputs and unknown-address fixtures each give the expected codes. A pipe whose `name` or `description` is empty after trimming gives `missing_description` (FR-014)
- [x] T012 [P] Unit and snapshot tests for the generation schema in `apps/api/tests/unit/medium/test_generation_schema.py`:
  - it contains no `oneOf`, `if`, `pattern`, `minLength`, `maxLength`, `minimum`, `maximum`, `minItems` or `maxItems`
  - every object has `additionalProperties: false` and `required`
  - the JSON source `extraPaths` property and the `example` property are removed
  - the envelope is flat, with `kind` limited to `pipe` and `decline`
  - the output is deterministic (same input, same bytes)
  - it matches the snapshot `apps/api/tests/unit/medium/__snapshots__/generation_schema.json`
- [x] T013 [P] Unit tests for the prompt in `apps/api/tests/unit/medium/test_prompt.py`:
  - the system text is byte-identical across calls, with no timestamps
  - it lists every node type from `NODE_DEFS` and every catalog URL
  - it states the address rule and the decline rule
  - the user turn wraps the request in `<request>…</request>`
  - the retry turn renders each problem as `- [code] message (node: id, path: …)` and ends with "Return a corrected answer as the same JSON envelope."
- [x] T014 [P] Unit tests for the scripted provider in `apps/api/tests/unit/medium/test_scripted_provider.py`. It replays a script of fixtures in order. It records every `turns` it received. It raises `ProviderError(kind)` for scripted `timeout` / `error` / `refused` / `unavailable` steps. It fails the test if called more times than scripted
- [x] T015 [P] Unit tests for the saved answers in `apps/api/tests/unit/medium/test_saved.py`:
  - every entry in `apps/api/medium/data/seance-examples.json` passes `check_answer` against its own `request`
  - ids are unique slugs
  - there are 3–5 entries
  - `request` is 1–1,000 characters
- [x] T016 [P] Unit tests for the budget in `apps/api/tests/unit/medium/test_budget.py`. `reserve()` is true until `used >= cap`. The counter resets on a new UTC date (injected clock). The cap defaults to 300 and comes from `PHANTOM_MEDIUM_DAILY_CAP`
- [x] T017 [P] Unit tests for provider health in `apps/api/tests/unit/medium/test_health.py`. `is_unreachable()` is false initially, true for 5 minutes after `record_failure()` (injected clock), and false again after the window
- [x] T018 [P] Unit tests for the provider factory in `apps/api/tests/unit/medium/test_provider_factory.py`:
  - `PHANTOM_MEDIUM_PROVIDER` unset → `bedrock`
  - `anthropic` / `scripted` each select their provider
  - `off` → `None`
  - an unknown value raises a clear startup error naming the allowed values

### Implementation for Foundational

- [x] T019 Write `apps/api/medium/data/catalog.json` with 15–30 vetted open feeds of shape `{url, kind, topic, terms}`, covering tech, science, space, open data and news. Include every feed URL the saved answers and the demo request use. Only include feeds whose terms allow this use (constitution: hackathon constraints)
- [x] T020 Implement `apps/api/medium/catalog.py`: a frozen `CatalogEntry` dataclass, `load_catalog(path) -> tuple[CatalogEntry, ...]` with the T008 rules, and `CatalogLoadError`. Makes T008 pass
- [x] T021 [P] Implement `apps/api/medium/envelope.py`: frozen `PipeAnswer(pipe, leftOut)` and `DeclineAnswer(reason)`, plus `parse_answer(text) -> PipeAnswer | DeclineAnswer | ValidationIssue`. Pure; never raises. Makes T009 pass
- [x] T022 [P] Implement `apps/api/medium/addresses.py`: `extract_urls(request) -> frozenset[str]`, `check_addresses(pipe, request_urls, catalog_urls) -> list[ValidationIssue]`, and `source_origins(pipe, request_urls) -> list[dict]`. Makes T010 pass
- [x] T023 Implement `apps/api/medium/checks.py`: `check_answer(text, request, catalog) -> CheckResult` (the parsed answer, or the problem list). It reuses `engine.validate.validate_pipe` and `ValidationIssue`. When the schema checks pass, it runs `check_addresses` and the `missing_description` check (`path: "name"` or `"description"`). Makes T011 pass (depends on T021, T022)
- [x] T024 [P] Implement `apps/api/medium/generation_schema.py`: `derive_generation_schema(schema) -> dict`, a pure transform per contracts/provider.md "Generation schema derivation" steps 1–5. Write the snapshot. Makes T012 pass
- [x] T025 Write `apps/api/medium/data/seance-examples.json` with 3–5 entries `{id, request, answer}`. One of them is the demo request ("Merge tech news … top 10") with an `answer` whose pipe matches the demo story (sources → merge → filter → dedupe → sort → limit → output)
- [x] T026 Implement `apps/api/medium/saved.py`: `SavedAnswer` dataclass, `load_saved_answers(path, catalog)` (fail fast with `SavedAnswerLoadError` on any check problem), and `match_saved(saved, request, example_id)`, which matches only on an exact trimmed match. Makes T015 pass (depends on T023, T025)
- [x] T027 Implement `apps/api/medium/prompt.py` per research R5 and contracts/provider.md:
  - `build_system(schema, catalog, saved) -> str`: role/rules, a node digest generated from the schema, the catalog, the address and decline rules, and two worked examples from the saved answers
  - `first_turns(request)`
  - `retry_turns(first, reply, problems)`, which echoes `reply.content` unchanged
  Makes T013 pass
- [x] T028 Implement `apps/api/medium/providers/__init__.py`:
  - the `MediumProvider` Protocol, `Turn`, the frozen `ProviderReply(content, text, stop_reason)`, and `ProviderError(kind: "timeout" | "unavailable" | "refused" | "error")`
  - `build_provider(env) -> MediumProvider | None`, which reads `PHANTOM_MEDIUM_PROVIDER` (`bedrock` default, `anthropic`, `scripted`, `off`). Makes T018 pass
- [x] T029 Implement `apps/api/medium/providers/scripted.py` (`ScriptedProvider(script)`, which also reads `PHANTOM_MEDIUM_SCRIPT` such as `invalid,valid`). Makes T014 pass (depends on T028)
- [x] T030 [P] Implement `apps/api/medium/budget.py`: `DailyBudget(cap, clock)` with `reserve() -> bool` and `exhausted() -> bool`, in memory, keyed by UTC date. Makes T016 pass
- [x] T031 [P] Implement `apps/api/medium/health.py`: `ProviderHealth(clock, window=timedelta(minutes=5))` with `record_failure()` and `is_unreachable()`. Makes T017 pass

**Checkpoint**: All foundation unit tests are green; `uv run mypy medium` is clean.

---

## Phase 3: User Story 1 - Summon a pipe from a plain-English request (Priority: P1) 🎯 MVP

**Goal**: Type a request and press Summon. A checked pipe fades onto the canvas and
runs with previews.

**Independent Test**: With the scripted provider returning `valid_answer.json`, type the
demo request and press Summon. A pipe with sources, merge, filter, dedupe, sort, limit
and output appears, passes the editor checks, and runs with previews on every node,
without manual edits.

### Tests for User Story 1 (write first, MUST fail)

- [x] T032 [P] [US1] Service tests in `apps/api/tests/unit/medium/test_service.py` (scripted provider):
  - a valid first answer gives `outcome: "pipe"`, `attempts: 1`, `savedAnswer: false`, and `name` / `description` copied from the pipe
  - `sources[]` origins are correct
  - `leftOut` is passed through
  - request URLs are kept unchanged
  - exactly 1 provider call is made
  - the telemetry record has `outcome`, `attempts`, `duration_ms`, `provider`, `model`, `saved_answer` and `failure_kind`, and contains no request text (FR-027)
- [x] T033 [P] [US1] Contract test in `apps/api/tests/contract/test_summon_shape.py`. The `POST /api/medium/summon` 200 `pipe` body matches contracts/medium-api.md exactly (keys and types). The returned `pipe` passes `POST /api/pipes/validate` with `valid: true`
- [x] T034 [P] [US1] Integration tests in `apps/api/tests/integration/test_api_medium.py` (US1 part):
  - a happy-path summon via `TestClient`
  - the request body must be `request` of "1–1,000 characters after trimming", otherwise `422 invalid_request`
  - unknown body fields give `422`
  - an over-length request gives `422`
- [x] T035 [P] [US1] Web unit tests for `apps/web/src/medium/guards.test.ts` (accept and reject each summon/status shape) and `apps/web/src/medium/client.test.ts`. `summon()` maps 200 outcomes to values and 429 / 503 / 504 / 502 / offline to `ServiceError` kinds with `retryAt` from `retryAfterSeconds`. It aborts on its signal and after 35 s
- [x] T036 [P] [US1] Web unit tests for `apps/web/src/medium/machine.test.ts`. They cover the transitions in data-model.md "Web: Summon Machine": idle→summoning→placed, summoning→declined, summoning→failed, and that a result whose `summonId` is not current is ignored
- [x] T037 [P] [US1] Store tests in `apps/web/src/editor/store.test.ts` (extend). `summonDocument` sets `lastOrigin: 'seance'`, increments `materializeToken`, `revision` and `previewRevision`, sets `layout: {}` and `dirtySinceLoad: true`, and does **not** clear temporal history
- [x] T038 [P] [US1] Component tests in `apps/web/src/components/SeanceBox.test.tsx`:
  - Summon is disabled for an empty or whitespace-only prompt (FR-002)
  - Ctrl/Cmd+Enter submits
  - while summoning, the input and Summon are disabled, `seance-status` shows "Summoning…", and the canvas stays rendered
  - after success, `seance-caption` shows the name and description as plain text (FR-028)
  - `seance-counter` is absent below 800 characters, and at 800+ it reads "N characters left" with `aria-live="polite"` (FR-003)
- [x] T039 [P] [US1] E2E test in `apps/web/tests/e2e/us7-seance.spec.ts` with `/api/medium/*` and `/api/pipes/run` mocked:
  - type the demo request and summon; the nodes appear and previews show
  - the catalog tag is visible on catalog sources
  - with reduced motion emulated, there is no animation class and the announcement "Summoned '<name>' with N nodes." is made
  - axe reports 0 violations on the séance box
- [x] T040 [P] [US1] Unit tests for the real providers in `apps/api/tests/unit/medium/test_real_providers.py`, with the SDK client mocked (no network):
  - the request has one system text block with `cache_control: {"type": "ephemeral"}`, `output_config.effort`, and `output_config.format` only when `PHANTOM_MEDIUM_STRUCTURED=1`
  - `max_tokens` is 8000, `thinking` is absent, and the client is built with `max_retries=0`
  - default models are `anthropic.claude-opus-5-5` (bedrock) and `claude-opus-5-5` (anthropic); `PHANTOM_MEDIUM_MODEL` overrides them
  - error mapping: SDK timeout → `timeout`, connection or auth error → `unavailable`, `stop_reason == "refusal"` → `refused`, other API errors → `error`

### Implementation for User Story 1

- [x] T041 [US1] Implement `apps/api/medium/providers/bedrock.py`:
  - build the Bedrock Mantle client with the class name recorded in T003; region from `AWS_REGION`; `max_retries=0`
  - `complete()` makes one `messages.create` call with `system` (one text block, `cache_control: {"type": "ephemeral"}`), `output_config = {"effort": PHANTOM_MEDIUM_EFFORT or "low", "format": {"type": "json_schema", "schema": <generation schema>}}` (format left out when `PHANTOM_MEDIUM_STRUCTURED=0`), `max_tokens=8000`, and no `thinking`
  - default model `anthropic.claude-opus-5-5`, overridden by `PHANTOM_MEDIUM_MODEL`
  - map SDK timeout → `ProviderError("timeout")`, connection/auth errors → `"unavailable"`, `stop_reason == "refusal"` → `"refused"`, other API errors → `"error"`
  - never log credentials
  - makes the bedrock cases of T040 pass
- [x] T042 [P] [US1] Implement `apps/api/medium/providers/anthropic_api.py` (the first-party `AsyncAnthropic`, default model `claude-opus-5-5`). It shares the request builder with `bedrock.py` through a helper in `apps/api/medium/providers/_request.py`, with the same error mapping and `max_retries=0`. Makes the anthropic cases of T040 pass
- [x] T043 [US1] Implement `apps/api/medium/telemetry.py`: `log_summon(outcome, attempts, duration_ms, provider, model, saved_answer, failure_kind)`, one structured log line on the `phantom_pipes` logger. The signature takes no request or answer text
- [x] T044 [US1] Implement `apps/api/medium/service.py`, `async summon(request, example_id, deps) -> SummonOutcome`, single-attempt path. Build turns → `provider.complete` → `check_answer` → on success return the `pipe` outcome (name, description, sources, leftOut, attempts=1), on a decline return `declined`. Map `ProviderError` kinds to `medium_timeout` / `medium_error` / `medium_unavailable` per contracts/provider.md. Emit telemetry. Makes T032 pass
- [x] T045 [US1] Implement `apps/api/server/routes_medium.py`, `POST /api/medium/summon`. A Pydantic `SummonRequest` (`request: str` trimmed 1–1,000, `exampleId: str | None`, `extra="forbid"`). It calls `service.summon` and maps errors to `ApiError` (502 `medium_error`, 503 `medium_unavailable` with `reason`, 504 `medium_timeout`) with the plain-English messages from contracts/ui-contract.md
- [x] T046 [US1] Wire up `apps/api/server/main.py`:
  - the lifespan loads the catalog, the saved answers, the generation schema and the system prompt once
  - it builds the provider (`build_provider`) into `app.state.medium`
  - it includes the `routes_medium` router
  - startup fails fast on catalog or saved-answer load errors
  Makes T033 and T034 pass
- [x] T047 [P] [US1] Implement `apps/web/src/medium/guards.ts` and `apps/web/src/medium/client.ts` (`summon(body, signal)`, `getMediumStatus()`), reusing the `fetchWithTimeout` pattern and `Result` / `ServiceError` from `src/run/client.ts`. Makes T035 pass
- [x] T048 [P] [US1] Implement `apps/web/src/medium/machine.ts`, a pure reducer for the states in data-model.md. Makes T036 pass
- [x] T049 [US1] Add the `summonDocument({ pipe })` action to `apps/web/src/editor/store.ts` per contracts/ui-contract.md. It never calls `temporal.clear()`. Makes T037 pass
- [x] T050 [US1] Implement `apps/web/src/medium/store.ts`: a Zustand slice holding the machine state and `catalogNodes: ReadonlySet<string>`. Marks are removed when that node's URL changes or the node is deleted (subscribe to the editor store), and cleared on `replaceDocument`
- [x] T051 [US1] Implement `apps/web/src/medium/useSummon.ts`:
  - submit creates a `summonId` and an `AbortController`
  - on a current `pipe` result: local Ajv + `checks.ts` (drop and toast "cursed" if they fail), `useRunStore.reset()`, `summonDocument`, catalog marks, the announcement
  - when live preview is off, call the runner once (FR-017)
- [x] T052 [US1] Implement `apps/web/src/components/SeanceBox.tsx` per contracts/ui-contract.md:
  - the textarea with `maxLength` 1000 and the label "Describe the pipe you want"
  - the `seance-counter`, shown at 800+ characters as "N characters left" with `aria-live="polite"` (FR-003)
  - the Summon button, the `seance-status` indicator (fog token, static under reduced motion), and the `seance-caption`
  - all text shown as plain text
  - mount it in `apps/web/src/components/TopBar.tsx`, hidden in narrow-screen mode
  Makes T038 pass
- [x] T053 [US1] Add the "from the catalog" tag (visible text) and the accessible-name suffix ", address chosen by the medium from the catalog" to `apps/web/src/components/canvas/PipeNode.tsx`, and the same note in `apps/web/src/components/panel/fields/UrlField.tsx`. Extend `PipeNode.test.tsx`. Makes T039 pass

**Checkpoint**: US1 works end-to-end with the scripted provider; the MVP is demoable.

---

## Phase 4: User Story 2 - The medium corrects itself before giving up (Priority: P1)

**Goal**: An invalid first answer gets exactly one retry with the problems found.
Nothing invalid ever reaches the canvas.

**Independent Test**: With the scripted provider, `invalid,valid` gives a pipe with
`attempts: 2`, and the second call's turns contain the problems. `invalid,invalid`
gives `outcome: "failed"`, exactly 2 calls, and an unchanged canvas.

### Tests for User Story 2 (write first, MUST fail)

- [x] T054 [P] [US2] Service tests in `apps/api/tests/unit/medium/test_service_retry.py`:
  - `invalid,valid` gives `attempts: 2`; the second call's turns contain the original request, the attempt-1 content unchanged, and every problem line
  - `invalid,invalid` gives `failed` / `checks_failed` / `attempts: 2`
  - `not_json` then `valid` gives `attempts: 2` (an unreadable answer uses up the attempt)
  - a decline on attempt 1 gives `declined`, `attempts: 1`, no retry
  - a `ProviderError` on attempt 1 ends the summon (no retry)
  - the 30 s deadline: a scripted slow provider gives `medium_timeout`, and attempt 2 gets the remaining budget as `timeout_s`
- [x] T055 [P] [US2] Hypothesis properties in `apps/api/tests/property/test_medium_props.py`:
  - for any script of up to 3 answers drawn from {valid, invalid fixtures, prose, decline, errors}, the provider is called ≤ 2 times
  - every `pipe` outcome passes `validate_pipe` and `check_addresses`
  - for any generated request text with embedded URLs, `check_addresses` accepts a source URL **iff** it is in `extract_urls(request) ∪ catalog`
- [x] T056 [P] [US2] Integration test in `apps/api/tests/integration/test_api_medium.py` (US2 part). The 200 `failed` body matches contracts/medium-api.md, and the response body never contains the raw answer or the problem list (FR-025)
- [x] T057 [P] [US2] E2E test in `apps/web/tests/e2e/us8-seance-failures.spec.ts`, failed part. A mocked `failed` response shows "The spirits could not agree on a pipe. Try naming the feeds and steps more plainly." with "Try again". The request stays in `seance-input`. The canvas pipe is unchanged

### Implementation for User Story 2

- [x] T058 [US2] Extend `apps/api/medium/service.py` with the second attempt. If attempt 1 fails the checks, call `provider.complete(retry_turns(...), timeout_s=remaining)`. If attempt 2 fails, return `failed` (`kind: "checks_failed"`, `attempts: 2`). Wrap the whole flow in `asyncio.timeout(30)`. Never more than 2 calls. Makes T054–T056 pass
- [x] T059 [US2] Render the `failed` state in `apps/web/src/components/SeanceBox.tsx` (`seance-message` with a "Try again" action that resubmits the same request), keeping the prompt text. Makes T057 pass

**Checkpoint**: US1 + US2 together satisfy SC-003 ("nothing that fails the checks
reaches the canvas, ≤ 2 provider calls").

---

## Phase 5: User Story 3 - Keep or discard what was summoned (Priority: P2)

**Goal**: A summon never silently overwrites the user's work, and one undo reverses it.

**Independent Test**: Edit an example pipe, summon, confirm the replace prompt, then
undo. The edited pipe is back exactly as it was. Declining the prompt keeps it
unchanged.

### Tests for User Story 3 (write first, MUST fail)

- [x] T060 [P] [US3] Store test in `apps/web/src/editor/store.test.ts` (extend). After edits, then `summonDocument`, one `undo()` restores the previous `{pipe, layout}` deep-equal, and `redo()` re-applies the summoned pipe (FR-019)
- [x] T061 [P] [US3] fast-check property in `apps/web/tests/property/medium.latest-wins.prop.test.ts`. For any interleaving of submit / cancel / result(summonId) / confirm / decline events, the canvas only ever shows the pipe from a current, confirmed (or no-work-to-lose) result. Cancelled or stale results never change `pipe`
- [x] T062 [P] [US3] E2E test in `apps/web/tests/e2e/us7-seance.spec.ts` (US3 part):
  - edit a node, then summon → the confirm dialog appears; decline → the pipe is unchanged
  - summon again → confirm → summoned pipe; Ctrl+Z → the edited pipe is back
  - the summoned pipe gets live previews and survives a reload via the draft

### Implementation for User Story 3

- [x] T063 [US3] Add the `confirming` state to `apps/web/src/medium/useSummon.ts` and `apps/web/src/medium/machine.ts`. When `selectHasWorkToLose` is true, open the existing `ConfirmDialog` ("Replace your pipe with the summoned one?"); declining discards the result. Makes T060–T062 pass
- [x] T064 [US3] Make sure catalog marks are cleared when undo goes past the summon (subscribe to temporal changes in `apps/web/src/medium/store.ts`). Add a unit test in `apps/web/src/medium/store.test.ts`

**Checkpoint**: A summon is safe to try on top of real work.

---

## Phase 6: User Story 4 - Get started without knowing what to type (Priority: P2)

**Goal**: Example request chips fill the prompt box. Each one reliably summons a working
pipe.

**Independent Test**: On a fresh browser, choose an example chip and press Summon. A
working pipe appears. Choosing a chip alone does not summon.

### Tests for User Story 4 (write first, MUST fail)

- [x] T065 [P] [US4] Integration test in `apps/api/tests/integration/test_api_medium.py` (US4 part). `GET /api/medium/status` returns `examples` with 3–5 `{id, request}` entries matching `seance-examples.json`, `maxRequestLength: 1000`, and no model id or region. It is rate-limited at 60/minute
- [x] T066 [P] [US4] Component test in `apps/web/src/components/SeanceBox.test.tsx` (extend):
  - chips render from status
  - clicking a chip fills `seance-input` and sets `exampleId` without calling `summon()` (FR-004)
  - editing the text after choosing a chip drops `exampleId` when the text no longer matches

### Implementation for User Story 4

- [x] T067 [US4] Add `GET /api/medium/status` to `apps/api/server/routes_medium.py`: `available` / `reason` from the provider, the budget and `ProviderHealth` (precedence per data-model.md "AI Provider"), `provider`, `maxRequestLength`, and `examples`. Add `STATUS_LIMIT = "60/minute"` to `apps/api/server/limits.py`. Makes T065 pass
- [x] T068 [US4] Render the example chips (`seance-example-<id>`) in `apps/web/src/components/SeanceBox.tsx` from a TanStack Query of `getMediumStatus()` (`staleTime: 60_000`). Track `exampleId` in `apps/web/src/medium/store.ts`. Makes T066 pass

**Checkpoint**: A judge can summon with zero typing (SC-005).

---

## Phase 7: User Story 5 - Friendly behaviour when the medium is unavailable (Priority: P2)

**Goal**: Timeouts, limits, provider outages and the daily cap all end in a
plain-language message with a recovery action. Example requests still summon their
saved answers.

**Independent Test**: With `PHANTOM_MEDIUM_PROVIDER=off`, an example chip summons its
saved answer (labelled "Saved answer") and no provider is contacted. A typed request
shows unavailable. The rest of the editor works.

### Tests for User Story 5 (write first, MUST fail)

- [x] T069 [P] [US5] Service tests in `apps/api/tests/unit/medium/test_service_unavailable.py`:
  - provider `None` + a matching `exampleId` + unchanged text gives the saved answer with `savedAnswer: true`, zero provider calls, and no budget reserved (FR-022a)
  - provider `None` + edited text gives `medium_unavailable` / `not_configured`
  - cap reached gives `resting`, and examples still return saved answers
  - when a provider is usable, an example request goes to the live provider
  - outage during the demo: a provider `timeout`, `unavailable` or `error` on an unchanged example gives its saved answer with `savedAnswer: true`; the same failure on a typed request gives `medium_timeout` or `medium_error`
  - after any such failure, `ProviderHealth` reports unreachable: status gives `reason: "unreachable"` and typed requests get `medium_unavailable` / `unreachable` without a provider call, until the 5-minute window passes (injected clock)
- [x] T070 [P] [US5] Integration tests in `apps/api/tests/integration/test_api_medium.py` (US5 part):
  - the 6th summon within a minute gives `429 rate_limited` with a `Retry-After` header and `retryAfterSeconds`, and no provider call
  - 503 with `reason`
  - 504 on deadline
  - 502 on provider error
  - error messages contain no provider error text
- [x] T071 [P] [US5] E2E test in `apps/web/tests/e2e/us8-seance-failures.spec.ts` (US5 part):
  - unavailable status → a typed request shows "The medium is away tonight. The example séances still work." and Summon is disabled for typed text; the `unreachable` status shows "The medium lost its way to the other side. The example séances still work."
  - an example chip → a saved answer with the "Saved answer" tag
  - 429 → a countdown, then re-enabled
  - timeout and offline messages
  - Cancel during summoning → "Séance cancelled.", and a late response is ignored (FR-005)
  - Palette and the ExamplePicker keep working throughout

### Implementation for User Story 5

- [x] T072 [US5] Extend `apps/api/medium/service.py` (uses `DailyBudget` and `ProviderHealth` from Phase 2):
  - check the saved answer first when the provider is unusable, the cap is exhausted, or `ProviderHealth.is_unreachable()` (`match_saved`)
  - reserve budget **before** any provider call; no refund; saved answers skip it
  - cap exhausted → `medium_unavailable` / `resting`; recently failed → `medium_unavailable` / `unreachable`
  - on a provider `timeout`, `unavailable` or `error`: call `record_failure()`, then return the saved answer if the request is an unchanged example; otherwise return the error
  Makes T069 pass
- [x] T073 [US5] Add `SUMMON_LIMIT = "5/minute"` to `apps/api/server/limits.py` and apply it to `POST /api/medium/summon`. Extend `_handle_rate_limit` in `apps/api/server/errors.py` to add the `Retry-After` header and `retryAfterSeconds` to the body for every 429, keeping the existing body shape. Make sure `test_rate_limit.py` stays green. Makes T070 pass
- [x] T074 [US5] Render the unavailable, resting, rate-limited (countdown), timeout, provider-error and offline messages in `apps/web/src/components/SeanceBox.tsx`, using the exact strings from contracts/ui-contract.md. Enable Summon only for an unchanged example while unavailable. Show the "Saved answer" tag in `seance-caption`. Add the Cancel button (`seance-cancel`) that aborts and announces "Séance cancelled.". Makes T071 pass

**Checkpoint**: Every failure in SC-006 shows a message plus an action, with the canvas
unchanged.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T075 [P] Accessibility pass in `apps/web/tests/e2e/us7-seance.spec.ts`:
  - keyboard-only flow: Tab to the input, type, Ctrl+Enter, Tab to Cancel and to the chips
  - visible focus
  - the `seance-counter` appears at 800+ characters with `aria-live="polite"`
  - axe reports 0 violations in every séance state (SC-007)
- [x] T076 [P] Secrets test in `apps/api/tests/integration/test_api_medium_secrets.py` (FR-026, FR-027). Set dummy `AWS_SECRET_ACCESS_KEY` and `ANTHROPIC_API_KEY` values. Call status, summon (`pipe`, `declined`, `failed`) and every error path (429, 503, 504, 502) with the scripted provider. Assert that neither value appears in any response body or header, and that captured `phantom_pipes` logs contain neither the keys nor the request text
- [x] T077 [P] Opt-in live eval `apps/api/tests/live/test_reference_requests.py` (`@pytest.mark.live`). It runs 10+ reference requests, including every example and 3 with explicit URLs, against the configured provider. It asserts that ≥ 90% give a `pipe` within 2 attempts (SC-002), that every request URL appears unchanged (SC-004), and that the demo request finishes in < 20 s in 9 of 10 runs (SC-001). It prints a per-request table
- [x] T078 [P] Opt-in live check `apps/api/tests/live/test_catalog_reachable.py` (`@pytest.mark.live`). Every catalog URL fetches through the engine's guarded sources and yields ≥ 1 item
- [x] T079 [P] Add an `@live` Playwright smoke test in `apps/web/tests/e2e/live.spec.ts` (extend): the demo request against the real API, with previews shown within 20 s
- [x] T080 [P] Docs:
  - update `README.md` (séance usage and environment variables from contracts/provider.md)
  - update `docs/DEMO_SCRIPT.md` (the séance and summoning steps, plus the fallback line if the medium is resting)
  - update `docs/KIRO_USAGE.md` (notable Kiro moments)
  - add a `.env.example` entry for each `PHANTOM_MEDIUM_*` variable (no secrets)
- [x] T081 Security review of `apps/api/medium/` and `apps/api/server/routes_medium.py` (security-reviewer agent):
  - no credentials or raw answers in logs or responses
  - request text never stored
  - prompt-injection handling (request wrapped, every answer checked)
  - rate limits on both endpoints
  - catalog-only addresses
  Fix CRITICAL and HIGH findings
- [x] T082 Run the gate: `ruff check`, `mypy` (strict on `engine/` and `medium/`), `pytest` (coverage ≥ 80% on `medium/`), web `lint`, `typecheck`, `test` (coverage ≥ 80%) and `playwright test`. Then run the quickstart.md sections 1–5 by hand and record the results in `specs/003-seance-medium/quickstart.md`
- [x] T083 Sync the `.kiro/specs/seance-medium/tasks.md` checkboxes with this file and record the gate results (Constitution II; workflow step 2)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies. T001 (branch) comes first, then T002 (mirror) and T003. T004–T007 are [P].
- **Foundational (Phase 2)**: Depends on Setup and blocks every story.
- **US1 (Phase 3)**: Depends on Foundational. This is the MVP.
- **US2 (Phase 4)**: Depends on US1's `service.py` (T044) and `SeanceBox` (T052).
- **US3 (Phase 5)**: Depends on US1's `summonDocument` (T049) and `useSummon` (T051). It can run in parallel with US2.
- **US4 (Phase 6)**: Depends on US1's routes (T045 / T046) and `SeanceBox` (T052). It can run in parallel with US2 and US3.
- **US5 (Phase 7)**: Depends on US1, and on US4's status endpoint (T067) and chips (T068), which saved answers need.
- **Polish (Phase 8)**: Depends on all stories.

### Within Each Story

The tests are written and fail → pure modules → service → routes/wiring → web client
and state → components → E2E green.

### Parallel Opportunities

- **Phase 2**: tests T008–T018 all [P]. Then T021, T022, T024, T030 and T031 in parallel; T020, T023 → T026 and T027 in sequence.
- **US1**: tests T032–T040 [P]. API (T041–T046) and web (T047–T053) can proceed in parallel tracks once T044 defines the outcome shape.
- **Across stories**: after US1, US2 (API-heavy), US3 (web store) and US4 (status endpoint plus chips) can go to different people.

## Parallel Example: User Story 1

```text
# Write all US1 tests together:
T032 apps/api/tests/unit/medium/test_service.py
T033 apps/api/tests/contract/test_summon_shape.py
T034 apps/api/tests/integration/test_api_medium.py
T035 apps/web/src/medium/{guards,client}.test.ts
T036 apps/web/src/medium/machine.test.ts
T037 apps/web/src/editor/store.test.ts
T038 apps/web/src/components/SeanceBox.test.tsx
T039 apps/web/tests/e2e/us7-seance.spec.ts
T040 apps/api/tests/unit/medium/test_real_providers.py

# Then two tracks:
API: T041 bedrock → T042 anthropic [P] → T043 telemetry → T044 service → T045 route → T046 wiring
Web: T047 client [P] + T048 machine [P] → T049 summonDocument → T050 store → T051 useSummon → T052 SeanceBox → T053 badge
```

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 → Phase 2 → Phase 3.
2. **Stop and validate**: run quickstart §1 and §3 with the scripted provider, then once with live Bedrock.
3. That is enough for the demo's "Séance → Summoning" steps.

### Incremental Delivery

1. Add US2 (retry). It is the reliability guarantee, so ship it before demo recording.
2. Add US4 (example chips) and US5 (saved answers and failure messages). Together these make the public URL safe for judges.
3. Add US3 (confirm plus undo). It protects real work.
4. Polish: live eval (SC-002), accessibility, docs, security review, then the gate.

### Notes

- Commit after each task or logical group (Conventional Commits; the steering doc asks for small commits per task).
- Never call a real provider outside `-m live` or `@live`.
- Keep `generation_schema` deterministic. A schema change updates the snapshot in the same commit, and the saved-answers test catches broken examples.

## Phase 9: Convergence

- [x] T084 Refresh the medium status after a summon fails with a timeout, provider error or "unavailable" response, and when a summon is rejected as resting: in `apps/web/src/medium/useSummon.ts` invalidate the `['medium-status']` query (or lower its `staleTime` in `apps/web/src/components/SeanceBox.tsx`) so typed Summon is disabled and the "away" / "resting" / "unreachable" note appears right away. Add a component test in `apps/web/src/components/SeanceBox.test.tsx` where a failing summon makes the next status read `unreachable` per FR-022 and US5/AC3 (partial)
- [x] T085 [P] Measure the "3 actions or fewer" criterion in `apps/web/tests/e2e/us7-seance.spec.ts`: from a fresh page, choose an example chip, press Summon (and confirm if asked), count the user actions and assert at most 3 and that a pipe with previews is shown, per SC-005 (partial)
- [x] T086 Run the live checks once a provider is configured and record the results in `specs/003-seance-medium/quickstart.md` under Results: `uv run pytest -m live apps/api/tests/live/test_reference_requests.py -s` (SC-001: demo request under 20 s in 9 of 10 runs; SC-002: at least 90% of 10+ reference requests give a pipe within two attempts; SC-004: every written address unchanged) and `npx playwright test live -g summon` with `PHANTOM_API_URL` set; if a criterion fails, add a task for the cause per SC-001, SC-002, SC-004 (partial)
- [x] T087 [P] Extend the "medium away" test in `apps/web/tests/e2e/us8-seance-failures.spec.ts` to also assert that the Palette lists its node types and that the ExamplePicker can open an example while the medium is unavailable, per T071 (partial)
- [x] T088 [P] Show the summoning state with the project's fog effect (the `.fog` class from `apps/web/src/theme/effects.css`, which already has a reduced-motion variant) instead of `animate-pulse` in `apps/web/src/components/SeanceBox.tsx`, keeping the "Summoning…" text; update the `seance-status` assertions in `apps/web/src/components/SeanceBox.test.tsx` per FR-029 (partial)
