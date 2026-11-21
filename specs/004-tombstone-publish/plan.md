# Implementation Plan: Tombstone Publish

**Branch**: `004-tombstone-publish` | **Date**: 2026-11-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/004-tombstone-publish/spec.md`

## Summary

Let a user publish the pipe on their canvas and share it three ways: a read-only page
(`/p/{id}`), a JSON feed (`/p/{id}.json`) and an RSS feed (`/p/{id}.rss`).

**Backend (`apps/api/publish/`, new):**

- **Store.** A small `PublishedStore` saves each published pipe (its definition, a hash of
  its manage key, and three timestamps) through SQLAlchemy Core. It uses SQLite by default
  and PostgreSQL (Neon / Cloud SQL) when `DATABASE_URL` is set, so published links survive a
  deploy.
- **Service.** `publish`, `update` and `unpublish` check the pipe with the engine's existing
  pre-run validation, issue an unguessable address and a private manage key, and compare the
  key in constant time.
- **Snapshots.** Feeds and the share page's Run button read one shared *snapshot*: the
  result of running the published pipe, kept for 4 minutes in memory and produced by a single
  run no matter how many readers ask at once (single-flight). Cache misses are also capped by
  a global concurrency limit.
- **Feeds.** `json_feed.py` and `rss.py` turn a snapshot into the JSON and RSS bodies. All
  sources failing gives 503; partial failure gives 200 with the failed sources listed.
- **Routes.** `/p/{id}.json` and `/p/{id}.rss` are public and open to any origin; the
  management and share-page endpoints live under `/api/published`.
- **Housekeeping.** A purge removes pipes nobody opened for 90 days. A small static mount
  serves the built web app with a fallback so that `/p/{id}` reaches the share page in the
  single-container deployment.

**Frontend (`apps/web/src/publish/`, `apps/web/src/share/`):**

- **Publish control.** A `PublishMenu` in the editor's top bar publishes, shows the three
  links with Copy buttons, and offers Update and Unpublish. Manage keys live in the
  browser's storage, and the editor remembers which published pipe the current document is.
- **Share page.** `main.tsx` picks the share page for `/p/{id}`. It loads the published
  definition into the existing editor store, renders the existing canvas in view-only mode,
  and runs through the share endpoint. Existing node cards, status badges and the output
  list are reused; the Exorcise action is hidden.
- **Copy to editor.** "Open a copy in the editor" goes to `/?copy={id}`, and the editor loads
  that copy after the usual replace confirmation.

## Technical Context

**Language/Version**: Python 3.12 (API); TypeScript 5.x strict + React 18 (web).

**Primary Dependencies**:
- API, new: `sqlalchemy[asyncio]` 2.x, `aiosqlite`, `psycopg[binary]` (PostgreSQL).
- API, reused: FastAPI, Pydantic v2, `slowapi`, `engine.validate`, `engine.runner.run_pipe`,
  the guarded fetch context, the standard library's `xml.etree` for RSS, `feedparser` (already
  a dependency) to read the RSS back in tests.
- Web: no new dependencies. The existing Zustand stores, React Flow canvas, TanStack Query,
  Playwright and axe are reused.

**Storage**: One table, `published_pipes`. SQLite file (`PHANTOM_DB_PATH`, default
`data/phantom.db`, already git-ignored) for development and tests; PostgreSQL through
`DATABASE_URL` for production. Snapshots are in memory only and are never stored.

**Testing**:
- pytest, with Hypothesis for the feed and RSS builders and the id/key helpers.
- Store contract tests run against SQLite always and against PostgreSQL when
  `DATABASE_URL_TEST` is set.
- Vitest, fast-check and Testing Library for the web.
- Playwright with `/api/published` and the feeds mocked, plus axe.
- One opt-in `-m live` check against a real database.

**Target Platform**: The single container on Cloud Run / App Runner serving API and static
web (`tech.md`). Share page works on desktop and phone-width screens.

**Project Type**: Web application (existing `apps/api` + `apps/web`).

**Performance Goals**:
- Publish returns in under 10 s (SC-001), normally well under 1 s.
- A cached feed answers in under 100 ms; an uncached one takes as long as a normal run.
- Share page shows the pipe in under 3 s (SC-004).

**Constraints**:
- No accounts; manage key hashed at rest; ids unguessable.
- At most 100 items per feed; 4-minute snapshot (plus 1 minute of HTTP caching, so at most 5 minutes old); 30 s run deadline (existing).
- 10 publishes per visitor per hour; feed and page reads per visitor limited.
- At most 4 uncached feed runs at the same time on one server.
- Request body limit stays 256 KB (the existing middleware).
- No visitor tracking: only the in-memory limiter counts requests.

**Scale/Scope**: Hackathon demo traffic, one container. About 8 new API modules, 3 route
modules, 1 table, 6 web modules, 2 components plus a page, 3 contracts.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Demo-First | The closing demo scene (publish, open the tombstone URL on a phone, press Run) is the main flow, with a 30 s budget (SC-009). Links survive restarts through PostgreSQL. | PASS |
| II. Spec-Driven, Kiro-Native | spec → plan done; tasks and the `.kiro/specs/tombstone-publish/` mirror follow. `tech.md` is updated with the database and routing decisions. | PASS |
| III. Correctness by Properties | The RSS and JSON builders get Hypothesis properties (always well-formed, never markup, item cap, only web links). Id and key helpers get properties too. No engine operator changes. | PASS |
| IV. Haunting but Usable | Share page reuses the haunted design, view-only canvas, plain-text items, reduced motion, keyboard use, and friendly "laid to rest" and "slow down" messages with recovery actions. | PASS |
| V. Simplicity & Zero-Friction | No signup, no router library, no feed library, no migration tool. The one new infrastructure piece (a database) is already named in `tech.md` and is needed for links to outlive a restart. | PASS |
| Hackathon constraints | Nothing third-party is added to the product's look. Published data is the user's own pipe definition. | PASS |

No violations, so Complexity Tracking is empty.

**Post-design re-check (after Phase 1):**
- Two new public endpoint shapes and one table.
- The only added dependencies are the three database packages.
- All still PASS.

## Project Structure

### Documentation (this feature)

```text
specs/004-tombstone-publish/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R16
├── data-model.md        # Phase 1: table, entities, editor state
├── quickstart.md        # Phase 1: validation scenarios
├── contracts/
│   ├── publish-api.md   # /api/published endpoints
│   ├── feeds.md         # /p/{id}.json and /p/{id}.rss
│   └── ui-contract.md   # PublishMenu, SharePage, storage keys, test ids
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit.tasks)
```

### Source Code (repository root)

```text
apps/api/
├── publish/
│   ├── __init__.py
│   ├── ids.py            # new_pipe_id, new_manage_key, hash_key, verify_key
│   ├── store.py          # PublishedStore protocol + SqlStore (SQLAlchemy Core, async)
│   ├── tables.py         # the published_pipes table definition
│   ├── service.py        # publish / update / unpublish / open; key checks; limits on size
│   ├── snapshot.py       # run a published pipe → Snapshot; failed sources; all-failed rule
│   ├── snapshot_cache.py # 4-minute cache, single-flight per pipe, global concurrency cap
│   ├── json_feed.py      # Snapshot → JSON feed body
│   ├── rss.py            # Snapshot → RSS 2.0 body (escaped, control chars removed)
│   ├── retention.py      # purge pipes not opened for 90 days (startup + hourly)
│   └── setup.py          # build the store, cache and service from the environment
├── server/
│   ├── routes_publish.py # /api/published: publish, get, run, update, unpublish
│   ├── routes_feeds.py   # /p/{id}.json, /p/{id}.rss (public, any origin)
│   ├── static.py         # serve apps/web/dist with a /p/{id} → index.html fallback
│   ├── limits.py         # + PUBLISH_LIMIT, FEED_LIMIT
│   └── main.py           # lifespan: store, cache, purge task; include routers; static mount
└── tests/
    ├── unit/publish/     # ids, rss, json_feed, snapshot, snapshot_cache, service, retention
    ├── property/test_publish_props.py
    ├── contract/test_publish_shapes.py, test_store_contract.py
    ├── integration/test_api_publish.py, test_api_feeds.py, test_api_publish_secrets.py
    └── live/test_postgres_store.py

apps/web/src/
├── publish/
│   ├── client.ts         # publish(), update(), unpublish(), getPublished(), runPublished()
│   ├── guards.ts         # runtime guards for the responses
│   ├── keys.ts           # manage keys in localStorage (id → key), safe against blocked storage
│   ├── store.ts          # publish state machine + the document ↔ published id link
│   └── usePublish.ts     # orchestration, announcements
├── share/
│   ├── SharePage.tsx     # the read-only page
│   ├── ShareHeader.tsx   # name, description, Run, links with Copy, Open a copy
│   └── sharedRunner.ts   # run through /api/published/{id}/run into the run store
├── components/
│   ├── PublishMenu.tsx   # in the top bar: Publish / Update / Unpublish, links, key copy
│   └── TombstoneCard.tsx # + readOnly (no Exorcise) — existing file
├── editor/draft.ts       # + optional published id in the draft envelope — existing file
├── App.tsx               # + ?copy={id} handling — existing file
└── main.tsx              # + route /p/{id} to SharePage — existing file

apps/web/tests/
├── property/publish.keys.prop.test.ts
└── e2e/us9-publish.spec.ts, us10-share-page.spec.ts
```

**Structure Decision**: Extend the existing web-application layout.

- **Backend.** A new package `apps/api/publish/` sits next to `engine/`, `sources/` and
  `medium/`. Only `server/` imports it, and `publish/` imports `engine/` (never the reverse).
- **Frontend.** The web code is two new folders, `src/publish/` and `src/share/`, with small
  edits to four existing files.

## Complexity Tracking

No constitution violations to justify.
