# Tasks: Tombstone Publish

Mirror of `specs/004-tombstone-publish/tasks.md` (the authoritative list with full detail).
Tick both lists together. Tests are written first in every phase.

- [x] Phase 1 Setup (T001–T007): Kiro mirror, dependencies, skeletons, fixtures, dev proxy, contract fix — R6.1
- [x] Phase 2 Foundational (T008–T018): ids and keys, table, store, snapshot, cache, wiring, limits — R1.4, R2.3, R6.1, R6.2
- [x] Phase 3 US1 Publish, MVP (T019–T032): service, POST route, web client, keys, editor link, publish menu — R1.1–R1.9
- [x] Phase 4 US2 Feeds (T033–T039): RSS, JSON feed, public routes — R2.1–R2.8
- [x] Phase 5 US3 Share page (T040–T049): page and run endpoints, static serving, read-only canvas, share page — R3.1–R3.6
- [x] Phase 6 US4 Update or unpublish (T050–T056): manage key checks, endpoints, menu — R4.1–R4.4
- [x] Phase 7 US5 Open a copy (T057–T059): copy action — R5.1
- [ ] Phase 8 Polish and cross-cutting (T060–T070): retention, secrets test, live checks, accessibility, W3C, docs, security review, gate, mirror sync — R6.1–R6.7

Task numbers follow `specs/004-tombstone-publish/tasks.md`; when that file is renumbered, update the ranges here.

## Status (2026-11-21)

Phases 1–7 are done and verified. Phase 8 is done except two items that need something this
environment did not have: T066 (the W3C feed validator, an online service) and the by-hand part of
T069 (running quickstart by hand on a phone, PostgreSQL, timing the demo scene). T070 is this sync.

Gate results (details in `specs/004-tombstone-publish/quickstart.md`, Results): API 588 passed,
96% coverage of `publish/` and `server/`; web 295 passed, 89.8% coverage; Playwright 49 passed;
ruff, mypy, tsc and eslint clean. Security review: no CRITICAL or HIGH findings
(`specs/004-tombstone-publish/security-review.md`).
