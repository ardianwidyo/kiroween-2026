---
inclusion: always
---

# Tech Stack & Conventions

> Default choices. `/speckit.plan` may refine them, but changes must be recorded here.

## Frontend (`apps/web`)
- Vite + React 18 + TypeScript (strict).
- Node canvas: React Flow (`@xyflow/react`) + Dagre (`@dagrejs/dagre`) auto-layout.
- Styling: Tailwind CSS with design tokens defined in `apps/web/src/theme/tokens.ts`
  (colors, glow, fog, motion durations) and self-hosted `@fontsource/cinzel` + `@fontsource/inter`. No hard-coded colors in components.
- State: Zustand (`zundo` temporal middleware for undo/redo of `{pipe, layout}`). Data fetching: TanStack Query.
- Schema & local validation: `json-schema-to-typescript` (`src/pipe/pipe.generated.ts`) + Ajv 2020 (`ajv/dist/2020`) + `ajv-formats`.
- Persistence: Editor File envelope (`format: "phantom-pipes.editor/v1"`, `savedAt`, `pipe`, `layout`, `settings`) in `localStorage` (`phantom-pipes:draft:v1`) and JSON import/export.
- Tests: Vitest + Testing Library; property tests with `fast-check`; E2E + a11y with Playwright + `@axe-core/playwright`.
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
  - Access through SQLAlchemy Core (async): `aiosqlite` for SQLite (`PHANTOM_DB_PATH`, default `data/phantom.db`), `psycopg` for PostgreSQL (`DATABASE_URL`). Tables are created at startup; add Alembic when a second schema change appears.
  - Published pipes (`apps/api/publish/`): one table, ids of 12 base32 characters, manage keys stored only as SHA-256 digests, results kept as a 5-minute in-memory snapshot that is never stored. Public routes `/p/{id}.json` and `/p/{id}.rss`; the page `/p/{id}` is served by the web app. See `specs/004-tombstone-publish/research.md`.
- Tests: pytest + **Hypothesis** for every operator (see constitution principle III).
- LLM "medium" (natural language → pipeline JSON): provider interface in
  `apps/api/medium/`, implementations for Amazon Bedrock and one fallback provider.
  Output MUST be validated against the pipeline JSON schema before use; on failure,
  retry once with the validation error, then show a friendly error.
  - SDK: `anthropic[bedrock]`. The Bedrock Mantle client is the default provider; the
    same SDK's first-party client is the fallback provider. A `scripted` provider
    serves tests.
  - Default model: `anthropic.claude-opus-5-5` at effort `low`
    (`PHANTOM_MEDIUM_MODEL` / `PHANTOM_MEDIUM_EFFORT`).
  - Structured outputs use a generation schema derived from `pipe.schema.json`.
  - SDK retries are off, so a summon makes at most 2 calls.
  - Limits: 5 summons per minute per visitor, plus an in-memory daily cap.
  - Saved answers for the example requests cover the times the medium is unavailable.
  - See `specs/003-seance-medium/research.md`.

## Pipeline JSON (shared contract)
- Schema file: `packages/pipe-schema/pipe.schema.json` (JSON Schema 2020-12).
- Both apps generate types from it; never duplicate the shape by hand.

## Deployment
- Single container on Google Cloud Run (or AWS App Runner) serving API + static web.
- Public demo URL must work without login.

## Code style
- TypeScript: ESLint + Prettier. Python: ruff + mypy (strict on `engine/`).
- Conventional Commits. Small commits per task so the history shows the Kiro flow.
