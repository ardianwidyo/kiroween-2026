---

description: "Task list for Tombstone Publish (share a pipe as a link, a feed and a page)"
---

# Tasks: Tombstone Publish (Share a Pipe as a Link, a Feed and a Page)

**Input**: Design documents from `/specs/004-tombstone-publish/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED.
- Constitution III requires property-based tests: Hypothesis for the API, fast-check
  for the web.
- The project rules require TDD, E2E tests for critical flows, and ≥ 80% coverage.
- In every phase, test tasks come first and MUST fail before the implementation
  starts.
- API tests use a temporary SQLite file and `respx` mocks for sources: no test may reach
  the real network or a real database. The opt-in `-m live` tests are the exception.

**Organization**: Tasks are grouped by user story (US1–US5 from spec.md), so each
story can be implemented and tested on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1–US5)
- All paths are relative to the repository root

## Path Conventions

- API: `apps/api/publish/` (new package), `apps/api/server/` (routes, limits, lifespan),
  `apps/api/tests/{unit/publish,property,contract,integration,live}/`
- Web: `apps/web/src/publish/` and `apps/web/src/share/` (new), plus edits to
  `apps/web/src/editor/`, `apps/web/src/components/`, `App.tsx` and `main.tsx`;
  tests in `apps/web/tests/{property,e2e}/`
- Shared schema (read-only): `packages/pipe-schema/pipe.schema.json`
- Engine and sources (read-only): `apps/api/engine/`, `apps/api/sources/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: The Kiro mirror, dependencies, skeletons, fixtures and the dev proxy.

- [x] T001 Mirror this feature to `.kiro/specs/tombstone-publish/` **before any implementation** (Constitution II; `.kiro/steering/spec-workflow.md`):
  - `requirements.md` in EARS format from spec.md (FR-001–FR-031, SC-001–SC-009)
  - `design.md` from plan.md, research.md (R1–R16), data-model.md and contracts/, with a Correctness Properties section: "a feed is always well-formed XML/JSON for any item text", "RSS item links are only http(s) addresses", "a feed has at most 100 items", "an id matches `^[a-z2-7]{12}$` and is unique", "a manage key verifies against its own digest and no other", "a wrong key and an unknown id are indistinguishable", "100 simultaneous readers cause one run", "an update never changes any other pipe"
  - `tasks.md` listing these tasks with requirement IDs
- [x] T002 Add `sqlalchemy[asyncio]`, `aiosqlite` and `psycopg[binary]` to `[project].dependencies` in `apps/api/pyproject.toml`; add `"publish"` to `[tool.hatch.build.targets.wheel].packages`; run `uv lock` and commit `uv.lock`. In the root `pyproject.toml` add `"publish"` to ruff's `known-first-party` and `"publish.*"` to the strict list of the mypy override (`module = ["engine.*", "medium.*", "publish.*"]`). Then run `uv run pytest -q` and `uv run mypy apps/api` to confirm nothing else moved
- [x] T003 [P] Create the package skeleton with module docstrings only: `apps/api/publish/__init__.py`, `apps/api/tests/unit/publish/__init__.py`
- [x] T004 [P] Create the API fixtures in `apps/api/tests/fixtures/publish/`:
  - `items_hostile.json`: item dicts with titles such as `<script>alert(1)</script>`, `]]>`, `&amp; <b>x</b>`, a title of 5,000 emoji, a control character (`\u0001`), a link `javascript:alert(1)`, a link `data:text/html,x`, and a missing title
  - `items_many.json`: 150 distinct items
  - `pipe_two_sources.json`: a valid pipe with two `source.feed` nodes (`hn`, `arxiv`) → merge → sort → output, using the URLs of `apps/api/tests/fixtures/hn_frontpage.rss` and `arxiv_cs_ai.atom`
  - `pipe_one_source.json`: one source → output
- [x] T005 [P] Create the web skeleton `apps/web/src/publish/{client,guards,keys,store,usePublish}.ts` and `apps/web/src/share/{SharePage.tsx,ShareHeader.tsx,sharedRunner.ts}` (each exporting nothing yet), and the mock fixtures in `apps/web/tests/fixtures/publish/`: `publish-201.json`, `published-get.json`, `share-run.json` (reuse the shape of `tests/fixtures/run/graveyard-ok.json` and add `producedAt`, `ageSeconds`, `truncated`), `error-gone.json`, `error-rate-limited.json`
- [x] T006 [P] Add a dev proxy rule to `apps/web/vite.config.ts` so that `^/p/[a-z2-7]{12}\.(json|rss)$` goes to `http://localhost:8000` (the existing `/api` rule stays; `/p/{id}` itself stays with the dev server's `index.html` fallback)
- [x] T007 [P] Correct `specs/004-tombstone-publish/contracts/publish-api.md`: the example `manageKey` is **32** URL-safe characters (`secrets.token_urlsafe(24)` is 24 random bytes = 192 bits = 32 characters), not 43

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The table, the store, ids and keys, snapshots and their cache, and the wiring
every story uses.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Tests for Foundational (write first, MUST fail)

- [x] T008 [P] Unit and property tests in `apps/api/tests/unit/publish/test_ids.py`:
  - `new_pipe_id()` matches `^[a-z2-7]{12}$` and 10,000 calls give 10,000 distinct ids
  - `new_manage_key()` is a 32-character URL-safe string, and two calls differ
  - `hash_key(key)` is 64 lowercase hex characters (SHA-256) and never contains the key
  - `verify_key(key, digest)` is true for the matching pair and false for any other key (Hypothesis, `st.text`)
  - `verify_key(key, None)` (an unknown id) is false and still compares against a dummy digest, so the time does not reveal that the id is unknown (assert the compare function is called, with a spy on `hmac.compare_digest`)
  - `is_valid_id` accepts exactly the pattern and rejects `.json`, uppercase, 11 or 13 characters, and `../`
- [x] T009 [P] Store contract tests in `apps/api/tests/contract/test_store_contract.py`, parametrized over SQLite (always, a temporary file) and PostgreSQL (only when `DATABASE_URL_TEST` is set, otherwise skipped):
  - insert then get returns the same `pipe` document, `key_hash`, `version` 1, and the three timestamps
  - inserting an existing id raises `DuplicateId`
  - `update` replaces `pipe`, increments `version` by 1 and sets `updated_at`, and changes no other row
  - `touch(id, now)` sets `last_opened_at` only when the stored value is more than 1 hour older than `now`
  - `delete(id)` returns true once and false afterwards
  - `delete_stale(before)` removes exactly the rows whose `last_opened_at` is older than `before` and returns the count
  - `get` of an unknown id returns `None`; the schema is created by `create_all` on an empty database and is a no-op on a second call
  - a store that cannot connect raises `StoreUnavailable`
- [x] T010 [P] Unit tests in `apps/api/tests/unit/publish/test_snapshot.py` (`respx` mocks for the sources):
  - running `pipe_two_sources.json` gives a `Snapshot` with the output items, `producedAt`, `truncated: false` and no failed sources
  - `items_many.json` as the output is cut to **at most 100 items** and `truncated` is true
  - a source that answers 404 appears in `failedSources` with `nodeId`, `label` and the engine's plain message, while the other source's items are kept, and `allSourcesFailed` is false
  - both sources failing gives `allSourcesFailed: true`
  - a healthy pipe with an empty output gives `allSourcesFailed: false` and no items
- [x] T011 [P] Unit tests in `apps/api/tests/unit/publish/test_snapshot_cache.py` (an injected clock and a counting producer):
  - 100 concurrent `get(id, version)` calls run the producer **once** and all receive the same snapshot (single-flight)
  - a second call within **4 minutes** reuses it; a call after 4 minutes produces again
  - `drop(id)` and a new `version` each force a new production
  - at most **4** producers for different ids run at the same time (record the maximum concurrency)
  - a producer that raises propagates the error to every waiter and is **not** cached, so the next call tries again

### Implementation for Foundational

- [x] T012 Implement `apps/api/publish/tables.py`: the `published_pipes` table (SQLAlchemy Core `MetaData`) with the columns of data-model.md:
  - `id` text primary key, matching `^[a-z2-7]{12}$`
  - `pipe` text holding the JSON, at most 256 KB
  - `key_hash` text, the hex SHA-256 of the manage key (never the key)
  - `version` integer, starts at 1, +1 on each Update
  - `created_at`, `updated_at`, `last_opened_at` timestamps in UTC
  - an index on `last_opened_at` for the purge
- [x] T013 Implement `apps/api/publish/ids.py` per research R2: `ID_PATTERN`, `new_pipe_id`, `is_valid_id`, `new_manage_key`, `hash_key`, `verify_key` (with the dummy-digest rule for an unknown id). Makes T008 pass
- [x] T014 Implement `apps/api/publish/store.py`: the `PublishedStore` protocol and `SqlStore` (SQLAlchemy Core, async) with `create_all`, `insert`, `get`, `update`, `delete`, `touch`, `delete_stale`, `ping`, plus `make_engine(env)`: `DATABASE_URL` (a `postgres://` or `postgresql://` prefix is rewritten to `postgresql+psycopg://`) when set, otherwise `sqlite+aiosqlite:///` + `PHANTOM_DB_PATH` (default `data/phantom.db`; create the parent folder; WAL mode). Connection errors become `StoreUnavailable`. Makes T009 pass (depends on T012)
- [x] T015 Implement `apps/api/publish/snapshot.py`: a frozen `Snapshot` (`result`, `produced_at`, `items`, `truncated`, `failed_sources`, `all_sources_failed`) and `produce_snapshot(pipe_document, sources, context, now)`, which validates the stored document into the engine's `Pipe`, calls `engine.runner.run_pipe`, cuts the output to **100 items**, lists every source node whose report is an error, and sets `all_sources_failed` when the pipe has at least one source and every source node errored. Makes T010 pass
- [x] T016 Implement `apps/api/publish/snapshot_cache.py`: `SnapshotCache` with a **4-minute** lifetime from `produced_at` (the feeds add 1 minute of HTTP caching, so no reader sees a result older than 5), one in-flight future per `(id, version)` (single-flight), a global `asyncio.Semaphore(4)` for uncached productions, `drop(id)`, and no caching of a failed production. Makes T011 pass (depends on T015)
- [x] T017 Implement `apps/api/publish/setup.py` and wire it into `apps/api/server/main.py`: `build_publish(env, context)` returns a `PublishDeps` holding the store, cache, sources, the public base address (`PHANTOM_PUBLIC_URL` or empty) and the `PublishService` (the class is written in T026; build it here). Add a `publish_env` parameter to `create_app` (like `medium_env`); the lifespan creates the engine and tables, stores `app.state.publish`, and disposes the engine on shutdown. A store that cannot start must stop the server with a clear message
- [x] T018 Add `PUBLISH_LIMIT = "10/hour"`, `FEED_LIMIT = "60/minute"` and `MANAGE_LIMIT = "30/hour"` to `apps/api/server/limits.py`, and the shared error helpers (`pipe_gone`, `store_unavailable`, `invalid_manage_key`) with their plain-English messages from contracts/ to `apps/api/server/errors.py`

**Checkpoint**: All foundation tests are green; `uv run mypy apps/api` is clean.

---

## Phase 3: User Story 1 - Publish a pipe and get its links (Priority: P1) 🎯 MVP

**Goal**: Press Publish in the editor and get three copyable links, with no sign-in.

**Independent Test**: In a fresh browser, open an example pipe, press Publish, and check
that three links appear with Copy buttons, that the manage key is shown once, and that
nothing on the canvas changed.

### Tests for User Story 1 (write first, MUST fail)

- [x] T019 [P] [US1] Service tests in `apps/api/tests/unit/publish/test_service_publish.py` (temporary SQLite store):
  - a valid pipe publishes: returns an id matching `^[a-z2-7]{12}$` and a manage key, stores `version` 1 and only the key's digest (the row's `key_hash` differs from the key)
  - a pipe failing the engine's pre-run checks raises `PublishRefused` carrying the same issue list as `validate_pipe`, and nothing is stored
  - a pipe above **256 KB** raises `PipeTooLarge`
  - publishing the same pipe twice gives two different ids and neither replaces the other (FR-004)
  - a pipe with no source node raises `PublishRefused` with an issue coded `no_source` (FR-003)
  - `open(id)` returns the stored pipe and refreshes `last_opened_at` at most once an hour; `snapshot_of(record)` returns the shared snapshot, and 100 concurrent calls run the producer once
  - mutating the input dict after publishing does not change the stored pipe (FR-007)
  - an id collision on insert is retried with a new id
- [x] T020 [P] [US1] Integration tests in `apps/api/tests/integration/test_api_publish.py` (US1 part, a `TestClient` with a temporary SQLite file):
  - `POST /api/published` gives 201 with exactly the keys of contracts/publish-api.md, a 32-character `manageKey`, and `links` built from `PHANTOM_PUBLIC_URL` (or the request's own base address when unset)
  - an invalid pipe gives 422 `invalid_pipe` with `issues`; an unknown body field gives 422 `invalid_request`; a body above 256 KB gives 413
  - the 11th publish within an hour gives 429 with `Retry-After` and `retryAfterSeconds`
  - a store that raises `StoreUnavailable` gives 503 `store_unavailable`
  - a pipe with no source node gives 422 `invalid_pipe` with the `no_source` issue
  - a publish of a normal pipe completes in under 1 second on SQLite (the server side of SC-001)
  - no response or log line contains `key_hash` or the pipe's text
- [x] T021 [P] [US1] Contract test in `apps/api/tests/contract/test_publish_shapes.py`: the 201 body has exactly `id`, `manageKey`, `links` (`page`, `json`, `rss`) and `publishedAt`, with the types in contracts/publish-api.md
- [x] T022 [P] [US1] Web unit tests: `apps/web/src/publish/guards.test.ts` (accept and reject each response shape), `client.test.ts` (`publish()` maps 201, 422 with issues, 413, 429 with `retryAt`, 503 and offline to typed errors), `keys.test.ts` (stores and reads the id → key map; malformed JSON is ignored; blocked storage returns `keyKept: false` and never throws) and `store.test.ts` (the publish machine in data-model.md: idle → publishing → published | failed, and a result for an older `publishId` is ignored), and a fast-check property in `apps/web/tests/property/publish.keys.prop.test.ts`: any id → key map round-trips through `saveKey` and `readKey`; any stored text, valid or not, never makes a read throw; a `localStorage` that throws never makes `saveKey` or `readKey` throw
- [x] T023 [P] [US1] Editor tests in `apps/web/src/editor/store.test.ts` (extend) and `apps/web/src/editor/draft.test.ts` (extend): `published` is set by `setPublished`; `replaceDocument` clears it for every origin except `draft`; the draft envelope round-trips an optional `published: { id }` and still loads an older draft without it; an exported file never contains `published` or a key
- [x] T024 [P] [US1] Component tests in `apps/web/src/components/PublishMenu.test.tsx`: Publish is disabled with its reason as the accessible description while the pipe has local problems or no source (FR-002); a publish shows the three links with Copy buttons, announces "Published. Three links are ready." and shows the manage key once with the "Keep this key" note; with blocked storage the key note says it could not be kept; every failure message and action of the table in contracts/ui-contract.md; the canvas pipe is unchanged
- [x] T025 [P] [US1] E2E test in `apps/web/tests/e2e/us9-publish.spec.ts` with `/api/published` mocked: from a fresh page open an example, press Publish, and get three links in 3 actions or fewer, and with the mocked API delayed by 500 ms see them in under 10 seconds (SC-001); Copy works; a summoned pipe publishes the same way; axe reports 0 violations on the open panel and after a publish

### Implementation for User Story 1

- [x] T026 [US1] Implement `apps/api/publish/service.py` (`PublishService`): `publish` rejects a document above 256 KB, runs `engine.validate.validate_pipe`, refuses a pipe with no source node (issue code `no_source`), generates an id (retry on `DuplicateId`) and a manage key, stores the digest, and returns the id, the key and `created_at`; `open(id)` gets the stored pipe and does the throttled `touch`; `snapshot_of(record)` returns the shared snapshot through the cache (used by both the feeds and the share page's Run). Build the service in `build_publish` (T017). Makes T019 pass
- [x] T027 [US1] Implement `apps/api/server/routes_publish.py`, `POST /api/published` with `PUBLISH_LIMIT`, a Pydantic body with `extra="forbid"`, the `links` builder (public base address from `PHANTOM_PUBLIC_URL`, else the request's own), and the error mapping from contracts/publish-api.md; log the action, id, outcome and duration only; include the router in `apps/api/server/main.py`. Makes T020 and T021 pass
- [x] T028 [P] [US1] Implement `apps/web/src/publish/guards.ts` and `apps/web/src/publish/client.ts` (`publish(pipe, signal)`, reusing `fetchWithTimeout`, `Result` and the error style of `src/medium/client.ts`; messages from contracts/ui-contract.md). Makes the client and guard tests pass
- [x] T029 [P] [US1] Implement `apps/web/src/publish/keys.ts`: `saveKey(id, key)`, `readKey(id)`, `forgetKey(id)` over `localStorage` key `phantom-pipes:keys:v1` (`{ [id]: { manageKey, publishedAt } }`), every access in try/catch, returning `keyKept` instead of throwing. Makes `keys.test.ts` pass
- [x] T030 [US1] Add `published: { readonly id: string } | null` and `setPublished` to `apps/web/src/editor/store.ts` (cleared by `replaceDocument` except for origin `draft`; undo and redo do not touch it), and the optional `published` field to the envelope in `apps/web/src/editor/draft.ts` (parse tolerates its absence; export excludes it). Makes T023 pass
- [x] T031 [US1] Implement `apps/web/src/publish/store.ts` (the publish machine, a `publishId` per request) and `apps/web/src/publish/usePublish.ts` (orchestration: publish → `saveKey` → `setPublished` → announce). Makes `store.test.ts` pass
- [x] T032 [US1] Implement `apps/web/src/components/PublishMenu.tsx` per contracts/ui-contract.md (`publish-open`, `publish-submit`, `publish-status`, `publish-link-*`, `publish-copy-*`, `publish-key`, `publish-message`) and mount it in `apps/web/src/components/TopBar.tsx` after the file menu, hidden in the narrow-screen mode. Makes T024 and T025 pass

**Checkpoint**: A pipe can be published and its three links copied; the MVP is demoable
(the links themselves are served from the next phases).

---

## Phase 4: User Story 2 - Anyone can read the published feed (Priority: P1)

**Goal**: The JSON and RSS links return the pipe's current items, fresh within 5 minutes,
and a broken source never makes the whole feed fail.

**Independent Test**: Publish an example pipe, open its JSON and RSS links with no browser
state, and check the same items in both, a valid RSS, and a clear answer for an unknown link.

### Tests for User Story 2 (write first, MUST fail)

- [x] T033 [P] [US2] Unit tests in `apps/api/tests/unit/publish/test_rss.py`:
  - the output is well-formed XML and `feedparser` reads it with no errors (`bozo` false)
  - the channel has the pipe's `title` and `description`, a `link` to the share page, a `lastBuildDate` from `producedAt` and a `generator`
  - each item has `title`, `description` (the summary), an RFC 822 `pubDate`, and a `guid` with `isPermaLink="false"` that is the SHA-1 of link and title and is identical on two runs
  - an item link is emitted only for `http` and `https`; `javascript:` and `data:` links are left out
  - a missing item title becomes "(untitled)"; a missing date leaves out `pubDate`
  - `items_hostile.json`: no element or attribute is created from item text; reading the feed back gives the same text, minus characters XML 1.0 forbids; 5,000 emoji survive
  - an empty output gives a valid channel with no `item`
- [x] T034 [P] [US2] Unit tests in `apps/api/tests/unit/publish/test_json_feed.py`: the body has exactly `pipe` (`id`, `name`, `description`, `url`), `producedAt`, `itemCount`, `truncated`, `items`, `failedSources`; `itemCount` equals the number of items; `failedSources` lists `nodeId`, `label`, `message`; `producedAt` is the snapshot's time, not the request's; every item `link` is `null` or an `http(s)` address, so a `javascript:` or `data:` link is served as `null`
- [x] T035 [P] [US2] Hypothesis properties in `apps/api/tests/property/test_publish_props.py`:
  - for any items (`st.text` for every field, including control characters, `<`, `&`, `]]>` and emoji) the RSS parses with `xml.etree` and with `feedparser`, and no item text is turned into markup
  - the number of items is at most 100 for any output length
  - every `link` element in the RSS is an `http(s)` address
  - the JSON feed is valid JSON that round-trips
  - every `link` in the JSON feed is `null` or an `http(s)` address, for any item text
  - (ids and keys: the properties of T008 also run here at 500 examples)
- [x] T036 [P] [US2] Integration tests in `apps/api/tests/integration/test_api_feeds.py` (published through the service, sources mocked with `respx`):
  - `/p/{id}.json` and `/p/{id}.rss` return the same items, with `Cache-Control: public, max-age=60`, the right `Content-Type`, `Access-Control-Allow-Origin: *` and `X-Robots-Tag: noindex` (the 404, 429 and 503 answers carry the last two as well)
  - a never-existed id, a malformed id (`/p/NOTVALID123.json`) and an unpublished id give **identical** 404 `pipe_gone` bodies and headers (`no-store`)
  - partial failure gives 200 with the healthy items and `failedSources`; the RSS carries items only
  - an empty output is a valid empty feed
  - every source failing gives 503 `feed_unavailable` with `Retry-After: 120` on both feeds
  - a store that raises `StoreUnavailable` gives 503 `store_unavailable`
  - the 61st request in a minute gives 429 with `retryAfterSeconds`
  - 100 concurrent requests for one feed call each source **once** (SC-003)
  - an update bumps the version and the next read is a new run (the cache is dropped)
  - a read refreshes `last_opened_at` at most once an hour

### Implementation for User Story 2

- [x] T037 [US2] Implement `apps/api/publish/rss.py` per research R7: RSS 2.0 built with `xml.etree.ElementTree` (it escapes text itself), characters forbidden by XML 1.0 removed first, `http(s)`-only item links, RFC 822 dates through `email.utils.format_datetime`, the SHA-1 `guid`. Makes T033 and the RSS properties pass
- [x] T038 [P] [US2] Implement `apps/api/publish/json_feed.py`: `Snapshot` → the JSON body of contracts/feeds.md; an item `link` that is not an `http` or `https` address becomes `null`. Makes T034 pass
- [x] T039 [US2] Implement `apps/api/server/routes_feeds.py`: `GET /p/{pipe_id}.json` and `GET /p/{pipe_id}.rss` with `FEED_LIMIT`, the id check, the snapshot cache, the status table of contracts/feeds.md (404 `pipe_gone`, 429, 503 `feed_unavailable`, 503 `store_unavailable`), the headers (`Cache-Control`, `X-Robots-Tag: noindex`, `Access-Control-Allow-Origin: *` on these routes only), using `PublishService.open` and `snapshot_of` from T026, the throttled `touch`, and one log line per answer (action, id, outcome, duration). Add `PHANTOM_PUBLIC_URL` use for the channel link. Include the router in `main.py`. Makes T036 and T035 pass

**Checkpoint**: Published pipes are readable by anyone as JSON and RSS; SC-002, SC-003 and
SC-006 (API side) hold.

---

## Phase 5: User Story 3 - A read-only share page with a Run button (Priority: P1)

**Goal**: Opening the share link shows the pipe as a view-only graph with a Run button and
its results, on desktop and on a phone.

**Independent Test**: Open a share link on a phone-sized screen with no browser state, check
that the pipe is shown and cannot be edited, press Run, and check that statuses and items
appear.

### Tests for User Story 3 (write first, MUST fail)

- [x] T040 [P] [US3] Integration tests in `apps/api/tests/integration/test_api_publish.py` (US3 part):
  - `GET /api/published/{id}` gives 200 with `id`, `pipe`, `publishedAt`, `updatedAt` and `links`, and never the manage key or its digest; an unknown id gives the same 404 `pipe_gone` as the feeds
  - `POST /api/published/{id}/run` gives 200 with `result` (the shape of `POST /api/pipes/run`), `producedAt`, `ageSeconds` and `truncated`; its `result.output` equals the feed's items for the same snapshot (SC-002); a run where every source failed is still 200 here
  - the run endpoint obeys the existing run limit (429 on the 21st in a minute) and returns `404 pipe_gone` for an unknown id
- [x] T041 [P] [US3] Tests in `apps/api/tests/unit/publish/test_static.py`: with a temporary `dist` folder, `/` and `/p/a2b3c4d5e6f7` return `index.html`; `/assets/app.js` returns the file; `/api/nope` still returns the JSON 404; `/p/a2b3c4d5e6f7.json` is still the feed route; a `..` path never leaves the folder; when the folder does not exist, nothing is mounted and the API is unchanged
- [x] T042 [P] [US3] Web unit and component tests:
  - `apps/web/src/publish/client.test.ts` (extend): `getPublished(id)` and `runPublished(id)` map 200, 404 (`gone`), 429, 503 and offline
  - `apps/web/src/share/sharedRunner.test.ts`: latest-wins for repeated runs; a result fills the run store with the shape the editor's display code expects
  - `apps/web/src/components/TombstoneCard.test.tsx` (extend): with `readOnly`, no Exorcise button and the sentence "This page is read-only. Open a copy in the editor to fix it."
  - `apps/web/src/share/SharePage.test.tsx`: loading → ready, gone ("This pipe has been laid to rest." with a link home), unavailable with Try again; Run shows statuses, the output list and "As of N seconds ago"; there is no palette, side panel, Publish or editing control; the JSON and RSS links have Copy buttons; all item text is plain text and links are clickable only for web addresses
  - `apps/web/src/main.test.tsx`: `/p/a2b3c4d5e6f7` renders the share page, `/p/a2b3c4d5e6f7.json`-like and any other path render the editor
- [x] T043 [P] [US3] E2E test in `apps/web/tests/e2e/us10-share-page.spec.ts` with the endpoints mocked: open `/p/{id}` and see the name, description and graph with no palette or side panel; nodes cannot be dragged, connected or deleted, but the graph pans and zooms; Run shows statuses and items; a cursed node shows its message and the read-only note and no Exorcise; a gone link shows the "laid to rest" page; at phone width Run works with no sideways scrolling; hostile item text appears as plain text and a `javascript:` link is not clickable; the name and graph are visible within 3 seconds of loading with the mocked API delayed by 300 ms (SC-004); with `localStorage` throwing the page still loads and runs (FR-022); the page has `<meta name="robots" content="noindex">`; axe reports 0 violations in each of these states (SC-008)

### Implementation for User Story 3

- [x] T044 [US3] Add the two endpoints in `apps/api/server/routes_publish.py` (they use `PublishService.open` and `snapshot_of` from T026): `GET /api/published/{id}` (the existing read limit) and `POST /api/published/{id}/run` (the existing run limit; reads the shared snapshot and returns `ageSeconds`). Makes T040 pass
- [x] T045 [US3] Implement `apps/api/server/static.py` per research R13: when `PHANTOM_WEB_DIST` (default `apps/web/dist`) exists, serve its files and answer any other `GET` that is not under `/api` and not a feed path with `index.html`; mount it **after** the routers in `main.py`. Makes T041 pass
- [x] T046 [P] [US3] Add `getPublished` and `runPublished` (and their guards) to `apps/web/src/publish/client.ts` and `apps/web/src/publish/guards.ts`
- [x] T047 [US3] Add a `readOnly` flag to `apps/web/src/components/canvas/PipeNode.tsx` (`PipeNodeData`) and `apps/web/src/components/TombstoneCard.tsx`; `PipeCanvas` sets it from its `viewOnly` prop. With the flag, the Exorcise button is replaced by the read-only sentence. Make sure `PipeCanvas viewOnly` blocks dragging, connecting, deleting and the editor's keyboard shortcuts
- [x] T048 [US3] Implement `apps/web/src/share/sharedRunner.ts`: run through `runPublished` into the existing run store (`setRunning`, `setDone`, `setFailed`, `setCooldown`) with the latest-wins rule of `src/run/runner.ts`, and keep `producedAt` and `ageSeconds` for the "As of" note
- [x] T049 [US3] Implement `apps/web/src/share/ShareHeader.tsx` and `apps/web/src/share/SharePage.tsx` per contracts/ui-contract.md (`share-title`, `share-description`, `share-run`, `share-status`, `share-age`, `share-link-*`, `share-copy`, `share-readonly`, `share-gone`, `share-unavailable`): load the definition, put it into the editor store with `replaceDocument` (origin `example`, so it is never saved as the visitor's draft), render `PipeCanvas viewOnly`, the existing `OutputRegion`, announce "Loaded 'name' with N nodes." and the run outcomes, and set `<meta name="robots" content="noindex">` while mounted. Route `/p/{id}` to it in `apps/web/src/main.tsx` (pattern `^/p/([a-z2-7]{12})$`; every other path renders `App`). Makes T042 and T043 pass

**Checkpoint**: The tombstone URL works on desktop and phone; the demo's closing scene
(SC-009) can be shown.

---

## Phase 6: User Story 4 - Update or unpublish your own pipe (Priority: P2)

**Goal**: Update the published pipe in place, or take it down, with the manage key only.

**Independent Test**: Publish a pipe, change a node, press Update and check that the same
links return the new items; press Unpublish and check that all three links say the pipe is
gone; try both without the key and check that nothing changes.

### Tests for User Story 4 (write first, MUST fail)

- [x] T050 [P] [US4] Service tests in `apps/api/tests/unit/publish/test_service_manage.py`:
  - `update` with the right key replaces the pipe, bumps `version` by 1, drops the cached snapshot, and re-validates the new pipe (an invalid one raises `PublishRefused` and changes nothing)
  - a wrong key, a missing key and an unknown id all raise the same `InvalidManageKey`, and the row is unchanged
  - for an unknown id the key is still compared against the dummy digest (spy)
  - `unpublish` with the right key deletes the row and drops the snapshot; afterwards `open` returns nothing
  - an update changes no other published pipe
- [x] T051 [P] [US4] Integration tests in `apps/api/tests/integration/test_api_publish.py` (US4 part):
  - `PUT /api/published/{id}` with `X-Manage-Key` gives 200 with a new `updatedAt`, and the three links then serve the new items and no longer serve the old
  - `PUT` and `DELETE` with no key, a wrong key, a well-formed unknown id and a malformed id all give the **identical** 401 `invalid_manage_key` response
  - `DELETE` gives 204, and the page endpoint, the JSON feed and the RSS feed then all answer 404 `pipe_gone` (SC-005)
  - the 31st management request in an hour gives 429
  - `PUT` of an invalid pipe gives 422 `invalid_pipe` and the old version keeps being served
- [x] T052 [P] [US4] Web tests: `apps/web/src/components/PublishMenu.test.tsx` (extend): for a published document the button reads "Update" and Unpublish appears; Unpublish and Update each open the `ConfirmDialog` and only then call the service (declining changes nothing); entering a key in `publish-key-input` stores it, and a 401 on Update shows "That key does not open this pipe."; when the document is published but no key is stored the "key lost" message offers "Publish a new copy"; a restored draft with `published.id` looks its key up by id
- [x] T053 [P] [US4] E2E tests in `apps/web/tests/e2e/us9-publish.spec.ts` (extend): Update asks for confirmation, then keeps the same three links and the mocked feed now returns the new items; Unpublish asks for confirmation and then the panel returns to its unpublished state; after clearing the storage the editor shows the lost-key message; a second browser context can manage the pipe after entering the key; a request without the key is refused

### Implementation for User Story 4

- [x] T054 [US4] Add `PublishService.update` and `PublishService.unpublish` in `apps/api/publish/service.py` (key check through `verify_key` with the dummy digest for an unknown id, validation as in publish, cache `drop`), and the endpoints `PUT /api/published/{id}` and `DELETE /api/published/{id}` (header `X-Manage-Key`, `MANAGE_LIMIT`, identical 401 for every key failure, 204 on delete) in `apps/api/server/routes_publish.py`. Makes T050 and T051 pass
- [x] T055 [US4] Add `update`, `unpublish` and their error mapping to `apps/web/src/publish/client.ts`, the `updating`, `unpublishing` and `keyLost` transitions to `apps/web/src/publish/store.ts`, and the orchestration to `apps/web/src/publish/usePublish.ts` (`forgetKey` after an unpublish; the key sent only in the `X-Manage-Key` header)
- [x] T056 [US4] Extend `apps/web/src/components/PublishMenu.tsx`: the "Update" label with its `ConfirmDialog` ("Replace the published version? The old version will no longer be available."), `publish-unpublish` with its `ConfirmDialog` ("Lay this pipe to rest? Its three links will stop working."), the "Manage from another browser" section (copy the key; `publish-key-input`), and the lost-key message with "Publish a new copy". Makes T052 and T053 pass

**Checkpoint**: A published pipe can be corrected and removed, and only by its owner.

---

## Phase 7: User Story 5 - Open a copy in the editor (Priority: P3)

**Goal**: A visitor can turn a shared pipe into their own editable draft.

**Independent Test**: Open a share link, press "Open a copy in the editor", and check that
the editor holds an identical, unlinked copy and that unsaved work is protected by the
confirmation and by undo.

### Tests for User Story 5 (write first, MUST fail)

- [x] T057 [P] [US5] Tests: `apps/web/src/editor/store.test.ts` (extend): `copyDocument({ pipe })` shows the pipe with `published: null`, keeps the undo history (one undo restores the previous document exactly) and does not trigger the materialize effect; `apps/web/src/App.test.tsx` (extend): `?copy={id}` fetches the definition, removes the parameter from the URL with `history.replaceState`, loads the copy, and asks for confirmation first when the visitor has work to lose (declining keeps their pipe); a failed fetch shows the toast "That pipe has been laid to rest" and leaves the editor as it was
- [x] T058 [P] [US5] E2E test in `apps/web/tests/e2e/us10-share-page.spec.ts` (extend): press `share-copy` on a share page; the editor opens with the same pipe, and changing it does not change what the mocked share page serves; with unsaved work the replace confirmation appears and Ctrl+Z brings the earlier pipe back

### Implementation for User Story 5

- [x] T059 [US5] Add `copyDocument({ pipe })` to `apps/web/src/editor/store.ts` (like `summonDocument`: history kept, origin `import`, `published: null`, `dirtySinceLoad: true`), and handle `?copy={id}` in `apps/web/src/App.tsx` through `getPublished` and the existing replace confirmation (`selectHasWorkToLose` → `ConfirmDialog`). Makes T057 and T058 pass

**Checkpoint**: The share page leads to the editor.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T060 [P] Unit tests in `apps/api/tests/unit/publish/test_retention.py` (injected clock and interval): `purge_once` removes exactly the pipes whose `last_opened_at` is more than **90 days** old and leaves every other; a pipe opened yesterday survives; the loop runs at startup and then hourly; it logs only a count; a store error is logged and the loop keeps running; it stops cleanly on shutdown
- [x] T061 Implement `apps/api/publish/retention.py` (`purge_once(store, now)` and the background loop, started in the lifespan of `apps/api/server/main.py` and cancelled on shutdown). Makes T060 pass
- [x] T062 [P] Secrets test in `apps/api/tests/integration/test_api_publish_secrets.py` (FR-028, FR-029): after a publish, the manage key and its digest appear in **no** response body or header (page, run, both feeds, every error path) and no log line; pipe text and item text are never logged; the stored row holds no results and no visitor data
- [x] T063 [P] Opt-in test `apps/api/tests/live/test_postgres_store.py` (`@pytest.mark.live`, needs `DATABASE_URL_TEST`): publish through one engine, build a **new** engine and store on the same database, and read the pipe back (it survived a restart); run the store contract against it
- [x] T064 [P] Opt-in test `apps/api/tests/live/test_published_feed.py` (`@pytest.mark.live`, real network): publish the three example pipes through a `TestClient`, read both feeds, and check that the RSS parses with `feedparser` and carries the same items as the JSON (SC-002)
- [x] T065 [P] Accessibility pass in `apps/web/tests/e2e/us9-publish.spec.ts` and `us10-share-page.spec.ts`: a keyboard-only publish (open the panel, Tab through the links, Copy, close, focus returns to `publish-open`), a keyboard-only share page (Run, Copy buttons, the output list), visible focus, reduced motion, and axe on every panel and page state (SC-008)
- [x] T066 Run one published RSS through the W3C feed validator once, and record the URL tested and the result in `specs/004-tombstone-publish/quickstart.md` under Results (SC-002)
- [x] T067 [P] Docs: update `README.md` (publishing, the share page, the three links and the new environment variables); add `DATABASE_URL`, `PHANTOM_DB_PATH`, `PHANTOM_PUBLIC_URL` and `PHANTOM_WEB_DIST` to `.env.example` (no secrets); update `docs/DEMO_SCRIPT.md` (the closing scene: publish, open the tombstone URL on a phone, press Run, plus the fallback line if the database is down) and `docs/KIRO_USAGE.md`; check that `data/` and `*.db` are git-ignored
- [x] T068 Security review of `apps/api/publish/`, `apps/api/server/routes_publish.py`, `routes_feeds.py` and `static.py` (security-reviewer agent), recorded in `specs/004-tombstone-publish/security-review.md`: constant-time key checks and the unknown-id path, no id enumeration through status codes or timing, SSRF through published sources (the guarded transport), CORS limited to the two feed routes, no path traversal in the static mount, the size and rate limits, hostile feed text, and what the logs contain. Fix CRITICAL and HIGH findings
- [ ] T069 Run the gate: `ruff check`, `ruff format --check`, `mypy apps/api` (clean for the whole API), `pytest` (coverage ≥ 80% on `publish/`), web `lint`, `typecheck`, `test` (coverage ≥ 80%) and `playwright test`; then run quickstart.md sections 1–6 by hand and record the results in `specs/004-tombstone-publish/quickstart.md`. Run section 7 (PostgreSQL) and the opt-in live tests only when a database is available, and say so in the results if they were not run. Time the closing demo scene by hand (publish, open the tombstone URL on a phone, press Run) and record it next to SC-009 (under 30 seconds)
- [x] T070 Sync the `.kiro/specs/tombstone-publish/tasks.md` checkboxes with this file and record the gate results (Constitution II; workflow step 2)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies. T001 and T002 come first; the rest are [P].
- **Foundational (Phase 2)**: Depends on Setup and blocks every story.
- **US1 (Phase 3)**: Depends on Foundational. This is the MVP.
- **US2 (Phase 4)**: Depends on Foundational and on the backend half of US1 (T026, T027), because its tests publish a pipe first. It does not need the web.
- **US3 (Phase 5)**: Depends on Foundational and on T026 (the page and run endpoints read published pipes). Its web half depends on T028. It does not need US2.
- **US4 (Phase 6)**: Depends on US1 (the service and the Publish menu).
- **US5 (Phase 7)**: Depends on US3 (the share page's link and `getPublished`) and on the editor store from US1.
- **Polish (Phase 8)**: Depends on all stories. T060 and T061 can start after Foundational.

### Within Each Story

The tests are written and fail → pure modules → service → routes and wiring → web client and
state → components → E2E green.

### Parallel Opportunities

- **Phase 1**: T003, T004, T005, T006 and T007 run together after T002.
- **Phase 2**: tests T008–T011 are all [P]; then T013 and T012 in parallel, T014 after T012, T015 then T016.
- **After US1's backend**: US2 (API only), US3 (API plus web), and US1's own web half can go to different people.
- **Web vs API**: within US1, US3 and US4 the web and API tracks are independent once the contracts are fixed.

## Parallel Example: User Story 1

```text
# Write all US1 tests together:
T019 apps/api/tests/unit/publish/test_service_publish.py
T020  apps/api/tests/integration/test_api_publish.py
T021     apps/api/tests/contract/test_publish_shapes.py
T022  apps/web/src/publish/{guards,client,keys,store}.test.ts
T023   apps/web/src/editor/{store,draft}.test.ts
T024   apps/web/src/components/PublishMenu.test.tsx
T025       apps/web/tests/e2e/us9-publish.spec.ts

# Then two tracks:
API: T026 service → T027 POST route
Web: T028 [P] + T029 [P] → T030 editor store → T031 machine → T032 PublishMenu
```

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 → Phase 2 → Phase 3.
2. **Stop and validate**: run quickstart §2 step 1–2 against the dev servers.
3. The links exist but are not served yet, so go on to US2 and US3 before recording the demo.

### Incremental Delivery

1. Add US2 (feeds) and US3 (share page) next: together they make the closing demo scene work.
2. Add US4 (update and unpublish): it makes a published pipe correctable and removable, which
   is a trust requirement before the public URL goes out.
3. Add US5 (copy to the editor) last: it is a convenience.
4. Polish: retention, the secrets test, accessibility, the W3C check, docs, the security
   review, then the gate. Run the PostgreSQL checks before deploying.

### Notes

- Commit after each task or logical group (Conventional Commits; the steering doc asks for
  small commits per task).
- Never call a real network or database outside the `-m live` tests.
- Keep one rule for every "gone" case: a never-existed, malformed, unpublished or expired id
  must give the same answer, in every endpoint.
