# Design: Pipe Engine

Mirrors `specs/001-pipe-engine/{plan,research,data-model}.md` and `contracts/`.

## Architecture

- `packages/pipe-schema/pipe.schema.json` — single source of truth; 3 example pipes in `examples/`.
- `apps/api/engine/` — pure: item, dates, graph, validate, operators/, normalize, runner. No I/O, no clock (now is injected).
- `apps/api/sources/` — all network I/O: safe HTTP (SSRF guard), feed/json/csv fetchers.
- `apps/api/server/` — FastAPI: `/api/pipes`, `/api/pipes/{id}`, `/validate`, `/run`; rate limits; generic errors.

## Key decisions

RSS/Atom via feedparser on bytes; httpx with manual redirect checks; RE2 for user regex; asyncio for concurrent sources with 10 s / 30 s limits; frozen `Item` dataclass.

## Error handling

Every node failure becomes a `NodeError {code, message, hint}`; the run never fails because of one node. `upstreamErrors` propagates failed root sources transitively.

## Correctness Properties (property-based tests, Hypothesis)

| Operator | Property |
|---|---|
| filter | subset keeping order; items unchanged; idempotent; `filter + negated` = items where the field is not missing |
| sort | permutation; idempotent; stable; missing items last |
| dedupe | subset keeping order; idempotent; no equal keys; first kept; missing all kept |
| limit | `len = min(n, len(x))`; prefix; `limit_n(limit_m) = limit_min` |
| map | same count and order; rename round-trip; no mutation |
| merge | length is sum; `merge(a, []) = a`; order |
| all | deterministic; input never mutated |
| normalize | 4 standard fields with right types; UTC or null; never raises |
| runner | never raises; one report per node; `len(preview) ≤ 5`; `count ≥ len(preview)` |

## Implementation notes (as built)

- **Layering.** `engine/errors.py` holds the source error classes and
  `engine/source_types.py` holds `SourceResult` and `RunContext`, so `engine/` never imports
  `sources/`. `sources/http.py` re-exports the errors. Fetchers take `(config, FetchContext)`
  where `FetchContext` is an HTTP client plus a DNS resolver (tests inject the resolver).
- **Generated models.** Built with `--collapse-root-models`. Field names follow the schema
  (`caseSensitive`, `itemsPath`), `from` becomes `from_`, and `copy` becomes `copy_`
  (a Hypothesis test caught the latter).
- **Validation.** `engine/validate.py` checks each node against only its own type's schema
  so messages stay readable. Graph and setting checks run in the same pass as structure
  checks, so every issue is returned together.
- **`upstreamErrors`.** Collected transitively: the failed root sources appear on every
  node downstream of them, up to the output.
- **Missing values.** An absent extra key, a null, or an empty standard field counts as
  missing. Numeric strings (CSV values) compare as numbers.
- **Time.** `now` comes from the `get_now` dependency so relative date bounds
  (`-P3D`) are deterministic in tests.
- **Performance.** RE2 costs about 28 µs per search; the regex filter takes about 55 ms for
  2,000 items. The test budget is 250 ms.
- **Live check (2026-11-16).** All 10 quickstart scenarios passed against the real sources.
  Example runs took 0.7 to 3.0 s.
- **Security hardening (post-review).** `GuardedTransport` validates and pins the address at
  connect time (closes DNS rebinding). At most 10 sources per pipe, identical sources are
  fetched once per run, and a global semaphore caps in-flight fetches at 20. See
  `specs/001-pipe-engine/research.md` for what is still open.
- **Event loop.** Parsing, validation and operators run in worker threads
  (`asyncio.to_thread`), so a large feed no longer freezes other requests (1.73 s down to
  42 ms on a 2.3 MB feed).
