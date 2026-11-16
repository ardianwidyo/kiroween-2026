---
inclusion: always
---

# Tech Stack & Conventions

> Default choices. `/speckit.plan` may refine them, but changes must be recorded here.

## Frontend (`apps/web`)
- Vite + React 18 + TypeScript (strict).
- Node canvas: React Flow (`@xyflow/react`).
- Styling: Tailwind CSS with design tokens defined in `apps/web/src/theme/tokens.ts`
  (colors, glow, fog, motion durations). No hard-coded colors in components.
- State: Zustand. Data fetching: TanStack Query.
- Tests: Vitest + Testing Library; property tests with `fast-check`.
- Accessibility: WCAG AA contrast, keyboard operable canvas, `prefers-reduced-motion`.

## Backend (`apps/api`)
- Python 3.12, FastAPI, Pydantic v2, `uv` for dependencies.
- Pipeline engine in `apps/api/engine/` — pure functions, no I/O inside operators.
  Sources (RSS/JSON/CSV fetch) live in `apps/api/sources/` and are injected.
- Engine libraries (from `specs/001-pipe-engine/research.md`):
  - `httpx` (async fetch, guarded against SSRF in `sources/http.py`)
  - `feedparser` (RSS/Atom)
  - `python-dateutil` (dates)
  - `google-re2` (user regex, no ReDoS)
  - `jsonschema` (validation)
  - `datamodel-code-generator` (models from schema)
  - `slowapi` (rate limits)
  - `respx` (HTTP mocks in tests)
- A uv workspace root `pyproject.toml` (config only) makes `uv run …` work from the
  repo root.
- Storage: SQLite for dev; PostgreSQL (Cloud SQL / Neon) for production.
- Tests: pytest + **Hypothesis** for every operator (see constitution principle III).
- LLM "medium" (natural language → pipeline JSON): provider interface in
  `apps/api/medium/`, implementations for Amazon Bedrock and one fallback provider.
  Output MUST be validated against the pipeline JSON schema before use; on failure,
  retry once with the validation error, then show a friendly error.

## Pipeline JSON (shared contract)
- Schema file: `packages/pipe-schema/pipe.schema.json` (JSON Schema 2020-12).
- Both apps generate types from it; never duplicate the shape by hand.

## Deployment
- Single container on Google Cloud Run (or AWS App Runner) serving API + static web.
- Public demo URL must work without login.

## Code style
- TypeScript: ESLint + Prettier. Python: ruff + mypy (strict on `engine/`).
- Conventional Commits. Small commits per task so the history shows the Kiro flow.
