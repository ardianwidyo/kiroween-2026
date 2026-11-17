# How Kiro was used to build Phantom Pipes

> Submission write-up draft. Fill each section with concrete examples and screenshots.
> The `kiro-usage-log` hook appends to the Build log automatically.

## Kiro apps used
- Kiro IDE: …
- Kiro CLI: … (how it differed from the IDE)

## Spec-driven development
- How specs were structured (spec-kit commands → `.kiro/specs/` mirror, EARS requirements,
  Correctness Properties in design.md).
- How it compared to vibe coding: …

## Steering docs
- `product.md`, `tech.md`, `structure.md`, `spec-workflow.md`, `design-system.md`
  (fileMatch on frontend files).
- Strategy that made the biggest difference: …

## Agent hooks
| Hook | Trigger | What it automated | Impact |
|---|---|---|---|
| mirror-spec-to-kiro | specs/*/{spec,plan,tasks}.md edited | keeps Kiro specs in sync | … |
| engine-property-tests | engine operator edited | adds/runs Hypothesis tests | … |
| a11y-theme-check | .tsx edited | design-system + a11y review | … |
| kiro-usage-log | Kiro tasks.md edited | builds this write-up | … |

## MCP
- Servers used and what they enabled: …

## Property-based testing
- Properties enabled and a bug PBT caught that unit tests missed: …

## Kiro powers / custom agents
- …

## Build log
<!-- appended by the kiro-usage-log hook -->

### 2026-11-16: feature 001-pipe-engine (built with Claude Code, not Kiro)

Be accurate in the final write-up: this feature was built in Claude Code using the
Spec Kit skills. The Kiro mirror in `.kiro/specs/pipe-engine/` was created (task T000)
but has not yet been executed by Kiro.

- **Spec Kit flow.** `/speckit-specify`, then `-plan`, `-tasks`, `-analyze`, and
  `-implement`. `/speckit-analyze` found 12 issues before any code was written. Two
  would have failed tests mid-implementation: a filter property that contradicted its own
  "missing field is never kept" rule, and relative date bounds that made an example
  pipe's test depend on the real clock.
- **Property tests caught a real bug.** Hypothesis generated a `copy` map operation and
  the run failed with `'function' object has no attribute 'from_'`. The schema
  generator renames the `copy` property to `copy_`, because `BaseModel.copy` exists. Example-
  based tests had not used that operation.
- **A measurement overruled a plan number.** The plan promised under 50 ms per operator
  for 2,000 items. The RE2 regex filter takes about 55 ms, because RE2 costs about 28 µs
  per search. Kept RE2 for ReDoS safety and raised the budget to 250 ms.
- **Hook worth keeping.** `engine-property-tests` matches this workflow: every operator
  has a property file, and `test_all_ops_props.py` fails if an operator is added without
  a config strategy.
- **Security review, then live verification.** A `security-reviewer` pass
  found DNS rebinding. The fix (pin the connection to the vetted IP) passed its unit tests,
  but only a live HTTPS fetch could show whether TLS still worked. It did (an expired certificate is still rejected), and an A/B run against
  a stable host showed no overhead. The review also showed that the same tools can mislead:
  ruff's autofix removed `as exc` from an `except` block whose closure used it, which
  would have raised `NameError` later (Python unbinds that name when the block ends).

### 2026-11-17: feature 002-haunted-canvas (built with Spec Kit skills + Kiro mirror)

- **Spec mirror & steering (`fileMatch: apps/web/**`).** Synchronized `specs/002-haunted-canvas/{spec,plan,tasks}.md` to `.kiro/specs/haunted-canvas/{requirements,design,tasks}.md` (T000) before writing any frontend code, and enforced `design-system.md` tokens (`tokens.ts`, no hard-coded hex/rgb in `src/components/**`) and `jsx-a11y` + `no-restricted-syntax` on `dangerouslySetInnerHTML`.
- **Client/server validation parity.** Replicated `apps/api/engine/validate.py` envelope-plus-per-node Ajv 2020 validation and graph/date checks in `apps/web/src/pipe/{schema,checks}.ts` so the client catches every pre-run error with the exact same error codes (`cycle`, `unknown_node_type`, `invalid_date_bound`, etc.), leaving only RE2 lookaround syntax (`invalid_regex`) to the server.
- **Property-based & fake-timer tests caught state/timing bugs early.**
  - In `store.test.ts` / `ops.prop.test.ts`, testing undo/redo alongside selection revealed that `zundo` recorded a snapshot on `select()` unless `equality` compared `{pipe, layout}` by reference.
  - In `scheduler.test.ts`, testing 429 cooldown expiry showed that calling `scheduleRun(0)` queued an extra `setTimeout` instead of firing immediately when spacing had already elapsed; fixed by invoking `executeScheduledRun()` directly on cooldown timer completion.
