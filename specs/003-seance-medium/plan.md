# Implementation Plan: Séance Medium (Plain-English Pipe Summoning)

**Branch**: `003-seance-medium` | **Date**: 2026-11-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-seance-medium/spec.md`

## Summary

Add a séance prompt box to the editor. It sends a plain-English request to a new
endpoint, `POST /api/medium/summon`, and gets back a pipe that has already passed every
check. The editor then shows that pipe on the canvas with the existing "materialize"
effect.

**Backend (`apps/api/medium/`):**

- **Service.** A small, pure-logic service runs a two-attempt loop (spec US2):
  1. Ask the provider for an answer.
  2. Parse the answer envelope (a pipe or a decline).
  3. Check it with the engine's existing `validate_pipe`, plus a new address check
     that allows only URLs from the request or the vetted feed catalog (FR-013).
  4. If the answer fails, send it back to the provider once, with the problems found.
  5. Stop after two attempts.
- **Provider.** `MediumProvider` is a `Protocol` with three implementations:
  - `bedrock` (default): Claude on Amazon Bedrock through the Anthropic SDK's Bedrock
    Mantle client;
  - `anthropic`: the first-party Claude API (the fallback provider named in
    `tech.md`);
  - `scripted`: canned answers, for tests.
- **Answer shape.** The answer is forced into shape with structured outputs. The
  generation schema is derived mechanically from `pipe.schema.json`, which stays the
  shared contract. The engine validator is still the only authority on validity.
- **Saved answers.** Each example request has a saved answer: a recorded pipe that is
  checked at startup. Saved answers are served when no provider is usable (FR-022,
  FR-022a).
- **Limits.** A per-visitor rate limit (slowapi), a process-wide daily cap, and a
  30-second overall deadline bound cost and waiting time.

**Frontend (`apps/web/src/medium/`):**

- A `SeanceBox` component holds the prompt, the example chips, Summon/Cancel, and the
  character counter.
- A small summon state machine drives it, plus a client for the two endpoints.
- A new `summonDocument` store action loads the pipe *without* clearing undo history,
  so a summon is one undoable step (FR-019). It reuses the `'seance'` origin and the
  `materializeToken` that feature 002 already reserved.
- The pipe is run once after it appears (FR-017).

## Technical Context

**Language/Version**: Python 3.12 (API); TypeScript 5.x strict + React 18 (web).

**Primary Dependencies**:
- API, new:
  - `anthropic[bedrock]`: one SDK for both the Bedrock Mantle and the first-party
    providers;
  - AWS credentials come from the default credential chain.
- API, reused: FastAPI, Pydantic v2, `jsonschema`, `slowapi`, `engine.validate`.
- Web, reused: Zustand + `zundo`, TanStack Query, the existing `ConfirmDialog`,
  `Announcer`, and `run/scheduler`.
- No new web dependencies.

**Storage**:
- No database.
- Feed catalog, example requests and saved answers are JSON files in the repo, loaded
  and checked at startup.
- The daily-cap counter lives in memory, one per process (research R7).
- Request text is never stored (FR-027).

**Testing**:
- pytest, with the `scripted` provider covering every attempt sequence.
- Hypothesis property tests:
  - the service never makes more than 2 provider calls;
  - anything that comes out as a pipe passes `validate_pipe` and the address check;
  - the address check accepts exactly the URLs from the request and the catalog.
- Contract tests for the summon response shape.
- Web:
  - Vitest for the summon state machine, the client and `summonDocument`;
  - a fast-check property test for latest-wins and cancel;
  - Playwright E2E with `/api/medium/*` mocked, plus axe;
  - one opt-in `@live` smoke test against a real provider.

**Target Platform**: The single container on Cloud Run / App Runner serving API +
static web (`tech.md`). Desktop browsers for summoning; no summoning in the phone-width
view-only mode.

**Project Type**: Web application (existing `apps/api` + `apps/web`).

**Performance Goals**:
- Demo request (SC-001): pipe plus previews in under 20 s in 9 of 10 tries.
- Target time per provider call: under 8 s at effort `low` (research R3).

**Constraints**:
- At most 2 provider calls per summon. SDK retries are off (`max_retries=0`);
  otherwise the SDK's own retries would break FR-010.
- 30 s overall deadline.
- Request of 1–1,000 characters.
- 5 summons per minute per visitor.
- Daily cap of 300 summons per process by default (`PHANTOM_MEDIUM_DAILY_CAP`).
- Credentials stay on the server.
- The browser never sees the AI's raw answer.

**Scale/Scope**: Hackathon demo traffic, one container. About 10 new API modules, 4–5
web modules, 2 endpoints, 3+ example requests, and a catalog of 15–30 feeds.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Demo-First | The demo request summons a pipe end-to-end in the browser. Saved answers keep the main flow working on camera even if Bedrock is down or out of quota. SC-008 has a 60 s flow. | PASS |
| II. Spec-Driven, Kiro-Native | spec → clarify → plan done. Tasks and the `.kiro/specs/seance-medium/` mirror follow. `tech.md` is updated with the SDK and model choice (research R1/R3). | PASS |
| III. Correctness by Properties | No engine operators change. The medium's own invariants (≤2 calls, nothing invalid reaches the canvas, address allowlist) get Hypothesis/fast-check properties. Medium modules do no I/O except through the injected provider. | PASS |
| IV. Haunting but Usable | Summoning state, outcomes and node count are announced. Reduced-motion skips the fade. Every failure has a plain message plus a recovery action (FR-025). WCAG AA via the existing tokens. | PASS |
| V. Simplicity & Zero-Friction | No signup. Example chips plus saved answers. No new infrastructure: in-memory cap, repo JSON files. Bedrock credentials come from the container's role/env, not from judges. | PASS |
| Hackathon constraints | Catalog feeds are open/public feeds with a terms note per entry. No third-party branding. All text in English. | PASS |

No violations, so Complexity Tracking is empty.

**Post-design re-check (after Phase 1):**
- The contracts add 2 endpoints and 1 store action.
- The derived generation schema is generated, not hand-written, so the shared-contract
  rule ("never duplicate the shape by hand") holds.
- Still PASS on all principles.

## Project Structure

### Documentation (this feature)

```text
specs/003-seance-medium/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R10
├── data-model.md        # Phase 1: entities, envelope, state machine
├── quickstart.md        # Phase 1: validation scenarios
├── contracts/
│   ├── medium-api.md    # POST /api/medium/summon, GET /api/medium/status
│   ├── provider.md      # MediumProvider protocol + prompt/envelope contract
│   └── ui-contract.md   # SeanceBox, summonDocument, test ids, announcements
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit.tasks)
```

### Source Code (repository root)

```text
apps/api/
├── medium/
│   ├── __init__.py
│   ├── envelope.py          # parse the answer: pipe | decline; leftOut notes
│   ├── addresses.py         # URL extraction from the request + allowlist check (FR-013)
│   ├── checks.py            # validate_pipe + address check → list[ValidationIssue]
│   ├── generation_schema.py # derive the structured-output schema from pipe.schema.json
│   ├── prompt.py            # system prompt (schema digest, catalog, rules) + retry message
│   ├── catalog.py           # load/validate catalog.json
│   ├── saved.py             # load/validate example requests + saved answers
│   ├── service.py           # summon(): two-attempt loop, deadline, outcome
│   ├── budget.py            # daily cap counter (in-memory, UTC day)
│   ├── health.py            # ProviderHealth: "unreachable" for 5 min after a provider failure
│   ├── telemetry.py         # one structured log line per summon (no request text)
│   ├── providers/
│   │   ├── __init__.py      # MediumProvider Protocol, ProviderError kinds, factory
│   │   ├── bedrock.py       # Claude on Bedrock (Mantle client) — default
│   │   ├── anthropic_api.py # first-party Claude API — fallback provider
│   │   └── scripted.py      # canned answers for tests
│   └── data/
│       ├── catalog.json         # vetted feeds
│       └── seance-examples.json # example requests + saved answers
├── server/
│   ├── routes_medium.py     # POST /api/medium/summon, GET /api/medium/status
│   ├── limits.py            # + SUMMON_LIMIT = "5/minute", STATUS limit
│   └── main.py              # lifespan: build provider, load catalog + saved answers
└── tests/
    ├── unit/medium/         # envelope, addresses, checks, generation_schema, prompt, budget
    ├── property/test_medium_props.py
    ├── contract/test_summon_shape.py
    └── integration/test_api_medium.py

apps/web/src/
├── medium/
│   ├── client.ts            # summon(), getMediumStatus(); Result<T, ServiceError>
│   ├── guards.ts            # runtime guards for summon/status responses
│   ├── machine.ts           # pure summon state machine (idle→summoning→…)
│   ├── store.ts             # Zustand slice: machine state, catalog marks
│   └── useSummon.ts         # orchestration: confirm → summonDocument → run once
├── components/
│   ├── SeanceBox.tsx        # prompt, example chips, Summon/Cancel, counter, messages
│   └── canvas/PipeNode.tsx  # + "from the catalog" badge (existing file)
└── editor/store.ts          # + summonDocument action (existing file)

apps/web/tests/
├── property/medium.latest-wins.prop.test.ts
└── e2e/us7-seance.spec.ts, us8-seance-failures.spec.ts
```

**Structure Decision**: Extend the existing web-application layout.

- **Backend.** The medium is a new top-level package `apps/api/medium/`, as `tech.md`
  says. It sits next to `engine/` and `sources/`, and only `server/` imports it.
- **Frontend.** The web code is a new `src/medium/` folder, matching `src/run/` and
  `src/editor/`. It makes two small edits to existing files: the `summonDocument`
  action and the catalog badge.

## Complexity Tracking

No constitution violations to justify.
