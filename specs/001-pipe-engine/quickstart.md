# Quickstart: Validate the Pipeline Engine

These are runnable checks that prove the feature works end to end. The shapes they
check are defined in [contracts/](contracts/), and the invariants in
[data-model.md § Correctness Properties](data-model.md#correctness-properties).

## Prerequisites

- Python 3.12 and `uv` (≥ 0.5).
- Run every command from the repository root.

```bash
uv sync                      # installs the apps/api workspace member
```

## 1. Automated gate (must be green before merge)

```bash
uv run ruff check apps/api
uv run mypy apps/api/engine
uv run pytest apps/api/tests -q --cov=engine --cov=sources --cov-fail-under=80
```
Expected results:
- Everything passes, and coverage is at least 80%.
- `tests/property/` runs Hypothesis for every operator.
- No test touches the network, because `respx` blocks unmocked requests.

Also check that the generated models are up to date:
```bash
uv run python -m engine.schema_check   # exits non-zero if regenerated output differs
```

## 2. Start the API

```bash
uv run fastapi dev apps/api/server/main.py   # or: uv run uvicorn server.main:app --port 8000
```
Open http://127.0.0.1:8000/api/docs.

## 3. Scenarios

| # | Action | Expected | Covers |
|---|--------|----------|--------|
| S1 | `GET /api/pipes` | Exactly 3 example pipes | US3, FR-023 |
| S2 | `POST /api/pipes/run` with `{"pipeId":"graveyard-shift-ai-news"}` | `200`; `output` ≤ 10 items, titles match AI/LLM/agent, newest first, unique links; every node has a report with ≤ 5 preview items | US1, US2, FR-018 |
| S3 | Run `tremors-from-below` | Items have `extra.magnitude` (renamed from `mag`) and `extra.omen = "tremor"`, sorted by magnitude descending | FR-015, FR-012 |
| S4 | Run `restless-earth-ledger` | Every `title` (the place name) contains "Alaska", `published` is within the last 3 days, ≤ 15 items | FR-011 (contains + date range), CSV source |
| S5 | Run a copy of S2 with the `hn` URL changed to `https://hnrss.org/does-not-exist-404` | `200`; `nodes.hn.status = "error"` with code `http_status`; `nodes.merge.upstreamErrors = ["hn"]`; output still has arXiv items | US2, FR-019, SC-002 |
| S6 | Run a pipe whose source URL is `http://169.254.169.254/latest/meta-data/` | Source node error `blocked_url`; nothing fetched | FR-010 |
| S7 | `POST /api/pipes/validate` with an edge `out → hn` (creates a cycle) | `valid: false`, issue `cycle` naming the nodes | US4, FR-002/003 |
| S8 | Validate a filter with regex `"(unclosed"` | Issue `invalid_regex` with `nodeId` set | US4 |
| S9 | Validate a pipe with two `output` nodes | Issue `output_count` | US4 |
| S10 | Send 21 `POST /run` requests within one minute | The 21st returns `429` | R9 |

S2–S4 depend on live public sources. If a source is down, the expected result is that
node's error report (as in S5), not a failed run.

## 4. Demo check (Constitution I)

From `/api/docs`, run S2, then S5. Both, including reading the per-node previews,
should fit in about 30 seconds on camera.

## Last verified

2026-11-16, against the live sources (hnrss.org, rss.arxiv.org, earthquake.usgs.gov), on a
local server started with `uv run uvicorn server.main:app`:

| Scenario | Result |
|----------|--------|
| S1 | Pass: 3 examples listed |
| S2 | Pass: 10 items, about 3.0 s (SC-001 requires under 5 s) |
| S3 | Pass: 10 items, about 0.7 s, magnitudes descending |
| S4 | Pass: 15 items, about 1.1 s. The CSV source reached the 500-item cap, so the node is flagged `truncated` |
| S5 | Pass: `http_status` for the broken source, run still returned 10 items |
| S6 | Pass: `blocked_url` |
| S7 | Pass: `cycle` message lists the nodes in the loop |
| S8 | Pass: `invalid_regex` with `nodeId`. The first run showed a `b'…'` bytes repr in the message; fixed and covered by a unit test |
| S9 | Pass: `output_count`, and `/run` refuses the pipe with 422 |
| S10 | Pass: tested with a pipe that never touches the network; the 21st run in a minute got 429 |

No source was down during this check.
