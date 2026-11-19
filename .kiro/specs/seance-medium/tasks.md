# Tasks: Séance Medium

Mirror of `specs/003-seance-medium/tasks.md` (the authoritative list with full detail).
Tick both lists together. Tests are written first in every phase.

- [x] Phase 1 Setup (T001–T007): branch, Kiro mirror, dependency, package skeletons, fixtures — R6.1, R6.2
- [x] Phase 2 Foundational (T008–T031): catalog, saved answers, envelope, address and pipe checks, generation schema, prompt, provider protocol and factory, scripted provider, budget, provider health — R1.5, R1.7, R2.1, R2.7, R2.8, R5.3, R6.1, R6.2
- [x] Phase 3 US1 Summon a pipe, MVP (T032–T053): service, Bedrock and Anthropic providers, routes, web client, machine, `summonDocument`, `SeanceBox`, catalog badge — R1.1–R1.14, R6.3, R6.4
- [x] Phase 4 US2 The medium corrects itself (T054–T059): retry loop and deadline — R2.1–R2.6, R5.1
- [x] Phase 5 US3 Keep or discard (T060–T064): confirm dialog, undo — R3.1–R3.3
- [x] Phase 6 US4 Example requests (T065–T068): status endpoint, chips — R4.1–R4.3
- [x] Phase 7 US5 Unavailable medium (T069–T074): daily cap, provider health, saved answers, rate limit, failure messages, cancel — R5.1–R5.6
- [x] Phase 8 Polish and cross-cutting (T075–T083): accessibility, secrets test, live eval, docs, security review, gate, mirror sync — R6.3–R6.9

- [x] Phase 9 Convergence (T084–T088): status refresh after an outage, SC-005 action count, live checks (T086, reported passed by the project owner), palette and picker assertions, fog indicator — R5.3, R5.5, R4.3, R6.5, R6.7

Task numbers follow `specs/003-seance-medium/tasks.md`; when that file is renumbered, update the ranges here.

All phases are done. Gate on 2026-11-18: API 413 tests passed (medium/ coverage 96%), web 169 unit tests passed (line coverage 87.4%), 22 Playwright tests passed, ruff/mypy/eslint/tsc clean for the code in this feature. The billed live suite (`-m live` reference requests, SC-001/SC-002/SC-004) and the `@live` Playwright test were run by the project owner on 2026-11-19 and reported as all passing; the figures were not recorded. See `specs/003-seance-medium/quickstart.md` (Results) and `security-review.md`.
