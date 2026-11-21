# Design: Tombstone Publish

Mirrors `specs/004-tombstone-publish/{plan,research,data-model}.md` and `contracts/`. Those
files hold the full detail. This is the summary Kiro works from.

## Architecture

A new `apps/api/publish/` package, two route modules and a static mount in
`apps/api/server/`, and two new web folders. `engine/`, `sources/`, the editor store, the
canvas and the run display are reused.

- **Store.** `PublishedStore` over SQLAlchemy Core (async): SQLite by default
  (`PHANTOM_DB_PATH`), PostgreSQL when `DATABASE_URL` is set. One table, `published_pipes`.
- **Ids and keys.** Id: 12 base32 characters (`^[a-z2-7]{12}$`). Manage key:
  `token_urlsafe(24)`, 32 characters, shown once, stored only as a SHA-256 digest, compared in
  constant time (with a dummy digest for an unknown id).
- **Service.** `PublishService`: `publish`, `open`, `snapshot_of`, `update`, `unpublish`.
  Validation reuses `engine.validate`; a pipe with no source node is refused.
- **Snapshots.** `produce_snapshot` runs the pipe through `engine.runner.run_pipe`.
  `SnapshotCache`: 4 minutes, one in-flight run per `(id, version)`, at most 4 uncached runs
  at once, a failed run is never cached. Feeds, and the share page's Run, read the same
  snapshot.
- **Feeds.** `json_feed.py`, `rss.py` (stdlib `xml.etree`); `routes_feeds.py` serves
  `/p/{id}.json` and `/p/{id}.rss` with the status table of `contracts/feeds.md`.
- **Management.** `routes_publish.py`: publish, get, run, update, unpublish under
  `/api/published`; the key travels in `X-Manage-Key`.
- **Web.** `PublishMenu` in the top bar; `SharePage` for `/p/{id}` (chosen in `main.tsx`),
  rendering the existing canvas in view-only mode; `?copy={id}` in `App.tsx`.

## Key decisions

- **Results, not definitions, are public.** The feeds serve items; the definition is only
  the graph on the share page and the copy action.
- **One "gone" answer.** Never-existed, malformed, unpublished and expired ids give the same
  404; update and unpublish give the same 401 for a wrong key or an unknown id.
- **Snapshots in memory.** No results are stored; the cost of many readers is one run.
- **Reuse over new pieces.** No router library, no feed library, no migration tool.

## Data model (summary)

`published_pipes(id, pipe, key_hash, version, created_at, updated_at, last_opened_at)`.
Snapshot: result, producedAt, items (≤ 100), truncated, failedSources, allSourcesFailed.
Browser: manage keys in `phantom-pipes:keys:v1`; the editor store's `published: {id} | null`,
also in the draft envelope (no key).

## Interfaces

- `POST /api/published` → 201 `{id, manageKey, links, publishedAt}`
- `GET /api/published/{id}`, `POST /api/published/{id}/run`
- `PUT /api/published/{id}`, `DELETE /api/published/{id}` (header `X-Manage-Key`)
- `GET /p/{id}.json`, `GET /p/{id}.rss` (public, any origin, `noindex`)

## Error handling

Plain-English messages with a recovery action. Responses and logs never contain the manage
key, its digest, pipe text or item text. A store that cannot be reached gives 503.

## Correctness Properties (property-based tests)

Hypothesis (API) and fast-check (web):

- **P1** A feed is well-formed XML and JSON for any item text, and no item text becomes markup.
- **P2** Every RSS item link, and every non-null JSON item link, is an `http(s)` address.
- **P3** A feed has at most 100 items, for any output length.
- **P4** An id matches `^[a-z2-7]{12}$` and is unique across many calls.
- **P5** A manage key verifies against its own digest and no other.
- **P6** A wrong key and an unknown id are indistinguishable.
- **P7** 100 simultaneous readers cause one run, and a failed run is not cached.
- **P8** An update changes no other published pipe.
- **P9** `saveKey` and `readKey` never throw, for any stored text and a throwing storage.

## Testing

pytest, Hypothesis, `respx` for sources; store contract tests on SQLite always and on
PostgreSQL when `DATABASE_URL_TEST` is set; Vitest, fast-check and Testing Library; Playwright
with the API mocked plus axe; opt-in live tests for PostgreSQL and real sources.
