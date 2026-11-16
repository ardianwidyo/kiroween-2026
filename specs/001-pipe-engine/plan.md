# Implementation Plan: Phantom Pipes Pipeline Engine

**Branch**: `001-pipe-engine` | **Date**: 2026-11-16 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-pipe-engine/spec.md`

## Summary

Build the backend pipeline engine that the canvas, the AI "medium", and publishing will
use. A pipe is a JSON document (a DAG of nodes) described by one shared JSON Schema
in `packages/pipe-schema/`. The Python engine in `apps/api/engine/` has three parts:
graph validation, pure deterministic operators, and an async runner. Sources (RSS/Atom,
JSON, CSV) live in `apps/api/sources/` and are injected into the runner. They fetch
concurrently, with SSRF protection, timeouts, and size caps, so the runner itself does
no I/O. A failed node becomes a per-node error and is never a failed run. A thin
FastAPI layer exposes these endpoints:

- validate a pipe
- run a pipe
- list the 3 example pipes
- get one example pipe

The example pipes ship as JSON files next to the schema. Every operator is covered by
Hypothesis property tests (Constitution III).

## Technical Context

**Language/Version**: Python 3.12 (engine + API). TypeScript types are generated from
the same schema later, by the `haunted-canvas` feature.

**Primary Dependencies**:
- Web layer: FastAPI and Pydantic v2.
- HTTP fetching: `httpx` (async).
- RSS/Atom parsing: `feedparser`.
- Date parsing: `python-dateutil`.
- Regex: `google-re2`, which runs in linear time and protects against ReDoS.
- Schema validation: `jsonschema`.
- Typed models generated from the schema: `datamodel-code-generator`.
- Rate limiting: `slowapi`.
- CSV parsing: Python's standard library.

**Storage**: N/A for this feature. Example pipes are read-only JSON files. Saving pipes
the user creates is deferred to `haunted-canvas`, which will use SQLite as
`tech.md` specifies.

**Testing**:
- pytest, with Hypothesis for property tests.
- `respx` to mock HTTP, with recorded fixture feeds, so no test touches the network.
- `pytest-cov` with an 80% coverage gate.
- ruff and mypy (strict on `engine/`).

**Target Platform**: Linux container (Cloud Run). Development runs on Windows/macOS
with `uv`.

**Project Type**: Web service backend (plus a shared schema package).

**Performance Goals**:
- Each example pipe finishes in under 5 s when its sources are healthy (SC-001).
- Operators handle 2,000 items (several sources at the 500-item cap) in under 250 ms
  each. The regex filter is the slowest, at about 55 ms measured, because RE2 costs about
  28 µs per search (research R4 accepts this for ReDoS safety).

**Constraints**:
- Per-source limits: 10 s timeout, at most 500 items, at most 5 MB response, at most 3
  redirects.
- A whole run is limited to 30 s.
- Each node preview shows at most 5 items.
- Error messages must not expose internals.
- No authenticated sources.

**Scale/Scope**:
- Hackathon demo traffic, a few concurrent users.
- About 9 node types and 3 example pipes.
- About 1.5–2k lines of Python, including tests.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Status |
|-----------|------|--------|
| I. Demo-First | Feature demonstrable end-to-end in the browser | **PASS (with note)**: this backend-only slice can be shown through FastAPI's `/docs` page by running an example pipe and seeing the per-node previews. The full demo flow arrives with `haunted-canvas`, which uses this engine directly. No half-finished UI is shipped. |
| II. Spec-Driven, Kiro-Native | Spec exists, and is mirrored to `.kiro/specs/pipe-engine/` | **PASS**: spec.md and plan.md exist. The Kiro mirror (requirements/design/tasks) is produced after `/speckit-tasks`, following `spec-workflow.md` step 2. |
| III. Correctness by Properties | Pure, deterministic operators, each with property tests | **PASS**: operators are pure functions over immutable items, with I/O isolated in `sources/`. The invariants are listed in [data-model.md § Correctness Properties](data-model.md#correctness-properties). |
| IV. Haunting but Usable | Clear errors with a recovery hint | **PASS**: every NodeReport error has a `code`, a plain-English `message`, and a `hint` (contract in [contracts/http-api.md](contracts/http-api.md)). The visual theme is not in scope here. |
| V. Simplicity & Zero-Friction | No signup; example pipes load on first visit; no unreachable infrastructure | **PASS**: no auth and no database in this slice. The examples are static files bundled into the container. |
| Hackathon: open data, terms | Example sources are public and their terms allow this use | **PASS**: USGS (public domain), arXiv (open RSS/Atom), Hacker News RSS mirror (public). See research.md R8. |

**Post-design re-check (after Phase 1)**: still PASS, with no new violations. The design
adds a regex-engine dependency (`google-re2`) and SSRF guarding. Both are justified by
security requirements (FR-010, safe user-supplied regex) and do not add a service or
project.

## Project Structure

### Documentation (this feature)

```text
specs/001-pipe-engine/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R10
├── data-model.md        # Phase 1: entities, node configs, validation, properties
├── quickstart.md        # Phase 1: runnable validation scenarios
├── contracts/
│   ├── pipe-document.md # Pipe JSON document contract (source for pipe.schema.json)
│   └── http-api.md      # HTTP endpoints, request/response shapes, error codes
├── checklists/
│   └── requirements.md  # Spec quality checklist (from /speckit-specify)
└── tasks.md             # Phase 2 output (/speckit-tasks, NOT created here)
```

### Source Code (repository root)

```text
pyproject.toml                    # uv workspace root (members: apps/api); config only
packages/pipe-schema/
├── pipe.schema.json              # JSON Schema 2020-12, single source of truth (FR-004)
├── examples/
│   ├── graveyard-shift-ai-news.json
│   ├── tremors-from-below.json
│   └── restless-earth-ledger.json
└── README.md

apps/api/
├── pyproject.toml                # FastAPI app + engine; uv-managed
├── engine/                       # PURE: no I/O, no network, no clock
│   ├── schema_models.py          # generated from pipe.schema.json (do not hand-edit)
│   ├── schema_check.py           # `python -m engine.schema_check`: fails if models are stale
│   ├── item.py                   # Item (immutable), field lookup, value comparison
│   ├── validate.py               # schema + graph validation → ValidationIssue[]
│   ├── graph.py                  # topo sort, reachability to output
│   ├── operators/
│   │   ├── filter.py  sort.py  dedupe.py  limit.py  map.py  merge.py
│   │   └── __init__.py           # registry: node type → operator fn
│   ├── normalize.py              # raw records → Item; date normalization
│   └── runner.py                 # async orchestration; sources injected
├── sources/                      # I/O lives here only
│   ├── http.py                   # safe fetch: SSRF guard, redirects, size/time caps
│   ├── feed.py  json_source.py  csv_source.py
│   └── __init__.py               # registry: source type → fetcher
├── server/
│   ├── main.py                   # FastAPI app, rate limiting, error handlers
│   ├── routes_pipes.py           # /api/pipes, /api/pipes/{id}, /validate, /run
│   └── examples.py               # loads packages/pipe-schema/examples/*.json at startup
└── tests/
    ├── fixtures/                 # recorded RSS, Atom, JSON, CSV payloads
    ├── unit/                     # per-operator, normalize, validate, http guard
    ├── property/                 # Hypothesis invariants (one file per operator)
    ├── integration/              # runner with fake sources; API via TestClient
    └── contract/                 # examples validate against schema; API shape
```

**Structure Decision**: Web-service layout following `.kiro/steering/structure.md`.

- `apps/api/engine/` stays I/O-free so that property tests run fast and are
  deterministic.
- `apps/api/sources/` owns all network access.
- The schema and examples live in `packages/pipe-schema/` so the web app can import
  them later.
- A root `pyproject.toml` (a uv workspace, config only) lets the Kiro hook command
  `uv run pytest apps/api/tests -q` work from the repo root.

## Complexity Tracking

No constitution violations. The table is not needed.
