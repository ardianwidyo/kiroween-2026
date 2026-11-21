# Research: Tombstone Publish

Phase 0 decisions for [plan.md](plan.md). Each entry gives the decision, the rationale, and
the alternatives considered.

## R1. Where published pipes are stored

**Decision**: A single table accessed through **SQLAlchemy Core (async)**. SQLite
(`aiosqlite`) is the default; PostgreSQL (`psycopg`) is used when `DATABASE_URL` is set. The
table is created at startup with `metadata.create_all`, and the store sits behind a small
`PublishedStore` protocol.

**Rationale**:
- `tech.md` already names SQLite for development and PostgreSQL (Cloud SQL / Neon) for
  production.
- A container's own disk does not survive a redeploy, and a published link that vanishes
  would break the demo's closing scene. A hosted PostgreSQL does survive.
- One code path means one set of tests, and the portable column types (text, integer,
  timestamp) avoid dialect branches.

**Alternatives considered**:
- **SQLite only.** The simplest, but links are lost whenever the container's disk is
  replaced.
- **Two hand-written stores.** Doubles the code and tests.
- **An ORM with migrations (Alembic).** Too heavy for one table; add it when a second
  schema change appears.
- **Object storage (a JSON file per pipe).** No transactions, so "update only with the
  right key" would need extra care.

## R2. Addresses and manage keys

**Decision**:
- **Pipe id**: 12 characters from the lowercase base32 alphabet (`a–z`, `2–7`), generated
  with `secrets`. That is 60 random bits. The pattern `^[a-z2-7]{12}$` is checked on every
  request before the store is touched. A collision on insert is retried.
- **Manage key**: `secrets.token_urlsafe(24)` (192 bits), shown to the publisher once.
- **At rest**: only the SHA-256 digest of the key is stored. The key is random and long, so a
  plain digest is enough and no slow password hash is needed. Comparison uses
  `hmac.compare_digest`.

**Rationale**: Ids must be hard to guess (spec edge case) and safe in a URL, with no `.`,
`-` or `_` that could be confused with the `.json` and `.rss` suffixes. A leaked database
must not reveal keys.

**Alternatives considered**: Sequential ids (guessable, rejected by the spec); UUIDs (longer
than needed, with hyphens); storing the key (a database leak would let anyone unpublish).

## R3. Routes and how the page, the feeds and the API fit together

**Decision**:

| Address | Served by | Notes |
|---|---|---|
| `/p/{id}.json` | FastAPI route | Public feed (FR-009) |
| `/p/{id}.rss` | FastAPI route | Public feed (FR-010) |
| `/p/{id}` | The web app (SPA) | Share page; the server falls back to `index.html` |
| `POST /api/published` | FastAPI | Publish |
| `GET /api/published/{id}` | FastAPI | Definition and metadata for the page |
| `POST /api/published/{id}/run` | FastAPI | Run for the share page's button |
| `PUT /api/published/{id}` | FastAPI | Update (needs the manage key) |
| `DELETE /api/published/{id}` | FastAPI | Unpublish (needs the manage key) |

In development the Vite dev server already falls back to `index.html`, and gets one proxy
rule for `^/p/[a-z2-7]{12}\.(json|rss)$` so that the two feed paths reach the API.

The manage key travels in an `X-Manage-Key` header, never in the URL, so it does not end up
in logs or browser history.

**Rationale**: The spec fixes the three public shapes. Everything else stays under `/api`
like the existing endpoints, which keeps the CORS and body-size rules in one place.

**Alternatives considered**: Putting the page under `/api` (breaks the requested `/p/{id}`
address); a path-based manage key (leaks into logs).

## R4. Feed freshness and "one round of fetching" (SC-003)

**Decision**: A **snapshot cache** in memory.
- Key: `(pipe id, version)`; value: the run result and the time it was produced.
- Lifetime: **4 minutes** from `producedAt`. With the feeds' `Cache-Control: max-age=60` (R14) a
  reader never holds a result older than 5 minutes, which is the freshness window of FR-011.
- **Single-flight**: when several readers arrive while a snapshot is being produced, they
  wait for that one run (one `asyncio.Future` per key).
- A global semaphore of 4 limits how many *uncached* runs go on at once.
- Update and Unpublish drop the entry.

Both feeds and the share page's Run read this one cache, so JSON, RSS and the page agree
(SC-002).

**Rationale**: It meets "100 readers, at most one round of fetching" and protects the
sources and the server. Being in memory, it adds no storage and no privacy concern.

**Alternatives considered**: A per-request run (a feed reader polling every minute would hit
the sources every time); caching in the database (a stale-data and privacy surface, and
writes on reads); an external cache (new infrastructure, constitution V).

**Accepted limit**: With several instances each has its own cache, so the fetch count
multiplies by the number of instances. The demo runs one.

## R5. What Run on the share page does

**Decision**: The Run button calls `POST /api/published/{id}/run`, which reads the same
snapshot (R4) and returns the full per-node report plus `producedAt` and `ageSeconds`. The
page shows "as of N seconds ago". It does not bypass the cache.

**Rationale**: A public page with a fresh-run button would let any visitor trigger new
fetching at will. A result at most 5 minutes old is the same freshness promise the feeds
make.

**Alternatives considered**: A "run fresh" button (abuse surface, and the existing run limit
is per visitor, not per pipe); running through the existing `POST /api/pipes/run` with the
definition (it would work, but would skip the cache and the cap).

## R6. Shape of the JSON feed and the failure rules

**Decision**: See [contracts/feeds.md](contracts/feeds.md). In short:
- `200` with `{pipe, producedAt, itemCount, truncated, items, failedSources}`.
- Items are the engine's own item JSON (`title`, `link`, `published`, `summary`, `extra`),
  cut to 100. A `link` that is not an `http` or `https` address is served as `null` (FR-014, SC-006).
- **Partial failure**: `200`, the healthy items, and `failedSources` listing `nodeId`,
  `label` and a plain message.
- **Empty output with healthy sources**: `200` with an empty list.
- **Every source failed**: `503` with `Retry-After` and a plain message (FR-012). A pipe has
  "every source failed" when it has at least one source and every source node reports an
  error.
- **Unknown, unpublished, expired**: one answer, `404`, with the same body in every case.

**Rationale**: A feed reader keeps its old items when it sees a non-200 response, which is
what we want when nothing could be fetched. One `404` for all three "gone" cases reveals
nothing about whether an id ever existed.

**Alternatives considered**: `410 Gone` for unpublished (it would reveal that the id existed);
`200` with an empty feed when everything failed (a feed reader would replace good items with
nothing).

## R7. Producing the RSS

**Decision**: Build RSS 2.0 with the standard library's `xml.etree.ElementTree`, which
escapes text itself. Before that, remove characters that are not allowed in XML 1.0.
- **Channel**: title and description from the pipe, `link` to the share page,
  `lastBuildDate` from `producedAt`, a `generator`.
- **Item**: `title`, `description` (the summary), `pubDate` in RFC 822 form, a `guid`, and a
  `link` only when the item link is an `http` or `https` address.
- **`guid`**: `isPermaLink="false"`, set to a SHA-1 digest of the link and title, so that it is
  stable between runs and feed readers do not show duplicates.

**Rationale**: The format is small and fixed, so a feed library would add a dependency for
no gain (YAGNI). Letting the XML library do the escaping makes "never markup" true by
construction (SC-006).

**Alternatives considered**: `feedgen` or `rfeed` (a new dependency); hand-built strings
(escaping bugs); Atom (RSS was asked for).

**Verification**: `feedparser` reads every generated feed back in tests and must report no
errors. An independent validator (the W3C feed validator) is run by hand once and recorded
in the quickstart, since it is an online service.

## R8. Rate limits

**Decision**: Reuse the existing `slowapi` limiter, which counts per client address in
memory.
- `POST /api/published`: **10/hour** (`PUBLISH_LIMIT`).
- Feeds: **60/minute** (`FEED_LIMIT`). Cached answers are cheap, and feed readers poll
  slowly.
- `GET /api/published/{id}`: the existing read limit (120/minute).
- The share page's Run: the existing run limit (20/minute).
- Update and Unpublish: **30/hour**, to slow down key guessing.
- A limited reader gets the existing friendly 429 with `Retry-After` and
  `retryAfterSeconds`.

**Rationale**: No new mechanism. The limiter keeps only counts, never who read what
(FR-029).

**Accepted limit**: Behind a shared proxy all visitors can share one address, as for the
existing limits. Fix at deploy time by trusting the platform's forwarded-for header.

## R9. Retention

**Decision**: `last_opened_at` is set on publish and is refreshed when a feed or the page
is opened, but only if the stored value is more than an hour old (so a busy feed does not
cause a write per read). A background task runs at startup and every hour and deletes rows
whose `last_opened_at` is older than 90 days.

**Rationale**: It meets "removed after 90 days unopened" with no scheduler library and a
single indexed delete. Throttling the update avoids turning reads into writes.

**Alternatives considered**: A database-side scheduler (not portable between SQLite and
PostgreSQL); never deleting (storage grows without bound); deleting by age since publishing
(would remove pipes that are still read).

## R10. Share page: how it is built

**Decision**:
- `main.tsx` chooses the root component by path: `^/p/([a-z2-7]{12})$` renders `SharePage`,
  anything else renders `App`.
- `SharePage` loads the definition with `GET /api/published/{id}`, then puts it into the
  existing editor store with `replaceDocument` (origin `example`, so it is never written to
  the visitor's draft, which is only saved after an edit).
- It renders the existing `PipeCanvas` with `viewOnly`, the existing node cards and status
  badges, and the existing `OutputRegion`.
- Runs go through `sharedRunner.ts`, which calls the share endpoint and fills the existing
  run store.
- `TombstoneCard` gets a `readOnly` flag that replaces Exorcise with the sentence "This page
  is read-only. Open a copy in the editor to fix it."

**Rationale**: It reuses the canvas, the display rules and the plain-text handling, so the
share page looks and reads like the editor without a second implementation (SC-006 holds
for both).

**Alternatives considered**: A router library (two screens do not justify one); a separate
read-only canvas component (duplicates node display and its tests); server-rendered HTML
(a second rendering path with its own escaping rules).

## R11. The editor remembers which published pipe it is

**Decision**:
- Manage keys are kept in `localStorage` under `phantom-pipes:keys:v1`, as a map from
  published id to key. Every read and write is wrapped in try/catch, because storage can be
  blocked.
- The editor store gets `published: {id: string} | null` for the current document. It is set
  when the user publishes, cleared by `replaceDocument` for anything except restoring the
  draft, and saved in the draft envelope as an optional `published` field. The key is looked
  up by id and is never copied into the draft or into an exported file.
- If the storage is blocked, the key is shown once in the dialog and the editor says that it
  could not be kept (spec edge case).

**Rationale**: It matches "this browser can update and unpublish" without accounts, and the
envelope change is optional and backward compatible (older drafts have no field).

**Alternatives considered**: Putting the key in the draft (it would be exported with the
pipe); a cookie (sent with every request for no reason).

## R12. Open a copy in the editor

**Decision**: The share page links to `/?copy={id}`. On load, `App` reads the parameter,
removes it with `history.replaceState`, fetches the definition, and loads it through the
same path as Import: if the visitor has work to lose, the existing replace confirmation is
shown first. The copy has no `published` link, so Update and Unpublish do not apply to it.

**Rationale**: It reuses the import path and the confirmation, so no second flow has to be
built or tested.

**Alternatives considered**: Putting the pipe in the URL (long, and over the size limits);
an Export file download (extra steps for the visitor).

## R13. Serving the built web app

**Decision**: `server/static.py` mounts `apps/web/dist` when `PHANTOM_WEB_DIST` (default
`apps/web/dist`) exists. Every `GET` that is not under `/api` and is not a feed path
returns `index.html`, so `/p/{id}` and `/` both work. Files in `dist/assets` are served as
they are.

**Rationale**: `tech.md` calls for one container serving both. Without this the share link
would only work through the development server.

**Alternatives considered**: A separate static host (the link would need a second domain
or a proxy rule); leaving it to deployment (the feature could not be shown on a public
URL).

## R14. Security of the public endpoints

**Decision**:
- **Fetching.** A feed or a Run triggers fetches from the sources the pipe names. They go
  through the existing guarded transport, which refuses private and internal addresses, so
  a published pipe cannot reach inside the service's network.
- **Abuse.** Per-visitor limits (R8), the snapshot cache and its concurrency cap (R4), and
  the size limit on a published pipe (existing 256 KB body limit) bound the cost.
- **Output.** RSS is escaped by the XML library (R7); JSON carries text only, and non-web links as `null`; the share page shows
  every third-party string as plain text and opens links only on click, in a new tab, and
  only for web addresses (existing helpers).
- **CORS.** The two feed routes answer with `Access-Control-Allow-Origin: *` (FR-016). The
  management endpoints keep the existing single-origin CORS rule.
- **Secrets.** The manage key is only ever in the `X-Manage-Key` header and the owner's
  storage; the database holds its digest; logs hold the pipe id only.
- **Caching headers.** Feeds send `Cache-Control: public, max-age=60`, and every feed answer also sends
  `X-Robots-Tag: noindex` because published pipes are unlisted; error answers send
  `no-store`.

**Rationale**: Each exposed surface has one control, and the existing guards do the heavy
lifting.

## R15. Observability

**Decision**: One structured log line for each publish, update, unpublish and feed answer,
holding the action, the pipe id, the outcome and the duration. Never the pipe definition, the
manage key or any item text.

**Rationale**: It is enough to see problems and costs, and it follows FR-029.

## R16. Why not `/p/{id}.json` as the pipe definition

**Decision**: The JSON feed carries results, not the definition (spec assumption). The
definition is available through `GET /api/published/{id}` (used by the share page and "Open a
copy"), which is not part of the public contract that third parties should rely on.

**Rationale**: "A JSON endpoint anyone can use" is a data feed. Exposing the definition as
the public feed would make third parties depend on an internal format.
