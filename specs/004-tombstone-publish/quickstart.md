# Quickstart: Validating Tombstone Publish

These steps prove the feature works end-to-end. The shapes are defined in
[contracts/publish-api.md](contracts/publish-api.md), [contracts/feeds.md](contracts/feeds.md)
and [contracts/ui-contract.md](contracts/ui-contract.md); the data in
[data-model.md](data-model.md).

## Prerequisites

- The engine (001), editor (002) and medium (003) run as in their quickstarts: the API on
  :8000 (`uv run fastapi dev apps/api/server/main.py`) and the web app on :5173
  (`npm run dev` in `apps/web`).
- No database setup is needed: SQLite is created at `data/phantom.db` on first start.
- For the PostgreSQL check only: `DATABASE_URL=postgresql+psycopg://…` (for example a Neon
  branch).

## 1. Automated gates (no network needed beyond localhost)

```bash
uv run ruff check apps/api && uv run mypy apps/api
uv run pytest apps/api/tests/unit/publish apps/api/tests/property/test_publish_props.py \
  apps/api/tests/contract/test_publish_shapes.py apps/api/tests/contract/test_store_contract.py \
  apps/api/tests/integration/test_api_publish.py apps/api/tests/integration/test_api_feeds.py \
  apps/api/tests/integration/test_api_publish_secrets.py
cd apps/web && npm run lint && npm run typecheck && npm test && npx playwright test us9 us10
```

Expected: all green. Specifically:
- RSS and JSON builders produce well-formed output for any item text, and `feedparser` reads
  every generated feed with no errors (SC-002, SC-006).
- Manage keys are only ever compared in constant time, and never appear in a response body
  after the publish, in a header, or in a log (SC-005).
- A feed is produced once for many simultaneous readers (SC-003).
- axe reports 0 violations on the publish panel and the share page (SC-008).

## 2. Publish, then read all three links (US1, US2, US3)

1. Open http://localhost:5173, pick an example pipe, press **Publish**.
2. Expected: a "Publishing…" state, then three links with Copy buttons and a manage key shown
   once. Three actions or fewer from the open example, in under 10 seconds (SC-001).
3. Open the **JSON** link in another browser profile: `name`, `description`, `producedAt`,
   up to 100 `items`, and `failedSources`.
4. Open the **RSS** link: add it to a feed reader, or run
   `curl -s http://localhost:8000/p/<id>.rss | head -30`. Expected: an RSS 2.0 channel with
   the same items (SC-002).
5. Open the **share page** in a phone-sized window with no browser state: the pipe's graph
   (view-only), the **Run** button, then per-node status and items. Nothing can be edited
   (SC-004).

## 3. Failures (US2, US3)

- Publish a pipe whose source address is `https://hnrss.org/does-not-exist-404` plus a
  healthy source: the feeds return the healthy items, the JSON lists the failed source, and the
  page shows a cursed node with a read-only note and no Exorcise.
- Publish a pipe whose only source is broken: both feeds answer `503` with `Retry-After`,
  while the share page's Run still shows the cursed node.
- Open `http://localhost:8000/p/zzzzzzzzzzzz.json` (never existed): `404 pipe_gone`, with the
  same body as for an unpublished pipe.
- Call a feed 61 times in a minute: the 61st answers `429` with `retryAfterSeconds`.
- Check that every feed answer carries `X-Robots-Tag: noindex` (`curl -I`) and that the share
  page has `<meta name="robots" content="noindex">`.
- Publish a pipe whose item link is `javascript:alert(1)`: the JSON feed serves that `link` as
  `null`.

## 4. Manage your pipe (US4)

1. Change a node and press **Update**: the same three links now show the new items.
2. In another browser profile, try `curl -X PUT` with no key and with a wrong key: both answer
   `401 invalid_manage_key` and change nothing (SC-005).
3. Use the "copy my manage key" action, enter it in the other profile, and update from there.
4. Press **Unpublish** and confirm: the page, JSON and RSS links all answer "laid to rest".
5. Clear the browser's storage and reopen the editor: it says the key is lost and offers to
   publish a new copy.

## 5. Open a copy (US5)

On a share page press **Open a copy in the editor**. Expected: the editor opens with the same
pipe as your own draft, with the replace confirmation if you had unsaved work. Changing it does
not change the published one.

## 6. Hostile text (SC-006)

Publish a pipe whose source contains item titles such as `<script>alert(1)</script>`,
`]]>`, an item link `javascript:alert(1)`, and a title made of 5,000 emoji. Expected: the RSS
stays valid and shows no markup; the JSON carries the text as text; the share page shows it as
plain text and the `javascript:` link is not clickable.

## 7. Durability (PostgreSQL)

```bash
DATABASE_URL=postgresql+psycopg://… uv run fastapi dev apps/api/server/main.py
```

Publish a pipe, stop the server, start it again, and open the same links. Expected: all three
still work. Then run `uv run pytest -m live apps/api/tests/live/test_postgres_store.py`.

## 8. Demo closing scene (SC-009)

Publish, open the share link on a phone, press **Run**. It should take under 30 seconds on
camera.

## Results

Recorded 2026-11-21 on Windows 11, Python 3.14 via `uv`, Node with Vite and Playwright (Chromium).

### Section 1: automated gates (all green)

| Gate | Result |
|---|---|
| `ruff check`, `ruff format --check`, `mypy apps/api` | clean (145 source files) |
| `pytest apps/api/tests` | 588 passed, 10 skipped (the opt-in live tests are deselected) |
| Coverage of `publish/` and `server/` | 96% |
| Web `tsc --noEmit`, `eslint .` | clean |
| Web `vitest` with coverage | 295 passed, 89.8% statements (`src/publish` 97%, `src/share` 97%, `PublishMenu` 98.7%) |
| `npx playwright test` (all) | 49 passed (US9 publish and manage, US10 share page and copy, plus the earlier stories) |

Three older timing-based property tests (runner and scheduler latest-wins) failed in one full
parallel run and passed in every other run and when run alone; this feature does not touch them.

### Sections 2, 3, 4 and 6: a real server over HTTP

A real `uvicorn` process (temporary SQLite file, `PHANTOM_MEDIUM_PROVIDER=off`) was driven with
`curl`, with the live Hacker News and arXiv feeds as sources (the "Two Sources" pipe):

- `POST /api/published` gave an id, a 32-character key and three links.
- `/p/{id}.json`: 200, `itemCount` 100 with `truncated: true` (the output was cut at 100),
  headers `cache-control: public, max-age=60`, `access-control-allow-origin: *`,
  `x-robots-tag: noindex`, `x-content-type-options: nosniff`, `referrer-policy: no-referrer`.
- `/p/{id}.rss`: a well-formed RSS 2.0 channel with the same items; source HTML in a summary
  appears as escaped text, not markup.
- A never-existed id and a malformed id (`NOTVALID123`) gave the same 404 `pipe_gone` body
  with `cache-control: no-store`.
- `PUT` with no key, and `DELETE` with a wrong key: both `401 invalid_manage_key`.
- `PUT` with the right key: 200. `DELETE` with the right key: 204; then the page endpoint, the
  JSON feed and the RSS feed all answered 404.
- The server log held no occurrence of the manage key.

Hostile text (section 6), the failed-source cases (section 3), the 61st request, a read-only
cursed node, copying, and clearing the browser storage are covered by the automated tests above
(`test_rss.py`, `test_api_feeds.py`, `us10-share-page.spec.ts`, `us9-publish-manage.spec.ts`) with
fake sources; they were **not** repeated by hand.

### W3C feed validator (T066, SC-002), run 2026-11-21

A small synthetic feed made by this project's own RSS renderer (three items, including a title
with `]]>` and `<script>` text, a `javascript:` link and an emoji; no project data) was sent to the
W3C Feed Validation Service (`validator.w3.org/feed/check.cgi`, as raw data):

- **Result: "This is a valid RSS feed." No errors, no warnings.**
- First run, two recommendations: (1) *Missing atom:link rel="self"* and (2) *title should not
  contain HTML: script*. Recommendation 1 was real, so `render_rss` now adds `atom:link rel="self"`
  (tests in `test_rss.py`). Recommendation 2 is the deliberately hostile test item: its text is
  escaped, never markup, and the validator is only noting that a title mentions `script`.
- Second run, after the change: still valid; the only recommendations are (2) again and
  *Self reference doesn't match document location*, which is expected because the document was
  given as pasted text, not fetched from the address in `atom:link`.
- **Still to do once, from a deployed or tunnelled address:** validate a real
  `/p/{id}.rss` by URL, so the self reference can match its location.

### Not done (and why)

- **Section 5 and the phone check by hand**: the share page was tested at 375 px wide in Chromium
  (no sideways scroll, Run works, axe clean), not on a physical phone.
- **Section 7 (PostgreSQL)** and `tests/live/test_postgres_store.py`: no `DATABASE_URL_TEST` was
  available, so the PostgreSQL store contract was not run; only SQLite was.
- **`tests/live/test_published_feed.py`**: collected but not run (it uses the real network and
  the three example sources).
- **Demo timing (SC-009, section 8)**: not timed by hand. The automated flow publishes in 3 actions
  or fewer and shows the links well inside 10 seconds with the API delayed by 500 ms (SC-001).
