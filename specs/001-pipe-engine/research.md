# Research: Phantom Pipes Pipeline Engine

Phase 0 decisions. Every unknown from the Technical Context is resolved here.

## R1. Feed parsing (RSS + Atom)

- **Decision**: Use `feedparser` behind a single `source.feed` node type that accepts
  both RSS and Atom. The engine fetches the bytes and passes them to
  `feedparser.parse(bytes)`; feedparser never fetches the URL itself.
- **Rationale**: feedparser is mature and handles both formats, many date formats, and
  malformed feeds. Passing it bytes keeps network control (SSRF, timeouts) in
  `sources/http.py`. feedparser does not resolve external XML entities, which avoids
  XXE.
- **Alternatives**:
  - Rejected: `atoma` (strict, chokes on real-world feeds).
  - Rejected: a hand-rolled ElementTree parser (fragile).
  - Rejected: separate `rss` and `atom` node types (users don't know which format a
    feed uses).
- **Parse-error rule**: a `bozo` result that also has zero entries is reported as a
  `parse_error`. A `bozo` result that still has entries is accepted, with a warning.

## R2. HTTP fetching and SSRF protection (FR-009, FR-010)

- **Decision**: Use `httpx.AsyncClient` with `follow_redirects=False`, and follow up to
  3 redirects manually so that each hop is validated. The guard runs on every hop:
  1. Only `http` and `https` schemes are allowed.
  2. The host is resolved with `getaddrinfo`.
  3. The request is rejected unless **every** resolved address is `is_global`, which
     blocks private, loopback, link-local, multicast, and reserved addresses,
     including IPv4-mapped IPv6.

  Each fetch is also capped:
  - The response is streamed and aborted beyond 5 MB.
  - The timeout is 10 s.
  - The User-Agent is the generic `PhantomPipes/0.1`.
- **Rationale**: This blocks the common SSRF vectors, such as cloud metadata at
  `169.254.169.254`, `localhost`, and internal hosts reached through redirects, without
  adding a proxy service.
- **Residual risk**: DNS rebinding between the guard's lookup and the connection.
  Mitigation: the container on Cloud Run has no private VPC attached. A follow-up task
  could pin the connection to the vetted IP address with a custom transport.
- **Alternatives**:
  - Rejected: an egress proxy such as smokescreen (extra infrastructure, against
    Principle V).
  - Rejected: an allow-list of domains (too restrictive for user-built pipes).

## R3. Date normalization (FR-008)

- **Decision**: `normalize_date(value) -> datetime | None` returns a timezone-aware UTC
  datetime, and the API serializes it as ISO 8601 with a trailing `Z`. It handles:
  - feedparser's `*_parsed` struct_time
  - ISO 8601 strings
  - RFC 822 strings
  - other strings, via `dateutil.parser.parse` with `fuzzy=False`
  - numeric epoch values: if the value is greater than 10^11 it is milliseconds,
    otherwise seconds (USGS uses ms)

  A naive datetime is assumed to be UTC. Any failure returns `None`.
- **Rationale**: This covers every format the example sources use. `None` instead of
  raising satisfies the spec's rule that an unparseable date is left empty without
  failing the node.
- **Alternatives**:
  - Rejected: `pendulum` (heavier, no added value here).
  - Rejected: strict ISO-only parsing (fails on RSS).

## R4. Safe regular expressions

- **Decision**: Compile user-supplied patterns with `google-re2` (the `re2` module).
  An invalid pattern is reported as a validation error, before any fetch. Patterns are
  limited to 500 characters. Matching is always case-insensitive by default, with an
  option to make it case-sensitive.
- **Rationale**: User and AI-generated regexes run on the server. Python's `re` can
  backtrack catastrophically (ReDoS), and a timeout-based mitigation would make the
  operator non-deterministic, violating Constitution III. RE2 is linear-time and
  deterministic. Wheels exist for CPython 3.12 on Linux, macOS, and Windows.
- **Alternatives**:
  - Rejected: `regex` with `timeout=` (non-deterministic).
  - Rejected: `re` with a length cap only (still exploitable).
- **Trade-off**: RE2 has no backreferences or lookaround. This is acceptable for title
  and summary matching, and is documented in the schema description.

## R5. Concurrency and run deadline (FR-019, FR-021, FR-022)

- **Decision**: The runner works as follows:
  1. Compute a topological order over the nodes that can reach the output.
  2. Start every source as an `asyncio` task at once, each wrapped in
     `asyncio.wait_for(…, 10 s)`.
  3. Evaluate operators in topological order as their inputs complete. Operators are
     synchronous and pure.
  4. Wrap the whole run in `asyncio.timeout(30 s)`. When the deadline passes, mark
     unfinished nodes `error/timeout` and let downstream nodes treat them as empty.

  Each node's exceptions are caught and converted to a NodeReport error.
- **Rationale**: Total time is close to that of the slowest source (FR-022). A failure
  cannot escape its node (FR-019). Operators stay testable without async.
- **Alternatives**:
  - Rejected: running sources one after another (slow).
  - Rejected: a thread pool (unnecessary, since httpx is async).
  - Rejected: a task-queue system (over-engineered).

## R6. Item representation and field lookup

- **Decision**: An `Item` is a frozen dataclass with these fields:
  - `title: str`
  - `link: str`
  - `published: datetime | None`
  - `summary: str`
  - `extra: Mapping[str, JSONValue]`, a read-only `MappingProxyType`

  A field name such as `title` resolves to a standard field first, then to a key in
  `extra`. A dotted path such as `properties.mag` is used **only** in source mappings,
  to read nested source JSON. After normalization, extra fields are flat top-level
  keys. Operators return new Items and never mutate their input.
- **Rationale**: Immutability is required by the user's coding rules and makes property
  tests reliable. Flat extra fields keep filter/sort settings simple for
  non-technical users and the AI.
- **Value comparison for sort**: each value is ranked by type: `datetime` <
  number < text (compared case-folded) < bool. A string that parses as a finite number
  after trimming counts as a number, because CSV values are always strings. A missing or null value always sorts
  last, in both directions. Sorting uses Python's stable `sorted`, with
  `reverse=True` for descending, and missing values are appended afterwards.
- **Alternatives**: Rejected: Pydantic models for every Item (slower, and frozen
  Pydantic models are awkward to copy and update).

## R7. Schema as single source of truth (FR-004)

- **Decision**: `packages/pipe-schema/pipe.schema.json` is written by hand in JSON
  Schema 2020-12, using a `oneOf` discriminated on `type` for node configs.
  - Python models are generated with `datamodel-code-generator` into
    `engine/schema_models.py`, with a check command that fails CI if the generated file
    is stale.
  - Structural validation uses `jsonschema` (Draft 2020-12).
  - Graph rules that the schema cannot express are checked in `engine/validate.py`:
    cycles, unknown edge endpoints, number of inputs per node, exactly one output, and
    valid regex.
- **Rationale**: This matches `tech.md`'s rule: schema first, with types generated for
  both apps. The schema can also be given directly to the LLM medium later.
- **Alternatives**: Rejected: Pydantic-first with the schema exported from it (the
  TypeScript side would then depend on Python output, and the schema would drift).

## R8. Example pipes and their data sources (FR-023–FR-025)

| Pipe | Sources | Operators used |
|------|---------|----------------|
| **Graveyard Shift AI News**: "Whispers of AI from the night-shift tech crypts" | Hacker News front page (RSS, `hnrss.org/frontpage`) + arXiv cs.AI listing (Atom, `rss.arxiv.org/atom/cs.AI`) | merge → filter (title regex `\b(AI|LLM|agents?)\b`) → dedupe (link) → sort (published desc) → limit 10 |
| **Tremors from Below**: "The earth stirs — today's strongest quakes" | USGS all-day GeoJSON (JSON, `earthquake.usgs.gov/.../all_day.geojson`, items path `features`) | map (rename `mag`→`magnitude`, set `omen`=`"tremor"`) → sort (magnitude desc) → limit 10 |
| **Restless Earth Ledger**: "A week of seismic omens near haunted coasts" | USGS all-week CSV (CSV, `earthquake.usgs.gov/.../all_week.csv`) | filter (`place` contains `Alaska`) → filter (published in the last 3 days, relative bound `-P3D`) → sort (published desc) → limit 15 |

- **Coverage**: all source formats (feed: RSS and Atom; JSON; CSV) and every operator
  type (filter contains / regex / date range, sort, dedupe, limit, map, merge) are
  used at least once.
- **Terms**:
  - USGS data is US-government public domain.
  - arXiv permits RSS/Atom consumption with polite use.
  - hnrss.org is a public RSS mirror of Hacker News.
  - No logos or trademarks are used.
- **Date-range note**: a fixed date would make the example go stale. Instead, the date
  filter accepts either absolute ISO dates or relative bounds (for example `"-P3D"`, an
  ISO 8601 duration relative to the run's start time). The runner injects "now" into operators as a parameter, so they
  stay pure and testable.

## R9. Rate limiting and API hardening

- **Decision**: Use `slowapi` with these limits per client IP:
  - `POST /api/pipes/run`: 20 requests/min.
  - `POST /api/pipes/validate`: 60 requests/min.
  - `GET` endpoints: 120 requests/min.

  The request body is limited to 256 KB, and a pipe to 50 nodes and 100 edges. CORS
  allows only the web app's origin. Errors are generic JSON with no stack traces.
  Detailed logs stay on the server.
- **Rationale**: The run endpoint makes outbound requests on behalf of anonymous users,
  so it must be throttled to prevent abuse, as the user's security rules require for
  every endpoint.
- **Alternatives**: Rejected: an API gateway (extra infrastructure).

## R10. Testing strategy

- **Decision**:
  - **Property tests** (`tests/property/`) use Hypothesis strategies that generate
    Items: random titles, links, optional dates, and extra dicts with mixed types.
    There is one file per operator, asserting the invariants in data-model.md.
  - **Unit tests** cover normalization of each fixture format, date parsing edge
    cases, every validation rule, and the SSRF guard. The guard tests mock DNS through
    an injected resolver.
  - **Integration tests** run the runner with fake sources: one healthy, one that
    raises, one that hangs (cut off by the timeout). API tests use FastAPI's
    `TestClient` and `respx`.
  - **Contract tests** check that each example validates against the schema and that
    generated models are up to date.
  - Coverage gate is 80% or more on `engine/` and `sources/`.
- **Rationale**: This satisfies the constitution's PBT rule and the user's testing
  rules (unit + integration). E2E tests belong to the canvas feature.

## Security review follow-ups (2026-11-16)

A `security-reviewer` pass found no CRITICAL or HIGH issues. SSRF through URL syntax,
redirects, response size and decompression is closed.

**Fixed after the review**

- LOW: deeply nested JSON on `/validate` returned 500; now 400.
- MEDIUM, DNS rebinding: `sources/http.py` now has `GuardedBackend` / `GuardedTransport`.
  The connection layer resolves the host itself, refuses unless every address is public,
  and connects to the vetted IP, so a DNS answer that changes between "look up" and
  "connect" cannot reach an internal address. TLS still verifies the certificate against the
  host name (checked live: an expired certificate is rejected). Tested with a real loopback
  server. Environment proxies are disabled (`trust_env=False`) because they would bypass it.
- MEDIUM, amplification: at most 10 source nodes per pipe (`too_many_sources`), sources with
  identical settings are fetched once per run, and a process-wide semaphore caps in-flight
  fetches at 20.

- MEDIUM, event-loop blocking: parsing (`feedparser`, JSON, CSV), `validate_pipe` and the
  operators now run in worker threads (`asyncio.to_thread`). Measured on real data: a
  2.3 MB feed used to freeze the loop for 1.73 s and now pauses it at most 42 ms; a 5.2 MB
  JSON file went from 89 ms to 27 ms. Limit: threads share the GIL, and `json.loads` is
  one C call that holds it, so a pathological 5 MB JSON can still pause the loop for tens
  of milliseconds. A process pool would remove that, at the cost of copying data between
  processes. Not needed at this scale.

**Still open**

1. Rate-limit key: `get_remote_address` sees the proxy's address behind Cloud Run, and the
   in-memory limiter is per instance. Fix: key on the trusted `X-Forwarded-For` entry and
   cap instances. Depends on the deployment.
2. No per-host limit: 10 sources may all point at one target.
3. A chunked body over the limit on `/run` returns 400 instead of 413, and `blocked_url`
   versus `fetch_failed` lets a caller probe whether an internal hostname exists.

**Operational note.** `hnrss.org` is sometimes slow: during testing the same URL took
1 to 2 s, 8 s, or timed out at 10 s, and it did so with a plain client too. The first
example pipe depends on it. It degrades to a per-node error, as designed, but plan a
fallback (a different feed, or a cached copy) before the demo video.
