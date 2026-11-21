# Security review: 004-tombstone-publish

**Scope**: `apps/api/publish/`, `apps/api/server/{routes_publish,routes_feeds,feed_headers,static,errors,limits,main}.py`, and the browser side that handles the manage key.
**Method**: the `security-reviewer` agent read the code against the 11 checks below (read-only; it did not run Python, so behaviour claims rest on reading plus the project's own tests). Fixes were then made and tested here.
**Result**: no CRITICAL and no HIGH findings. Two MEDIUM and five LOW. Three were fixed, two are deployment notes, two are accepted.

## The checks

| # | Check | Result |
|---|---|---|
| 1 | Constant-time key check; wrong key, missing key, unknown id and malformed id answer alike | Holds |
| 2 | No id enumeration (identical 404 bytes and headers on every endpoint; 60-bit random ids) | Holds |
| 3 | SSRF through published sources (all fetches use the guarded transport; redirects capped and re-checked) | Holds |
| 4 | CORS: `*` only on the two feed routes; management routes keep the single-origin rule | Holds |
| 5 | No path traversal or disclosure in the static mount | Holds |
| 6 | Size limits, rate limits, cache and concurrency caps | Two MEDIUM (below) |
| 7 | Hostile feed text: RSS escaping, non-web links, share page shows plain text | Holds |
| 8 | What logs contain | LOW (fixed) |
| 9 | Manage key only in `localStorage` and the `X-Manage-Key` header; never in the draft, an export or a URL | Holds |
| 10 | SQL is parameterised (SQLAlchemy Core, one literal `SELECT 1`) | Holds |
| 11 | Anything else | LOW notes |

## Findings and what was done

| ID | Severity | Finding | Outcome |
|---|---|---|---|
| M-1 | MEDIUM | The rate limit keys on the socket peer address. Behind a reverse proxy every visitor shares one bucket; with `--forwarded-allow-ips='*'` the `X-Forwarded-For` header can be spoofed and every limit bypassed. The limiter is also in memory, per process. | **Deployment note**, not code: run uvicorn with `--proxy-headers --forwarded-allow-ips=<the proxy's address>` only, never `*`, and use a shared limiter store before running more than one instance. Recorded in the README's deployment notes for the next feature that adds hosting. |
| M-2 | MEDIUM | The snapshot cache was evicted only by update and unpublish, so expired entries and entries of purged pipes stayed, with no size cap. | **Fixed**: expired entries are removed when a new one is stored, and at most 500 are kept (oldest first). Tests: `test_hardening.py`. The related race (a run finishing just after `drop`) only leaves an unreachable entry, which the cap and expiry now remove. |
| L-1 | LOW | The raw path id was written to log lines; it is caller-controlled, so it could carry line breaks or be very long. | **Fixed**: only a valid 12-character id is logged, anything else as `malformed` (`loggable`). Test with `%0A` in the path. |
| L-2 | LOW | An unexpected error is logged with its traceback, and a pydantic error can include input values from the pipe. | **Accepted**: the existing handler logs the request path and the exception, and this path is only reached after validation has passed. Revisit if the pipe schema ever gains free-text fields on this path. |
| L-3 | LOW | No `X-Content-Type-Options` on feeds, no `Referrer-Policy`. | **Fixed for the feeds** (`nosniff`, `no-referrer`). The single-page app keeps the headers of its host; a CSP is a hosting decision for the deployment feature. |
| L-4 | LOW | `/api/docs` and `/api/openapi.json` are public. | **Accepted**: harmless, and the demo uses `/api/docs`. Disable it in a production deployment. |
| L-5 | LOW | A source that trickles bytes can hold a fetch slot (the 10 s timeout is per read). | **Accepted**: the engine's run deadline and the cap of 20 concurrent fetches and 4 concurrent uncached runs bound the damage; a total deadline per fetch is a candidate for a later change to the shared fetch code (feature 001). |

## Notes (no action)

- A malformed id skips the database read, so it is a little faster than an unknown valid id. That reveals only the id format, which is public, and nothing about which ids exist.
- The unauthenticated run endpoints cost no paid API: they only fetch public sources, bounded by the limits above. The paid endpoint (the séance medium) has its own daily cap.
- The retention loop logs only a count and survives a store error.
- A published pipe's storage is free for any visitor (256 KB each, 10 publishes an hour per address). Retention removes pipes nobody opens for 90 days, and a pipe kept alive by polling stays. A global ceiling on stored pipes is a possible later addition if the service is exposed publicly for long.
