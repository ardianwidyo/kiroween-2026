# 👻 Phantom Pipes

**Kiroween 2026 · Category: Resurrection**

The classic visual "pipes" data-mashup tools died in 2015. Phantom Pipes raises them from
the grave: describe the feed you want in plain English, and an AI medium summons an
editable pipeline on a haunted node canvas. Merge RSS feeds, JSON APIs, and CSVs; filter,
sort, de-duplicate; publish the result as a JSON/RSS endpoint anyone can use.

> 🚧 Under construction during the Kiroween 2026 Submission Period.

## Live demo
_Coming soon_

## Built with Kiro
This repo is developed spec-first with [Kiro](https://kiro.dev) and
[GitHub Spec Kit](https://github.com/github/spec-kit):

- `.kiro/steering/` — product, tech, structure, spec workflow, haunted design system
- `.kiro/specs/` — Kiro-native specs (EARS requirements, design with correctness properties, tasks)
- `.kiro/hooks/` — agent hooks (spec mirroring, property tests, a11y review, usage log)
- `.kiro/prompts/` — Spec Kit commands (`/speckit.specify`, `/speckit.plan`, …)
- `.specify/` — Spec Kit constitution, templates, scripts
- `specs/` — Spec Kit feature specs

See [`docs/KIRO_USAGE.md`](docs/KIRO_USAGE.md) for how each Kiro feature was used.

## Run locally

```bash
# Terminal 1: engine API on :8000
uv run fastapi dev apps/api/server/main.py

# Terminal 2: web editor on :5173
cd apps/web
npm install
npm run gen:types
npm run dev
```

## Séance medium (plain English → pipe)

Type what you want in the séance box and press **Summon**. The medium asks an AI for a pipe,
checks it against the pipe schema and the engine's rules (retrying once with the problems it
found), and only then lets it onto the canvas. Feed addresses you write are used as written;
anything else comes from a vetted feed catalog.

```bash
# Live summoning on Amazon Bedrock (default provider): needs AWS credentials and a region
export AWS_REGION=us-east-1
uv run fastapi dev apps/api/server/main.py

# No AI available? The example requests still summon from saved answers:
PHANTOM_MEDIUM_PROVIDER=off uv run fastapi dev apps/api/server/main.py
```

All settings are listed in [`.env.example`](.env.example). Live tests that call a real AI are
opt-in and billed: `uv run pytest -m live`.

## Merge Gate

```bash
# Backend (apps/api)
uv run ruff check apps/api
uv run mypy apps/api
uv run pytest

# Frontend (apps/web)
cd apps/web
npm run gen:types -- --check
npm run lint
npm run typecheck
npm test -- --coverage
npm run e2e
```

## License
[MIT](LICENSE)
