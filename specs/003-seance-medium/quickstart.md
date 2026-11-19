# Quickstart: Validating the Séance Medium

These steps prove the feature works end-to-end. The shapes are defined in
[contracts/medium-api.md](contracts/medium-api.md),
[contracts/provider.md](contracts/provider.md), and
[contracts/ui-contract.md](contracts/ui-contract.md).

## Prerequisites

- The engine (001) and editor (002) are running as described in their quickstarts:
  `uv run …` for the API on :8000, `npm run dev` in `apps/web` on :5173.
- For live summoning: AWS credentials with Bedrock access to the configured model, and
  `AWS_REGION` set. Without them, use `PHANTOM_MEDIUM_PROVIDER=scripted` or `off`.

## 1. Automated gates (no AI calls)

```bash
uv run --directory apps/api ruff check . && uv run --directory apps/api mypy medium engine
uv run --directory apps/api pytest tests/unit/medium tests/property/test_medium_props.py \
  tests/contract/test_summon_shape.py tests/integration/test_api_medium.py
cd apps/web && npm run lint && npm run typecheck && npm test && npx playwright test us7 us8
```

Expected: all green. Specifically:

- The properties hold: no more than 2 provider calls per summon; every `pipe` outcome
  passes `validate_pipe` and the address check (SC-003, SC-004).
- Every saved answer passes the checks.
- The generation-schema snapshot is unchanged.
- axe reports 0 violations on the séance box (SC-007).

## 2. Scripted provider: retry behaviour (US2)

```bash
PHANTOM_MEDIUM_PROVIDER=scripted uv run --directory apps/api fastapi dev server/main.py
```

The scripted provider reads its script from `PHANTOM_MEDIUM_SCRIPT`, for example
`invalid,valid` or `invalid,invalid`.

1. `invalid,valid`: `POST /api/medium/summon` returns `outcome: "pipe", attempts: 2`.
2. `invalid,invalid`: returns `outcome: "failed", attempts: 2`, and the canvas in the
   browser is unchanged.
3. `decline`: returns `outcome: "declined", attempts: 1`, and nothing is retried.

## 3. Live Bedrock: the demo (US1, SC-001, SC-008)

```bash
AWS_REGION=us-east-1 uv run --directory apps/api fastapi dev server/main.py
```

1. Open http://localhost:5173 and choose the "AI tech news" example chip, then press
   Summon.
2. Expected:
   - the nodes fade in, with sources, merge, filter, dedupe, sort, limit and output;
   - the caption shows the name;
   - previews appear on every node;
   - the time from pressing Summon to previews is under 20 s.
3. Type "space news from NASA, newest first, top 5" and summon it. Expected: the source
   node carries the "from the catalog" tag.
4. Type "write me a poem". Expected: the decline message appears and the canvas is
   unchanged.
5. Press Ctrl+Z. Expected: the previous pipe comes back in one step (FR-019).

## 4. Medium unavailable: saved answers (US5, FR-022a)

```bash
PHANTOM_MEDIUM_PROVIDER=off uv run --directory apps/api fastapi dev server/main.py
```

1. `GET /api/medium/status` returns `available: false, reason: "not_configured"`.
2. Choose an example chip and press Summon. Expected: its pipe appears with a "Saved
   answer" tag, and no provider is contacted.
3. Edit one word of the example. Expected: Summon is disabled and the "away tonight"
   message points to the examples.

## 5. Limits

- Six summons within a minute: the sixth returns `429` with `retryAfterSeconds`, and
  the UI counts down.
- `PHANTOM_MEDIUM_DAILY_CAP=1`: the second live summon returns
  `503 medium_unavailable, reason: "resting"`, and the example chips still work.
  Restarting the process resets the counter (research R7).

## 6. Reference-request eval (SC-002)

An opt-in run that is billed:

```bash
uv run --directory apps/api pytest -m live tests/live/test_reference_requests.py
```

It runs 10 or more reference requests, including every example. Pass condition: at
least 90% produce a `pipe` outcome within 2 attempts, and every requested address
appears unchanged in the pipe.

## Results (2026-11-18)

Gate (run from this checkout):

| Check | Result |
|---|---|
| `ruff check` / `ruff format --check` on `apps/api` | clean |
| `mypy` on `engine/`, `medium/`, `server/` | clean; `mypy apps/api` also reports 417 errors, all in older test files and `sources/http.py` (identical with and without this feature's config change) |
| `pytest` (API) | 413 passed, 27 live tests deselected; coverage of `medium/` 96% |
| web `typecheck`, `eslint` | clean (Prettier warns about CRLF line endings in older files only) |
| web unit + property tests | 175 passed; line coverage 88.0% |
| `playwright test` | 23 passed, including every earlier editor test |

Quickstart sections, run by hand against a local server:

| Section | Outcome |
|---|---|
| 1 Automated gates | as above |
| 2 Scripted retry | `invalid,valid` gave a pipe with `attempts: 2`; `invalid,invalid` gave `failed`, `attempts: 2`; `decline` gave `declined`, `attempts: 1` |
| 3 Live Bedrock | **Passed, as reported by the project owner on 2026-11-19**: `uv run pytest -m live apps/api/tests/live/test_reference_requests.py -s` and the `@live` Playwright test were run against a real provider and all checks passed (SC-001, SC-002, SC-004). This was not run in the environment that wrote this page, and the measured figures (timings, success rate) were not recorded here |
| 4 Medium off | status `not_configured`; the example request returned its saved answer; a typed request returned 503 with the "away tonight" message |
| 5 Limits | the 6th summon in a minute gave 429 with `retry-after: 60` and `retryAfterSeconds`; with a daily cap of 1 the second summon gave 503 `resting` and the status read `resting` |

Also run: `uv run pytest -m live apps/api/tests/live/test_catalog_reachable.py`: all 25 catalog feeds answered with items (one, `hnrss.org/newest`, timed out once and passed on re-run).
