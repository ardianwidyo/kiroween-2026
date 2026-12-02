# 👻 Phantom Pipes

**Kiroween 2026 · Category: Resurrection**

The classic visual "pipes" data-mashup tools died in 2015. Phantom Pipes raises them from
the grave: describe the feed you want in plain English, and an AI medium summons an
editable pipeline on a haunted node canvas. Merge RSS feeds, JSON APIs, and CSVs; filter,
sort, de-duplicate; publish the result as a JSON/RSS endpoint anyone can use.

## Live demo
**https://ardiankiroween.vercel.app** — no login needed. Open it, pick one of the example
requests (or describe your own feed in plain English), then run and publish the pipe.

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

## Publish and share (the tombstone)

Press **Publish** in the top bar and the pipe gets three public links, with no account:

| Link | What it is |
|---|---|
| `/p/{id}` | A read-only page: the graph, a **Run** button and the results. Works on a phone |
| `/p/{id}.json` | The current items as JSON |
| `/p/{id}.rss` | The same items as an RSS 2.0 feed |

The page also shows a private **manage key** once. It is kept in your browser only and lets you
**Update** or **Unpublish** the pipe, from this browser or another one (paste the key under
"Manage from another browser"). The service keeps only a digest of the key; lose the key and you
can still publish a new copy. A pipe nobody opens for 90 days is removed.

Published pipes are unlisted and sent with `X-Robots-Tag: noindex`. Feeds are shared between
readers (one run for many visitors, at most a few minutes old), so a popular link does not
hammer the sources. Visitors can press **Open a copy** on the share page to get an editable,
unlinked copy.

```bash
# Defaults: a SQLite file at data/phantom.db, links built from the request's own address.
uv run fastapi dev apps/api/server/main.py

# Public deployment: PostgreSQL, a fixed public address, and the built web app served by the API.
export DATABASE_URL=postgresql://user:pass@host:5432/phantom
export PHANTOM_PUBLIC_URL=https://pipes.example.org
(cd apps/web && npm run build)          # produces apps/web/dist, served at / and /p/{id}
uv run fastapi run apps/api/server/main.py
```

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL address (`postgres://` and `postgresql://` both work). Unset: SQLite |
| `PHANTOM_DB_PATH` | The SQLite file (default `data/phantom.db`) |
| `PHANTOM_PUBLIC_URL` | The address the three links are built from (default: the request's own) |
| `PHANTOM_WEB_DIST` | The built web app to serve (default `apps/web/dist`) |

If the database cannot be reached at start-up the server stops with a clear message; while
running, publish and the feeds answer `503` in plain English and the editor keeps working.
PostgreSQL checks are opt-in: `DATABASE_URL_TEST=... uv run pytest -m live`.

**Deployment notes** (from the [security review](specs/004-tombstone-publish/security-review.md)):
rate limits count requests per client address, in memory. Behind a reverse proxy, start the server
with `--proxy-headers --forwarded-allow-ips=<the proxy's address>` (never `*`, which lets anyone
spoof the header and skip every limit), and put a shared store behind the limiter before running
more than one instance. Turn off `/api/docs` in production if you do not want the API explorer public.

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

## Pre-existing and third-party code

All application code in `apps/` and `packages/` was written during the Kiroween 2026
Submission Period (first commit: 2026-11-16). The following were not written for this
project:

- **[GitHub Spec Kit](https://github.com/github/spec-kit) (MIT), v1.0.12.dev0.** Generated
  by `specify init` and used unchanged or lightly adapted: the templates, scripts, workflows
  and integration manifests in `.specify/`, the Spec Kit agent skills in `.agents/skills/`
  and `.claude/skills/`, and the Spec Kit command prompts in `.kiro/prompts/`. The project
  constitution in `.specify/memory/` and everything in `specs/` and `.kiro/specs/` were
  written for this project.
- **Open-source dependencies** declared in `pyproject.toml` / `uv.lock` and
  `apps/web/package.json` / `package-lock.json` (FastAPI, React, React Flow, and others),
  installed from PyPI and npm under their own licenses. They are not vendored into this repo.

## License
[MIT](LICENSE)
