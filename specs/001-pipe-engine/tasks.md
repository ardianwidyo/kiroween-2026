---

description: "Task list for the Phantom Pipes pipeline engine"
---

# Tasks: Phantom Pipes Pipeline Engine

**Input**: Design documents from `/specs/001-pipe-engine/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. Constitution III requires Hypothesis property tests for every
operator, and the project rules require TDD (write the test, watch it fail, then
implement) with ≥ 80% coverage. In each story, the test tasks come first and MUST
fail before implementation starts.

**Organization**: Tasks are grouped by user story so each story can be implemented and
tested independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1–US4)
- All paths are relative to the repository root

## Path Conventions

- Engine (pure): `apps/api/engine/`
- Sources (I/O): `apps/api/sources/`
- HTTP layer: `apps/api/server/`
- Tests: `apps/api/tests/{unit,property,integration,contract,fixtures}/`
- Shared schema and examples: `packages/pipe-schema/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Kiro mirror, workspace, tooling, and an empty package layout.

- [x] T000 Mirror this feature to `.kiro/specs/pipe-engine/` **before any implementation** (Constitution II; `.kiro/steering/spec-workflow.md` steps 2–3):
  - `requirements.md` uses EARS format, derived from spec.md
  - `design.md` is derived from plan.md, data-model.md, and contracts/, and includes the Correctness Properties
  - `tasks.md` lists these tasks with requirement IDs
- [x] T001 Create the uv workspace root `pyproject.toml` (config only: `[tool.uv.workspace] members = ["apps/api"]`, shared ruff config with `line-length = 100` and `target-version = "py312"`, and `[tool.pytest.ini_options] testpaths = ["apps/api/tests"]`, `pythonpath = ["apps/api"]`)
- [x] T002 Create `apps/api/pyproject.toml` (project `phantom-pipes-api`, `requires-python = ">=3.12"`). Runtime deps: `fastapi[standard]`, `pydantic>=2`, `httpx`, `feedparser`, `python-dateutil`, `google-re2`, `jsonschema`, `slowapi`. Dev group: `pytest`, `pytest-asyncio`, `pytest-cov`, `hypothesis`, `respx`, `ruff`, `mypy`, `datamodel-code-generator`, `types-python-dateutil`. Then run `uv sync` and commit `uv.lock`
- [x] T003 [P] Create the package skeleton with empty `__init__.py` files: `apps/api/engine/`, `apps/api/engine/operators/`, `apps/api/sources/`, `apps/api/server/`, `apps/api/tests/{unit,property,integration,contract}/`, `apps/api/tests/fixtures/`
- [x] T004 [P] Configure mypy in `apps/api/pyproject.toml` (`[tool.mypy] strict = true` for the `engine.*` modules, `ignore_missing_imports` for `feedparser` and `re2`). Configure pytest-asyncio with `asyncio_mode = "auto"`
- [x] T005 [P] Create `apps/api/tests/conftest.py`. It must:
  - enable `respx` globally with `assert_all_mocked=True`, so no test can reach the network
  - register a Hypothesis profile `ci` with `max_examples=500, deadline=None`
  - expose a `fixtures_dir` fixture that points to `apps/api/tests/fixtures/`

**Checkpoint**: `uv run pytest` collects 0 tests without errors, and `uv run ruff check apps/api` passes.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The schema, the Item model, graph utilities, safe HTTP, and the API skeleton. Every story needs these.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Tests (write first, must fail)

- [x] T006 [P] Write unit tests for Item and field logic in `apps/api/tests/unit/test_item.py`. Cover:
  - `get_field` resolves a standard field before an `extra` key
  - an absent `extra` key returns a MISSING sentinel, which is different from an extra value of `""`
  - a standard field holding its empty value (`title/link/summary == ""` or `published is None`) also returns MISSING
  - `sort_key("4.2") == sort_key(4.2)`: numeric strings (after trimming) compare as numbers
  - `with_field` and `without_field` return new Items and leave the original unchanged
  - `sort_key` ranks types as "datetime < number < text (casefold) < bool", and missing is handled by the caller
- [x] T007 [P] Write unit tests for `normalize_date` in `apps/api/tests/unit/test_dates.py`. Cover:
  - an ISO 8601 string with an offset gives UTC
  - an RFC 822 string (`"Mon, 16 Nov 2026 03:00:00 GMT"`) gives UTC
  - a naive datetime is treated as UTC
  - a feedparser `time.struct_time` is converted
  - epoch seconds `1763262000` and epoch ms `1763262000000` give the same instant ("> 10^11 → milliseconds")
  - garbage `"not a date"` returns `None` and never raises
  - relative durations: `parse_bound("-P3D", now)` returns `now - 3 days`, and `parse_bound("2026-11-01T00:00:00Z", now)` returns an absolute value
- [x] T008 [P] Write unit tests for graph utilities in `apps/api/tests/unit/test_graph.py`. Cover:
  - `topo_order` respects edges, and for merge it keeps edge order in `inputs_of`
  - `topo_order` raises `CycleError` on a cyclic graph and never loops
  - `reachable_to_output` excludes dangling nodes
  - `find_cycle` returns the node ids in a cycle, or `None`
- [x] T009 [P] Write unit tests for the SSRF guard and safe fetch in `apps/api/tests/unit/test_http_guard.py`, using an injected fake resolver and `respx`. They must check:
  - `ftp://` raises BlockedUrl
  - `http://127.0.0.1`, `http://localhost`, `http://169.254.169.254`, `http://10.0.0.5`, `http://[::1]`, and `http://[::ffff:127.0.0.1]` all raise BlockedUrl
  - a public host that resolves to a private IP is blocked
  - a redirect from a public URL to `http://127.0.0.1` is blocked
  - more than 3 redirects raises FetchFailed
  - a body larger than 5 MB raises TooLarge
  - a slow response raises FetchTimeout after the configured timeout
  - a 404 raises HttpStatus(404) and keeps the reason phrase
  - the request sends `User-Agent: PhantomPipes/0.1`

### Implementation

- [x] T010 Author `packages/pipe-schema/pipe.schema.json` (JSON Schema 2020-12, `$id` `https://phantom-pipes.dev/schema/pipe/v1.json`) exactly as specified in [data-model.md](data-model.md) and [contracts/pipe-document.md](contracts/pipe-document.md). It must include:
  - `schemaVersion` const `1`
  - `id` pattern `^[a-z0-9][a-z0-9-]{0,63}$`
  - `name` 1–80 chars, `description` 0–500 chars
  - `nodes` 1–50 items, `edges` 0–100 items
  - node `id` pattern `^[A-Za-z][A-Za-z0-9_-]{0,39}$`, `label` 0–60 chars
  - a node `oneOf` discriminated on `type`, over the 10 types, with each `config` set to `additionalProperties: false`
  - `limit.count` integer 0–500
  - `filter.op` enum `contains|regex|dateBetween`
  - `filter.value` maxLength 500
  - `sort.direction` enum `asc|desc`
  - `map.ops` 1–20 items
  - `source.json.extraPaths`, an optional map of at most 20 entries
  - a `description` on every property, written so that an LLM can produce valid pipes
- [x] T011 [P] Create `packages/pipe-schema/README.md`. It explains the schema, the regeneration command, and RE2 regex limits (no backreferences or lookaround), and lists the node types
- [x] T012 Generate `apps/api/engine/schema_models.py` from `packages/pipe-schema/pipe.schema.json` with `datamodel-code-generator` (Pydantic v2 output, `--use-annotated --field-constraints --target-python-version 3.12`). Never hand-edit the generated file. Add a separate module `apps/api/engine/schema_check.py`, so that regeneration cannot overwrite it. `python -m engine.schema_check` regenerates the models into a temp file and exits 1 if it differs from the committed file
- [x] T013 Implement `apps/api/engine/item.py`. It contains:
  - a frozen dataclass `Item(title: str = "", link: str = "", published: datetime | None = None, summary: str = "", extra: Mapping[str, JSONValue])`, where `extra` is wrapped in `MappingProxyType`
  - `STANDARD_FIELDS`, a `MISSING` sentinel, and `get_field`, `with_field`, `without_field` (both of these return new Items; on a standard field, `without_field` resets it to `""` or `None`)
  - `get_field` returns MISSING for an absent extra key and for a standard field holding its empty value (`""` or `None`)
  - `sort_key(value)`. A string that parses as a finite number after trimming is ranked and compared as a number, so CSV columns such as `mag` sort numerically (FR-012)
  - `to_json(item)`, which serializes `published` as ISO 8601 with a `Z` suffix

  Make T006 pass.
- [x] T014 Implement `apps/api/engine/dates.py` with `normalize_date(value) -> datetime | None` (research R3) and `parse_bound(text, now) -> datetime` (absolute ISO, or a negative ISO 8601 duration relative to `now`; raises ValueError when the text is invalid). Make T007 pass
- [x] T015 Implement `apps/api/engine/graph.py` with these pure functions over the generated Pipe model:
  - `inputs_of(pipe, node_id) -> list[str]`, which keeps edge order
  - `find_cycle(pipe) -> list[str] | None`
  - `reachable_to_output(pipe) -> set[str]`
  - `topo_order(pipe, subset) -> list[str]`, using Kahn's algorithm with ties broken by node order in the document, for determinism; raises `CycleError(node_ids)` if a cycle remains

  Make T008 pass.
- [x] T016 Implement `apps/api/sources/http.py`. It provides:
  - an async `safe_get(url, *, client, resolver=default_resolver, timeout=10.0, max_bytes=5_000_000, max_redirects=3) -> FetchedBody(content: bytes, content_type: str, final_url: str)`
  - an exception hierarchy `SourceError(code, message, hint)` with these subclasses: `BlockedUrl` (`blocked_url`), `HttpStatus` (`http_status`), `FetchTimeout` (`timeout`), `TooLarge` (`too_large`), `FetchFailed` (`fetch_failed`), `ParseError` (`parse_error`)
  - an address check that requires every resolved address to be `ipaddress.ip_address(a).is_global`, and also handles `ipv4_mapped`
  - manual redirect handling that re-checks the guard on each hop

  Make T009 pass.
- [x] T017 [P] Implement `apps/api/server/errors.py`. It defines the `ApiError` body `{ "error": { "code", "message" } }`. It also registers handlers for `RequestValidationError` (body is not JSON → 400), `HTTPException`, and any unexpected `Exception` (500, generic message, full details logged with `logging.exception`, and never returned)
- [x] T018 Implement `apps/api/server/main.py`. It contains:
  - a FastAPI app with `docs_url="/api/docs"` and `openapi_url="/api/openapi.json"`
  - a `slowapi` Limiter keyed on client IP, using the limits in [contracts/http-api.md](contracts/http-api.md): "run 20/min, validate 60/min, GET 120/min"
  - middleware that rejects bodies over 256 KB with 413
  - CORS that allows only the origin from env `PHANTOM_WEB_ORIGIN` (default `http://localhost:5173`)
  - a shared `httpx.AsyncClient` created in the lifespan and closed on shutdown
  - the error handlers from T017

**Checkpoint**: Foundational tests are green, `uv run fastapi dev apps/api/server/main.py` serves `/api/docs`, and the schema check passes.

---

## Phase 3: User Story 1 - Run a pipe and get combined results (Priority: P1) 🎯 MVP

**Goal**: A valid pipe with feed/JSON/CSV sources and all six operators runs and returns a correct, normalized output list.

**Independent Test**: `POST /api/pipes/run` with an inline pipe RSS source → filter(contains "AI") → sort(published desc) → limit 10 → output, with `respx` serving `fixtures/hn_frontpage.rss`. The output has ≤ 10 items, every title contains "AI" (case-insensitive), and items are newest first (spec US1 scenarios 1–3).

### Tests for User Story 1 (write first, must fail)

- [x] T019 [P] [US1] Add recorded fixtures to `apps/api/tests/fixtures/`. Each is small (5–20 records) and hand-trimmed from the real sources in research R8:
  - `hn_frontpage.rss` (RSS 2.0)
  - `arxiv_cs_ai.atom` (Atom)
  - `usgs_all_day.geojson` (items under `features`, `properties.time` in epoch ms, `properties.mag`)
  - `usgs_all_week.csv` (columns `time,latitude,longitude,depth,mag,place,…`)
  - `malformed.html`, an HTML page returned where a feed was expected
- [x] T020 [P] [US1] Write property tests for filter in `apps/api/tests/property/test_filter_props.py`. Use a Hypothesis `items()` strategy in `apps/api/tests/property/strategies.py` (random titles, links, optional datetimes, and `extra` dicts with str/int/float/bool/None values). Assert:
  - "filter(x) ⊆ x keeping relative order"
  - `len ≤ len(x)`
  - items are unchanged (identity)
  - idempotent
  - `filter(x) + filter_negated(x)` equals, as a multiset, the items of `x` on which the field is not missing (items missing the field are excluded from both)

  Cover contains, regex, and dateBetween, and check that a field missing on an item never matches, with or without `negate`.
- [x] T021 [P] [US1] Write property tests for sort in `apps/api/tests/property/test_sort_props.py`. Assert:
  - the output is a permutation of the input
  - idempotent
  - stable (equal keys keep their input order)
  - items missing the field form a suffix in both asc and desc
  - on items with distinct, non-missing keys, desc is the reverse of asc
- [x] T022 [P] [US1] Write property tests for dedupe in `apps/api/tests/property/test_dedupe_props.py`. Assert:
  - the output is a subset of the input in the same order
  - `dedupe(dedupe(x)) == dedupe(x)`
  - there are no two items with an equal non-missing key (text compared after trimming and case-folding)
  - the first occurrence is kept
  - every item missing the key is kept
- [x] T023 [P] [US1] Write property tests for limit and merge in `apps/api/tests/property/test_limit_merge_props.py`. Assert:
  - `len(limit_n(x)) == min(n, len(x))`
  - `limit_n(x)` is a prefix of `x`
  - `limit_n(limit_m(x)) == limit_min(n,m)(x)`
  - `len(merge(a,b)) == len(a)+len(b)`
  - `merge(a, []) == a`
  - merge concatenates in input order
- [x] T024 [P] [US1] Write property tests for map in `apps/api/tests/property/test_map_props.py`. Assert:
  - count and order are kept
  - `rename a→b` then `rename b→a` restores the item when `b` was absent
  - renaming into `title` sets the standard field
  - `remove` on a standard field resets it
  - the input is never mutated
- [x] T024a [P] [US1] Write a shared property test in `apps/api/tests/property/test_all_ops_props.py`. For every operator in the `OPERATORS` registry with a random valid config, assert:
  - it is deterministic: two calls give equal output
  - the input list and its items are unchanged afterwards (compare against a deep copy taken first) (FR-017)
- [x] T025 [P] [US1] Write unit tests for normalization in `apps/api/tests/unit/test_normalize.py`. Assert:
  - each fixture (RSS, Atom, GeoJSON with `itemsPath="features"` and field paths `properties.title`, `properties.url`, `properties.time`, CSV with default mapping plus an alias `time→published`) produces Items with the 4 standard fields of the correct types
  - other keys become flat `extra` keys
  - `extraPaths` lifts a nested value (`properties.mag`) into a flat extra key
  - 501 records produce exactly 500 Items and `truncated=True`, while 500 records give `truncated=False` (FR-009)
  - a Hypothesis property: normalizing arbitrary dict records never raises
- [x] T026 [US1] Write an integration test for the runner's happy path in `apps/api/tests/integration/test_runner_happy.py`. Use fake injected sources that return fixed Item lists. Run a merge → filter → dedupe → sort → limit → output pipe and assert the exact output and that each node's `count` is correct. Also assert that a source returning `truncated=True` sets `truncated: true` on that node's report
- [x] T027 [US1] Write an API integration test in `apps/api/tests/integration/test_api_run.py`. Using `TestClient` and `respx` serving `hn_frontpage.rss`, send `POST /api/pipes/run` with `{"pipe": …}` and check the result against the RunResult shape in [contracts/http-api.md](contracts/http-api.md)

### Implementation for User Story 1

- [x] T028 [P] [US1] Implement `apps/api/engine/operators/filter.py` with `filter_items(items, config, *, now) -> list[Item]`. It supports:
  - op `contains`: case-insensitive unless `caseSensitive` is set; non-text values are compared via `str()`
  - op `regex`: compiled with `re2`; case-insensitive by default via the `(?i)` prefix; uses `search` semantics
  - op `dateBetween`: inclusive `from`/`to` via `parse_bound`; the value goes through `normalize_date`
  - `negate`
  - a missing field never matches, and is still excluded when `negate` is set

  Make T020 pass.
- [x] T029 [P] [US1] Implement `apps/api/engine/operators/sort.py` with `sort_items(items, config)`. It splits items into present and missing, sorts the present ones stably by `sort_key` with `reverse` for desc, and appends the missing ones in input order. Make T021 pass
- [x] T030 [P] [US1] Implement `apps/api/engine/operators/dedupe.py` with `dedupe_items(items, config)`. The key is `str(value).strip().casefold()` for text and the raw value otherwise. It keeps the first occurrence, and keeps every item where the field is missing. Make T022 pass
- [x] T031 [P] [US1] Implement `apps/api/engine/operators/limit.py` (`limit_items(items, config)`, returning `items[:count]`) and `apps/api/engine/operators/merge.py` (`merge_items(inputs: list[list[Item]])`, concatenating in order). Make T023 pass
- [x] T032 [P] [US1] Implement `apps/api/engine/operators/map.py` with `map_items(items, config)`. It applies `rename|copy|set|remove` in order with `with_field` and `without_field`. A `rename` from a field the item lacks is a no-op for that item. Make T024 pass
- [x] T033 [US1] Implement the operator registry in `apps/api/engine/operators/__init__.py`. `OPERATORS: Mapping[str, Callable]` maps `filter|sort|dedupe|limit|map|merge|output` to their functions, with `output` as the identity. Each entry has the uniform signature `(inputs: list[list[Item]], config, ctx: RunContext) -> list[Item]`
- [x] T034 [US1] Implement `apps/api/engine/normalize.py`. It provides:
  - `from_feed_entry(entry) -> Item`, which uses `published_parsed`, then `updated_parsed`, and falls back to `published`/`updated` strings; summary comes from `summary`, then `description`
  - `from_record(record: Mapping, fields: FieldMap | None) -> Item`, which resolves dotted paths, applies `extraPaths` (dotted path → flat extra key), applies default aliases (`url`→link, `date|time|pubDate`→published, `description`→summary, case-insensitive), and puts the remaining top-level keys into `extra`
  - a cap of 500 items that returns `(items, truncated: bool)`

  Make T025 pass.
- [x] T035 [P] [US1] Implement `apps/api/sources/feed.py`. `fetch_feed(config, client) -> SourceResult(items, truncated, warnings)` calls `safe_get` and then `feedparser.parse(body.content)`. The bozo rule from research R1 applies: if `bozo` is set and there are 0 entries, raise ParseError("…isn't a valid RSS or Atom feed"); if `bozo` is set and there are entries, add a warning
- [x] T036 [P] [US1] Implement `apps/api/sources/json_source.py`. `fetch_json(config, client)` decodes the JSON safely, follows `itemsPath`, and raises ParseError if the target is not a list. Each record goes through `from_record`
- [x] T037 [P] [US1] Implement `apps/api/sources/csv_source.py`. `fetch_csv(config, client)` decodes with `utf-8-sig`, falling back to `latin-1`, and parses with `csv.DictReader(delimiter=config.delimiter or ",")`. It raises ParseError when there is no header row. Each row goes through `from_record`
- [x] T038 [US1] Implement the source registry in `apps/api/sources/__init__.py`. `SOURCES: Mapping[str, SourceFetcher]` maps `source.feed|source.json|source.csv` to their fetchers, and `SourceFetcher = Callable[[config, httpx.AsyncClient], Awaitable[SourceResult]]`
- [x] T039 [US1] Implement `apps/api/engine/runner.py`. It provides:
  - `async run_pipe(pipe, *, sources: Mapping[str, SourceFetcher], client, now: datetime, source_timeout=10.0, run_deadline=30.0) -> RunResult`
  - the steps: compute `reachable_to_output`, start every reachable source concurrently as an `asyncio` task, then evaluate operators in `topo_order` once their inputs settle
  - a NodeReport for every node: `status`, `count`, `preview` (first 5 items), `durationMs`, `truncated`, `warnings`
  - `startedAt=now`, which is passed to operators through `RunContext`

  The runner does no I/O except through the injected `sources`. Make T026 pass.
- [x] T040 [US1] Implement `apps/api/server/routes_pipes.py` with `POST /api/pipes/run`. The body model accepts exactly one of `pipe` or `pipeId`, and the `pipeId` lookup is wired in US3. It validates the pipe against the JSON schema and calls `graph.find_cycle`; failures return 422 for now, and the full validation arrives in T057. It calls `run_pipe` with the real `SOURCES` and with `now` taken from an injectable FastAPI dependency `get_now()` (defaults to `datetime.now(UTC)`), which tests override with `app.dependency_overrides` so that relative date bounds are deterministic. It returns the RunResult JSON. Register the router in `apps/api/server/main.py`. Make T027 pass

**Checkpoint**: US1 is fully functional and testable on its own. All property tests are green.

---

## Phase 4: User Story 2 - See what each step produces, and where it breaks (Priority: P1)

**Goal**: Per-node previews and error isolation. A broken, slow, or blocked source becomes a friendly per-node error, its downstream nodes treat it as empty, and the run still returns 200.

**Independent Test**: Run a two-source merge pipe where `respx` returns 503 for one source and fixture data for the other. The response is 200; the failed node has `status: "error"` with code `http_status` and a message naming its label; `merge.upstreamErrors == [failed id]`; and the output contains the healthy source's items (spec US2 scenarios 1–3).

### Tests for User Story 2 (write first, must fail)

- [x] T041 [P] [US2] Write integration tests for failure isolation in `apps/api/tests/integration/test_runner_failures.py`, using fake sources. Cover these cases:
  - a source raises `HttpStatus(503)`: error report with the message "Source '<label>' returned 503 Service Unavailable", the merge continues, and `upstreamErrors` is set
  - a source raises an unexpected `RuntimeError`: code `internal`, with a generic message and no exception text in it
  - the only source fails in a chain `src → filter → sort → output`: output `[]`, the run still completes, and `filter`, `sort`, and `output` each have `status: "success"`, `count: 0`, and `upstreamErrors == ["src"]` (the failed root sources, collected transitively)
  - a source hangs longer than `source_timeout`: code `timeout`
  - total time exceeds `run_deadline`: unfinished nodes have code `timeout`
  - two sources each take about 1 s and the total is < 1.5 s (concurrency, FR-022)
  - a node that is not connected to the output: `status: "skipped"`, and its source is never called
- [x] T042 [P] [US2] Write a property test for the runner in `apps/api/tests/property/test_runner_props.py`, over random valid linear and merge pipes with fake sources that randomly succeed or raise. Assert:
  - `run_pipe` never raises
  - every node has exactly one report
  - `len(preview) ≤ 5`
  - `count ≥ len(preview)`
- [x] T043 [P] [US2] Write an API test for source errors in `apps/api/tests/integration/test_api_source_errors.py`. Check these cases:
  - a 404 source: 200 response, `nodes.<id>.error.code == "http_status"`, and a `hint` is present
  - an `http://169.254.169.254/latest/meta-data/` source: `blocked_url`, and `respx` records no call to that host
  - a `malformed.html` body for a feed source: `parse_error`
  - error bodies never contain "Traceback", file paths, or exception class names

### Implementation for User Story 2

- [x] T044 [US2] Create `apps/api/engine/messages.py` with pure functions that build a `NodeError(code, message, hint)` from a `SourceError` or an unexpected exception and a node display name (its `label`, otherwise its `id`). There is one plain-English message and hint per code. Examples:
  - `blocked_url`: hint "Only public http(s) addresses can be summoned"
  - `timeout`: hint "The source took too long; try again or pick a faster feed"
  - `parse_error`: hint "Check that the URL points to a feed/JSON/CSV, not a web page"
  - `internal`: message "Something went wrong in this node", with no details

  Unexpected exceptions are logged server-side with `logging.exception`, including the node id and pipe id.
- [x] T045 [US2] Extend `apps/api/engine/runner.py` with failure isolation:
  - wrap each source task in `asyncio.wait_for(…, source_timeout)`
  - catch `SourceError`, `TimeoutError`, and `Exception` per node, and convert them with `messages.py`
  - an input that failed contributes `[]`
  - `upstreamErrors` is the sorted, de-duplicated union of the input nodes that failed and the `upstreamErrors` of every input, so the failed root sources propagate all the way to the output
  - wrap the whole run in `asyncio.timeout(run_deadline)`; on expiry, cancel pending tasks and mark them `timeout`
  - mark nodes outside `reachable_to_output` as `skipped`, and never start their sources

  Make T041 and T042 pass.
- [x] T046 [US2] Check `apps/api/server/routes_pipes.py` against T043. A node failure must always return 200. Make sure no `SourceError` or exception text reaches the response except through `NodeError.message` and `NodeError.hint`. Make T043 pass

**Checkpoint**: US1 and US2 both work. Running quickstart scenarios S5 and S6 with a mocked or real network behaves as documented.

---

## Phase 5: User Story 3 - Load ready-made example pipes (Priority: P2)

**Goal**: Three example pipes are available on a fresh install and can be run by id.

**Independent Test**: `GET /api/pipes` returns exactly 3 pipes with `example: true`. Running each one by `pipeId`, with `respx` serving the US1 fixtures in place of the real URLs, returns 200 with a non-empty output (spec US3 scenarios 1–3).

### Tests for User Story 3 (write first, must fail)

- [x] T047 [P] [US3] Write a contract test for the examples in `apps/api/tests/contract/test_examples.py`. For each `packages/pipe-schema/examples/*.json`, assert that:
  - it validates against `pipe.schema.json` with `jsonschema` Draft 2020-12
  - `example == true`
  - its `id` equals the file name without the extension
  - together, the 3 files use every source type `source.feed|source.json|source.csv`, both an RSS URL and an Atom URL, every operator `filter|sort|dedupe|limit|map|merge`, and every filter op `contains|regex|dateBetween` (FR-024)
- [x] T048 [P] [US3] Write API tests in `apps/api/tests/integration/test_api_examples.py`. Assert that:
  - `GET /api/pipes` returns 3 summaries sorted by `name`, each with `nodeCount`
  - `GET /api/pipes/tremors-from-below` returns the full document
  - `GET /api/pipes/nope` returns 404 with the message "No pipe named 'nope' haunts this place."
  - `POST /api/pipes/run {"pipeId": …}` for each example, with fixtures mocked at the example URLs, returns a non-empty output. Override the `get_now` dependency to a fixed instant within 3 days after the newest record in `usgs_all_week.csv`, so that the `-P3D` filter in *Restless Earth Ledger* stays deterministic
  - `POST /run` with both `pipe` and `pipeId`, or with neither, returns 422

### Implementation for User Story 3

- [x] T049 [P] [US3] Create `packages/pipe-schema/examples/graveyard-shift-ai-news.json` from research R8 and the abridged example in [contracts/pipe-document.md](contracts/pipe-document.md). It uses `hnrss.org/frontpage` (RSS) and `rss.arxiv.org/atom/cs.AI` (Atom), then merge → regex filter → dedupe(link) → sort(published desc) → limit 10 → output. Description: "Whispers of AI from the night-shift tech crypts."
- [x] T050 [P] [US3] Create `packages/pipe-schema/examples/tremors-from-below.json`. It uses the source `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson` with `itemsPath: "features"` and fields `title: "properties.title"`, `link: "properties.url"`, `published: "properties.time"`, then map (`rename mag→magnitude`, `set omen="tremor"`) → sort(magnitude desc) → limit 10 → output. The config also sets `"extraPaths": {"mag": "properties.mag", "place": "properties.place"}`, so that the nested values become flat extra fields. Description: "The earth stirs — today's strongest quakes."
- [x] T051 [P] [US3] Create `packages/pipe-schema/examples/restless-earth-ledger.json`. It uses the source `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.csv` (CSV, default mapping, with `time` → published via alias), then filter(`place` contains `Alaska`) → filter(`published` dateBetween `from: "-P3D"`) → sort(published desc) → limit 15 → output. Description: "A week of seismic omens near haunted coasts."
- [x] T052 [US3] Implement `apps/api/server/examples.py`. `load_examples(dir) -> dict[str, Pipe]` reads `packages/pipe-schema/examples/*.json` once at startup. The path comes from env `PHANTOM_EXAMPLES_DIR`, defaulting to the path relative to the repo. Each file is validated against the schema, and startup fails fast with a clear log message if any file is invalid
- [x] T053 [US3] Add `GET /api/pipes` and `GET /api/pipes/{id}` to `apps/api/server/routes_pipes.py`, and wire `pipeId` lookup into `POST /api/pipes/run` (404 for an unknown id). Load the examples in the `apps/api/server/main.py` lifespan. Make T047 and T048 pass

**Checkpoint**: US1–US3 work. Quickstart S1–S4 pass against the fixtures.

---

## Phase 6: User Story 4 - Get clear feedback on an invalid pipe (Priority: P2)

**Goal**: An invalid pipe is rejected before any fetch, and the response lists every issue with its code and node.

**Independent Test**: Send each broken document in a parametrized set (cycle, self-loop, unknown edge endpoint, duplicate node id, duplicate edge, wrong arity, 0 or 2 output nodes, invalid regex, regex > 500 chars, invalid date bound, `from` > `to`, unknown `schemaVersion`) to `POST /api/pipes/validate`, and expect `valid: false` with the expected `code` and `nodeId`. Running any of them returns 422, and `respx` records 0 calls (spec US4 scenarios 1–3, SC-003).

### Tests for User Story 4 (write first, must fail)

- [x] T054 [P] [US4] Write unit tests for validation in `apps/api/tests/unit/test_validate.py`. Parametrize over the codes in [data-model.md § Validation Issue](data-model.md#validation-issue-pre-run): `schema`, `duplicate_node`, `unknown_node`, `duplicate_edge`, `self_loop`, `cycle` (the message lists the node ids in the cycle), `arity` ("source.* exactly 0; merge ≥ 2; filter, sort, dedupe, limit, map, output exactly 1"), `output_count`, `invalid_regex`, `invalid_date`. Also assert that all issues are collected in one pass, not stopped at the first, and that every example pipe returns no issues. Include readable-message cases (FR-002):
  - an unknown `type: "teleport"` gives one `schema` issue whose message names the node and lists the allowed types, never "is not valid under any of the given schemas"
  - a `limit` with `count: -1` gives one `schema` issue at `/nodes/<i>/config/count` that names the node
- [x] T055 [P] [US4] Write API tests for validation in `apps/api/tests/integration/test_api_validate.py`. Assert that:
  - `POST /api/pipes/validate` returns 200 with `{valid, issues}`
  - `POST /api/pipes/run` with an invalid pipe returns 422 with `error.code == "invalid_pipe"` and `issues`, and no `respx` route is called (FR-003)
  - a body over 256 KB returns 413
  - a body that is not JSON returns 400

### Implementation for User Story 4

- [x] T056 [US4] Implement `apps/api/engine/validate.py`. `validate_pipe(doc: Mapping) -> list[ValidationIssue]` works as follows:
  1. Run the JSON Schema check in two steps, so that messages stay readable (FR-002):
     - validate the document envelope and each node's `id` and `type`; an unknown `type` gives a message that lists the allowed types
     - validate each node's `config` against only the schema branch for its `type` (`$defs/<type>Config`), never against the whole `oneOf`

     Use `jsonschema.Draft202012Validator(...).iter_errors`, and map each error to code `schema` with a JSON Pointer `path` and the `nodeId`.
  2. If the structure is valid, continue with graph checks via `graph.py`, then regex compilation with `re2`, enforcing the 500-char cap.
  3. Check date bounds via `parse_bound`, including `from` ≤ `to` when both are absolute.

  Pure, and never raises on any JSON input. Make T054 pass.
- [x] T057 [US4] Add `POST /api/pipes/validate` to `apps/api/server/routes_pipes.py`. Make `POST /api/pipes/run` call `validate_pipe` first and return 422 `invalid_pipe` with `issues` before any source runs, replacing the structural-only check from T040. Make T055 pass

**Checkpoint**: All 4 stories work independently. Quickstart S7–S9 pass.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T058 [P] Write a rate-limit test in `apps/api/tests/integration/test_rate_limit.py`. The 21st `POST /api/pipes/run` within a minute from the same client returns 429 with an `error` body (quickstart S10). Reset the limiter storage between tests
- [x] T059 [P] Write a performance check in `apps/api/tests/integration/test_performance.py`. Each operator on 2,000 generated items finishes in < 250 ms, and each example pipe run with mocked sources finishes in < 1 s (supports SC-001)
- [x] T060 [P] Write a contract test for the run result in `apps/api/tests/contract/test_run_result_shape.py`. A RunResult and NodeReport from a real run contain exactly the fields in [contracts/http-api.md](contracts/http-api.md) (`status ∈ {success,error,skipped}`, `error.code` from the documented set) and nothing else
- [x] T061 Run the full gate from [quickstart.md](quickstart.md) §1: `uv run ruff check apps/api`, `uv run mypy apps/api/engine`, `uv run pytest apps/api/tests -q --cov=engine --cov=sources --cov-fail-under=80`, and `uv run python -m engine.schema_check`. Fix any failures in the code, not in the tests
- [x] T062 Run quickstart §3 scenarios S1–S10 manually against the live sources via `/api/docs`. Record the results and any source that is down in `specs/001-pipe-engine/quickstart.md` under a new "Last verified" line
- [x] T063 [P] Update `docs/DEMO_SCRIPT.md` with the engine-slice demo: run Graveyard Shift AI News, then break the `hn` URL and show the cursed-node error (Constitution workflow gate 4)
- [x] T064 [P] Append the notable Kiro or Claude moments from this feature (spec → plan → tasks flow, property tests catching bugs) to `docs/KIRO_USAGE.md`
- [x] T065 Re-sync the Kiro mirror created in T000 in `.kiro/specs/pipe-engine/`. Update `design.md` and `tasks.md` for anything that changed during implementation, and make sure every completed task is ticked in both `specs/001-pipe-engine/tasks.md` and `.kiro/specs/pipe-engine/tasks.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T000 (the Kiro mirror) comes first, before any code is written.
- **Foundational (Phase 2)**: depends on Setup. Blocks every story.
- **US1 (Phase 3)**: depends on Foundational. This is the MVP.
- **US2 (Phase 4)**: depends on US1's runner (T039) and sources (T035–T038).
- **US3 (Phase 5)**: depends on US1 (it runs pipes). Its example files (T049–T051) and contract test (T047) can start as soon as T010 is done.
- **US4 (Phase 6)**: depends on Foundational only (T010, T012, T015). It can run in parallel with US1–US3. T057 touches `routes_pipes.py`, so it must come after T040.
- **Polish (Phase 7)**: depends on every story being complete.

### User Story Dependencies

```
Setup → Foundational ─┬─▶ US1 ─┬─▶ US2
                      │        └─▶ US3
                      └─▶ US4 (validate.py)  ──(T057 after T040)
```

### Within Each User Story

- Tests are written first and MUST fail, then the implementation makes them pass.
- Order: fixtures → operators and normalization → sources → runner → routes.
- Commit after each task or logical group, using Conventional Commits, e.g. `feat(engine): add dedupe operator`.

### Parallel Opportunities

- Setup: T003, T004, and T005 run in parallel after T002.
- Foundational: the tests T006–T009 run in parallel, and so do T011 and T017.
- US1: the tests T019–T025, including T024a, all run in parallel, the operators T028–T032 all run in parallel (one file each), and the sources T035–T037 run in parallel.
- US2: T041–T043 run in parallel.
- US3: T047–T051 run in parallel.
- US4: T054 and T055 run in parallel. The whole of US4 can be built alongside US1.
- Polish: T058–T060, T063, and T064 run in parallel.

---

## Parallel Example: User Story 1

```bash
# Property tests, together (each one must fail first):
T020 tests/property/test_filter_props.py
T021 tests/property/test_sort_props.py
T022 tests/property/test_dedupe_props.py
T023 tests/property/test_limit_merge_props.py
T024 tests/property/test_map_props.py
T024a tests/property/test_all_ops_props.py

# Then the operators, together (one file each):
T028 engine/operators/filter.py
T029 engine/operators/sort.py
T030 engine/operators/dedupe.py
T031 engine/operators/limit.py + merge.py
T032 engine/operators/map.py

# Then the sources, together:
T035 sources/feed.py
T036 sources/json_source.py
T037 sources/csv_source.py
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 Setup → Phase 2 Foundational.
2. Phase 3 US1 → **stop and validate**: run an inline pipe via `/api/docs` and check that the property tests are green.

### Incremental Delivery

1. Add US2 (error isolation): this makes the "cursed source" demo moment possible.
2. Add US3 (the examples): this meets the requirement that judges see pipes on their first visit.
3. Add US4 (validation): the `seance-medium` feature needs it to repair AI-generated pipes.
4. Polish: run the gate, verify the quickstart, update the demo script, and mirror to Kiro.

### Parallel Team Strategy

After Foundational, developer A takes US1 → US2 → US3 while developer B takes US4. They
merge at T057.

---

## Notes

- `source.json.extraPaths` was added to data-model.md while writing these tasks.
  Without it, a nested field such as `properties.mag` would be lost.
- Never weaken a property to make a test pass. Fix the operator instead (Kiro hook
  `engine-property-tests`).
- Keep `engine/` free of I/O: no `httpx`, no `open()`, and no `datetime.now()`. "Now"
  is always injected.

---

## Phase 8: Security hardening (from the security review)

- [x] T066 [US2] Close the DNS rebinding gap in `apps/api/sources/http.py`: `GuardedBackend` and `GuardedTransport` connect only to vetted addresses and connect to the vetted IP. Tests in `apps/api/tests/unit/test_guarded_transport.py` use a real loopback server (marker `real_network`)
- [x] T067 [US2] Cap in-flight fetches with a process-wide semaphore (`FetchContext.limiter`, 20), tested in `apps/api/tests/unit/test_fetch_limits.py`
- [x] T068 [US4] Reject pipes with more than 10 source nodes (`too_many_sources`) in `apps/api/engine/validate.py`
- [x] T069 [US2] Fetch sources with identical type and settings once per run in `apps/api/engine/runner.py`; each node still gets an error message that names itself
- [x] T070 [US4] Return 400, not 500, for deeply nested JSON on `POST /api/pipes/validate`
- [x] T071 Record the remaining review items (event-loop blocking, rate-limit key, per-host limit) in `research.md` for a decision before public deployment
- [x] T072 [US1] Run CPU-bound work off the event loop: feed, JSON and CSV parsing in `apps/api/sources/`, the operator phase in `apps/api/engine/runner.py`, and `validate_pipe` in `apps/api/server/routes_pipes.py`, each via `asyncio.to_thread`. Tests in `apps/api/tests/integration/test_event_loop_not_blocked.py` measure the longest pause of the loop
